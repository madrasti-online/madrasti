import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { classroomApi, type RoomCredentials } from "../api/classroom";
import { ApiError } from "../api/client";
import { fetchTutorWindow, type TutorOccurrence } from "../api/tutorSessionHistory";
import { useI18n } from "../i18n";
import { TabletGrid } from "../layout/TabletSplit";
import { tutorCivilDate } from "../screens/tutor/calendarZone";
import { hostJoinErrorKey, tutorLocale } from "../screens/tutor/sessionLocale";
import { instant, tutorSessionState } from "../screens/tutor/sessionPolicy";
import { dateKey, shift, weekOf } from "../screens/wired/agendaDates";
import { useTheme } from "../theme/ThemeContext";
import { LiveClassRoomNative } from "./LiveClassRoomNative";
import { CancelOccurrence, OccurrenceHistory, TutorAction } from "./TutorSessionOverlays";
import { Chip, Empty } from "./ui";

type Snapshot = { key: string; sessions: TutorOccurrence[]; offset: number; asOf: number; zone: string };
type Overlay = { kind: "history" | "cancel"; session: TutorOccurrence };

export function TutorSessionCards({ date, todayOnly = false, refreshKey = 0, showSectionHead = true, onToday }: {
  date?: Date; todayOnly?: boolean; refreshKey?: number; showSectionHead?: boolean;
  onToday?: (today: Date, zone: string) => void;
}) {
  const { locale, isRtl } = useI18n();
  const { colors } = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const stackTiming = fontScale >= 1.5 || width / Math.max(fontScale, 1) < 280;
  const [deviceNow, tick] = useState(Date.now);
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [failureKey, setFailureKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<"cancelDone" | ReturnType<typeof hostJoinErrorKey> | null>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [joining, setJoining] = useState<number | null>(null);
  const [room, setRoom] = useState<RoomCredentials | null>(null);
  const joinLock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const offset = snapshot?.offset ?? 0;
  const zone = snapshot?.zone;
  const L = tutorLocale(locale, zone);
  const now = deviceNow + offset;
  const selectedDate = date ?? tutorCivilDate(now, zone);
  const selected = dateKey(selectedDate);
  const first = todayOnly ? shift(selectedDate, -1) : weekOf(selectedDate)[0]!;
  const start = dateKey(first);
  const end = dateKey(shift(first, todayOnly ? 2 : 7));
  const key = `${start}:${end}:${refreshKey}:${revision}`;
  const failed = failureKey === key;
  const current = snapshot?.key === key ? snapshot : null;
  const reload = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    if (room) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [room]);

  useEffect(() => {
    if (room) return;
    let active = true;
    let fetching = false;
    async function fetchWeek() {
      if (fetching) return;
      fetching = true;
      try {
        const cal = await fetchTutorWindow(start, end);
        if (!active) return;
        const received = Date.now();
        const serverTime = instant(cal.server_now);
        const asOf = Number.isFinite(serverTime) ? serverTime : received;
        const today = tutorCivilDate(asOf, cal.timezone);
        setSnapshot({ key, sessions: cal.sessions, offset: asOf - received, asOf, zone: cal.timezone });
        onToday?.(today, cal.timezone);
        tick(received);
        setFailureKey(null);
      } catch {
        if (active) setFailureKey(key);
      } finally { fetching = false; }
    }
    void fetchWeek();
    const timer = setInterval(fetchWeek, 30_000);
    const app = AppState.addEventListener("change", state => {
      if (state === "active") { tick(Date.now()); void fetchWeek(); }
    });
    return () => { active = false; clearInterval(timer); app.remove(); };
  }, [key, start, end, room, onToday]);

  const visible = useMemo(() => (current?.sessions ?? []).filter(s => {
    const start = instant(s.scheduled_start || s.started_at || s.ended_at);
    // A genuinely live overnight room is still relevant on Home. Calendar always
    // lists it only on its original local date, never on every weekday of the series.
    const onDay = Number.isFinite(start) && dateKey(tutorCivilDate(start, zone)) === selected;
    return todayOnly ? s.delivery_mode === "online" && (onDay || (s.status === "live" &&
      tutorSessionState(s, now, current?.asOf).canJoin)) : onDay;
  }), [current, selected, todayOnly, now, zone]);
  const eligible = useCallback((id: number, action: "canJoin" | "canCancel", checkedAt: number) => {
    const s = current?.sessions.find(row => row.id === id);
    return !failed && !!s && tutorSessionState(s, checkedAt + offset, current?.asOf)[action];
  }, [current, failed, offset]);
  const joinOccurrence = useCallback(async (session: TutorOccurrence) => {
    if (joinLock.current) return;
    if (!eligible(session.id, "canJoin", Date.now())) { setNotice("ineligible"); return; }
    joinLock.current = true;
    setJoining(session.id);
    setNotice(null);
    try {
      const creds = await classroomApi.join(session.id, { role: "teacher" });
      if (mounted.current) setRoom({ ...creds, title: session.title });
    } catch (error) {
      if (mounted.current) { setNotice(hostJoinErrorKey(error instanceof ApiError ? error.status : undefined)); reload(); }
    }
    finally { joinLock.current = false; if (mounted.current) setJoining(null); }
  }, [eligible, reload]);
  const closeRoom = useCallback(() => { setRoom(null); reload(); }, [reload]);
  function onCancelled(id: number) {
    if (!mounted.current) return;
    setOverlay(null);
    setSnapshot(old => old && ({ ...old, sessions: old.sessions.map(s => s.id === id ? { ...s, status: "cancelled" } : s) }));
    setNotice("cancelDone");
    reload();
  }
  if (room) return <LiveClassRoomNative open session={room} onClose={closeRoom} />;
  return (
    <View style={{ direction: isRtl ? "rtl" : "ltr", gap: 10 }}>
      {showSectionHead && <View style={styles.row}>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
          {todayOnly ? L.todayOnline : L.sessions}
        </Text>
        {current && !failed && <Chip tone="blue">{`${L.sessions}: ${L.number.format(visible.length)}`}</Chip>}
      </View>}
      {notice && <Text accessibilityLiveRegion="polite" style={{ color: notice === "cancelDone" ? colors.ink : colors.rose }}>{L[notice]}</Text>}
      {failed && <View style={styles.row}>
        <Text accessibilityRole="alert" style={{ color: colors.rose }}>{L.loadFailed}</Text>
        <TutorAction label={L.retry} onPress={reload} />
      </View>}
      <TabletGrid minChildWidth={280}>
        {visible.map(s => {
          const v = tutorSessionState(s, now, current?.asOf);
          const elapsed = s.status === "live" && !v.history ? Math.floor((now - instant(s.started_at)) / 1000) : NaN;
          const seconds = v.countdown ?? (Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null);
          return (
            <View key={s.id} style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.line }]}>
              <View style={styles.row}>
                <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>{s.title}</Text>
                <Chip tone={v.badge === "cancelled" ? "rose" : v.badge === "live" ? "good" : "blue"}>{L[v.badge]}</Chip>
              </View>
              <Text style={{ color: colors.muted }}>{[v.online ? L.online : L.inPerson, zone].filter(Boolean).join(" · ")}</Text>
              <View style={[styles.timing, stackTiming && styles.stackedTiming]}>
                <Text style={[styles.time, { color: colors.ink }]}>{Number.isFinite(v.start) ? L.time.format(v.start) : "—"}</Text>
                {seconds !== null && <Text style={[styles.timer, { color: colors.brandDeep }]}>
                  <Text style={{ fontSize: 14 }}>{v.countdown !== null ? L.startsIn : L.elapsed} </Text>{L.timer(seconds)}
                </Text>}
              </View>
              <View style={styles.actions}>
                {v.showJoin && <TutorAction label={joining === s.id ? L.joining : s.status === "live" ? L.rejoin : L.join}
                  kind="join" disabled={!v.canJoin || failed || joining !== null}
                  hint={v.canJoin ? undefined : L.opens} onPress={() => void joinOccurrence(s)} />}
                {v.canCancel && <TutorAction label={L.cancel} kind="danger" disabled={failed || joining !== null}
                  onPress={() => { setNotice(null); setOverlay({ kind: "cancel", session: s }); }} />}
                {v.history && <TutorAction label={L.history} onPress={() => { setNotice(null); setOverlay({ kind: "history", session: s }); }} />}
              </View>
              {v.showJoin && !v.canJoin && <Text style={{ color: colors.muted }}>{L.opens}</Text>}
            </View>
          );
        })}
      </TabletGrid>
      {!visible.length && !failed && <Empty text={!current ? L.loading : todayOnly ? L.noOnlineToday : L.noSessions} />}
      {overlay?.kind === "history" && <OccurrenceHistory key={overlay.session.id} session={overlay.session} zone={zone}
        refreshKey={refreshKey} onClose={() => setOverlay(null)} />}
      {overlay?.kind === "cancel" && <CancelOccurrence key={overlay.session.id} session={overlay.session} zone={zone}
        eligible={at => eligible(overlay.session.id, "canCancel", at)} onClose={() => setOverlay(null)} onCancelled={onCancelled} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  heading: { flexShrink: 1, fontSize: 18, fontWeight: "700" },
  card: { borderWidth: 1, borderRadius: 22, padding: 16, marginBottom: 10, gap: 8 },
  timing: { flexDirection: "row", alignItems: "baseline", gap: 12, flexWrap: "nowrap" },
  stackedTiming: { flexDirection: "column", alignItems: "flex-start", gap: 3 },
  time: { fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  timer: { flexShrink: 1, fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});

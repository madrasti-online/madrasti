import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AppState,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  classroomApi,
  type HostClasses,
  type ClassroomMode,
  type ClassroomSession as Session,
  type RoomCredentials,
} from "../api/classroom";
import { ApiError, userMessageFromError } from "../api/client";
import { LiveClassRoomNative } from "./LiveClassRoomNative";
import {
  classTarget,
  isVisible,
  canJoin,
  parseWhen,
  privateOffering,
} from "./live/sessionTiming";
import { schoolAudience } from "./live/schoolAudience";
import { Button, Card, Chip, Field, Title } from "./ui";
import { useTheme } from "../theme/ThemeContext";
import { useI18n } from "../i18n";
import { tutorLocale } from "../screens/tutor/sessionLocale";
import { TutorSessionCard } from "../screens/tutor/TutorSessionCard";
import type { TutorSession, TutorSessionStatus } from "../screens/tutor/model";

function formatCountdown(ms: number) {
  if (ms <= 0) return "Starting…";
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const mm = m % 60;
    return `${h}h ${mm}m`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Live Classroom list — only shows live / starting-soon classes.
 * Pull down to refresh; polls often so Join appears when a class goes live.
 */
export function LiveClassroomPanel({
  mode,
  refreshKey = 0,
  embedded = false,
  initialSessionId,
  initialClassId,
  organisationId,
  onInitialOpenHandled,
  onReportSafety,
}: {
  mode: ClassroomMode;
  initialSessionId?: number | null;
  initialClassId?: number | null;
  organisationId?: number;
  /** Clear a navigation intent after dispatch so revisiting the tab won't rejoin. */
  onInitialOpenHandled?: () => void;
  /** Bump from parent pull-to-refresh */
  refreshKey?: number;
  /** When true, skip inner ScrollView (parent already scrolls) */
  embedded?: boolean;
  onReportSafety?: () => void;
}) {
  const { colors } = useTheme();
  const { locale } = useI18n();
  const styles = makeStyles(colors);
  const [list, setList] = useState<{ key: string; rows: Session[] } | null>(
    null,
  );
  const [title, setTitle] = useState("Live class");
  const [audience, setAudience] = useState<number | "school" | null>(null);
  const [audienceRetry, setAudienceRetry] = useState(0);
  const audienceRequest = useMemo(
    () => ({ mode, organisationId, audienceRetry, refreshKey }),
    [mode, organisationId, audienceRetry, refreshKey],
  );
  const [options, setOptions] = useState<{
    request: typeof audienceRequest;
    school: HostClasses | null;
    error: string;
  } | null>(null);
  const currentOptions = options?.request === audienceRequest ? options : null;
  const school = currentOptions?.school;
  const audienceError = currentOptions?.error;
  const selectedAudience =
    school && schoolAudience(school.classes, audience, initialClassId);
  useEffect(() => {
    let active = true;
    if (audienceRequest.mode === "teacher") {
      void classroomApi
        .hostClasses(audienceRequest.organisationId)
        .then((result) => {
          if (!active) return;
          setAudience(null);
          setOptions({ request: audienceRequest, school: result, error: "" });
        })
        .catch((e) => {
          if (active)
            setOptions({
              request: audienceRequest,
              school: null,
              error: userMessageFromError(e, "Could not load classes") ||
                "Could not load classes",
            });
        });
    }
    return () => {
      active = false;
    };
  }, [audienceRequest]);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomCredentials | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [loadError, setLoadError] = useState("");
  const [demo, setDemo] = useState<{
    id: number;
    title: string;
    remaining: number;
  } | null>(null);
  const [retry, setRetry] = useState<{ id: number; title: string } | null>(
    null,
  );
  const intent = useRef("");
  const inFlight = useRef(false);
  const listKey = `${mode}:${organisationId ?? ""}:${initialClassId ?? ""}`;
  const pending = useRef<{ key: string; task: Promise<void> } | null>(null);
  const rows = useMemo(
    () => (list?.key === listKey ? list.rows : []),
    [list, listKey],
  );
  const load = useCallback(() => {
    if (pending.current?.key === listKey) return pending.current.task;
    const task: Promise<void> = classroomApi
      .list(mode, organisationId, initialClassId)
      .then((rows) => {
        if (pending.current?.task !== task) return;
        setLoadError("");
        setList({ key: listKey, rows });
      })
      .catch((e) => {
        if (pending.current?.task === task)
          setLoadError(
            userMessageFromError(e, "Could not load live classes") ||
              "Could not load live classes",
          );
      })
      .finally(() => {
        if (pending.current?.task === task) pending.current = null;
      });
    pending.current = { key: listKey, task };
    return task;
  }, [mode, organisationId, initialClassId, listKey]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // Pause list timers while the live room Modal is open — otherwise 1Hz parent
  // re-renders thrash LiveKit and dock buttons stop responding.
  useEffect(() => {
    if (room) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [room]);

  // Poll often so Join appears as soon as a class goes live.
  useEffect(() => {
    if (room) return;
    const id = setInterval(() => void load(), 8000);
    return () => clearInterval(id);
  }, [load, room]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && !room) void load();
    });
    return () => sub.remove();
  }, [load, room]);

  const closeRoom = useCallback(() => {
    setRoom(null);
    void load();
  }, [load]);

  const onPull = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const visible = useMemo(
    () => rows.filter((s) => isVisible(s, now)),
    [rows, now],
  );

  const join = useCallback(
    async (sessionId: number, sessionTitle = "Live class", useDemo = false) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      setErr(null);
      setDemo(null);
      setRetry(null);
      try {
        const data = await classroomApi.join(sessionId, {
          role: mode === "student" ? "student" : "teacher",
          use_free_demo: useDemo,
        });
        if (Platform.OS === "web" && data.classroom_url) {
          await Linking.openURL(data.classroom_url);
        } else {
          setRoom({ ...data, title: sessionTitle });
        }
      } catch (e: unknown) {
        if (e instanceof ApiError && e.status === 402 && mode === "student") {
          setErr(
            "Book this class before joining, or use a free demo if available.",
          );
          try {
            const access = await classroomApi.access(sessionId);
            if (access.demos_remaining > 0 && !useDemo) {
              inFlight.current = false;
              setBusy(false);
              await join(sessionId, sessionTitle, true);
              return;
            }
            if (access.demos_remaining > 0)
              setDemo({
                id: sessionId,
                title: sessionTitle,
                remaining: access.demos_remaining,
              });
            else
              setErr("No free demos remain. Book this class before joining.");
          } catch {
            /* No status available: never redeem on the student's behalf. */
          }
        } else {
          setErr(
            userMessageFromError(e, "Could not join live class") ||
              "Could not join live class",
          );
        }
        setRetry({ id: sessionId, title: sessionTitle });
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [mode],
  );

  const deepSession = classTarget(visible, initialClassId, mode, now);
  useEffect(() => {
    const id = initialSessionId ?? deepSession?.id;
    const key = `${mode}:${initialSessionId || ""}:${initialClassId || ""}`;
    if (!id) {
      if (!initialClassId && !initialSessionId) intent.current = "";
      return;
    }
    if (room || busy || intent.current === key) return;
    intent.current = key;
    void join(id, rows.find((s) => s.id === id)?.title);
    onInitialOpenHandled?.();
  }, [
    initialSessionId,
    initialClassId,
    deepSession?.id,
    mode,
    join,
    rows,
    busy,
    room,
    onInitialOpenHandled,
  ]);

  const start = async () => {
    if (inFlight.current) return;
    if (mode === "teacher" && (!school || selectedAudience == null)) return;
    inFlight.current = true;
    setBusy(true);
    setErr(null);
    setDemo(null);
    setRetry(null);
    const name = title.trim() || "Live class";
    try {
      if (mode === "teacher") {
        if (!school || selectedAudience == null) return;
        const row = await classroomApi.createSchoolSession(
          name,
          school.organisation_id,
          selectedAudience,
        );
        setRetry({ id: row.id, title: row.title });
        const data = await classroomApi.join(row.id, { role: "teacher" });
        setRoom({ ...data, title: row.title });
      } else {
        const data = await classroomApi.startTutor(
          name,
          initialClassId ?? undefined,
        );
        setRoom({ ...data, title: data.title || name });
      }
      setRetry(null);
    } catch (e) {
      setErr(
        userMessageFromError(e, "Could not start live class") ||
          "Could not start live class",
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
      void load();
    }
  };

  const roomModal = room ? (
    <LiveClassRoomNative open session={room} onClose={closeRoom} />
  ) : null;

  const body = (
    <View style={styles.wrap}>
      <Title>{locale === "ar" ? "الفصل المباشر" : "Live class"}</Title>
      {onReportSafety ? (
        <Pressable onPress={onReportSafety} accessibilityRole="button">
          <Text style={[styles.meta, { textDecorationLine: "underline", fontWeight: "700" }]}>
            Report a safety concern
          </Text>
        </Pressable>
      ) : null}
      {mode !== "student" ? (
        <Card>
          <View style={styles.cardInner}>
            {mode === "teacher" && (
              <>
                <Text style={styles.meta}>Audience</Text>
                {audienceError ? (
                  <Button
                    size="md"
                    variant="secondary"
                    label={`${audienceError} · Retry`}
                    onPress={() => setAudienceRetry((n) => n + 1)}
                  />
                ) : !school ? (
                  <Text style={styles.meta}>Loading classes…</Text>
                ) : (
                  <>
                    {school.classes
                      .filter(
                        (c) =>
                          initialClassId == null || initialClassId === c.id,
                      )
                      .map((c) => (
                        <Button
                          key={c.id}
                          size="md"
                          variant={
                            selectedAudience === c.id ? "soft" : "secondary"
                          }
                          label={`${selectedAudience === c.id ? "✓ " : ""}${c.name}`}
                          onPress={() => setAudience(c.id)}
                        />
                      ))}
                    {initialClassId == null && (
                      <Button
                        size="md"
                        variant={
                          selectedAudience === "school" ? "soft" : "secondary"
                        }
                        label={`${selectedAudience === "school" ? "✓ " : ""}Whole school`}
                        onPress={() => setAudience("school")}
                      />
                    )}
                    {initialClassId != null && selectedAudience == null && (
                      <Text style={styles.err}>Class unavailable.</Text>
                    )}
                  </>
                )}
              </>
            )}
            <Field
              label="Title"
              value={title}
              onChangeText={setTitle}
              placeholder="Live class"
            />
            <Button
              label={
                busy
                  ? "Starting…"
                  : mode === "teacher" && selectedAudience === "school"
                    ? "Start school-wide room"
                    : "Start live class"
              }
              onPress={() => void start()}
              disabled={
                busy || (mode === "teacher" && selectedAudience == null)
              }
            />
          </View>
        </Card>
      ) : null}
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {loadError ? <Text style={styles.err}>{loadError}</Text> : null}
      {retry && (
        <Button
          label="Retry join"
          disabled={busy}
          onPress={() => void join(retry.id, retry.title)}
        />
      )}
      {demo && (
        <Button
          label={`Use 1 free demo (${demo.remaining} remaining)`}
          disabled={busy}
          onPress={() => void join(demo.id, demo.title, true)}
        />
      )}
      {!visible.length && !err && !loadError && (
        <Text style={styles.meta}>
          {busy
            ? "Joining classroom…"
            : list?.key !== listKey
              ? "Loading classes…"
              : locale === "ar"
                ? "لا توجد حصص مباشرة أو تبدأ قريباً."
                : "No live or starting-soon classes."}
        </Text>
      )}
      {initialClassId &&
      !initialSessionId &&
      visible.length > 0 &&
      !deepSession ? (
        <Text style={styles.meta}>Select a session when join opens.</Text>
      ) : null}
      {visible.map((s) => {
        const startAt = parseWhen(s.scheduled_start || s.started_at);
        const live = s.status === "live";
        const joinReady = (mode === "teacher" && !privateOffering(s)) || canJoin(s, now);
        const msLeft = startAt != null ? startAt - now : 0;
        const countdown =
          !live && startAt != null && msLeft > 0
            ? formatCountdown(msLeft)
            : null;
        if (privateOffering(s) || s.tutor_profile_id) {
          const status = (["scheduled", "live", "ended", "cancelled"].includes(s.status) ? s.status : "scheduled") as TutorSessionStatus;
          const session: TutorSession = {
            id: String(s.id),
            name: s.title,
            level: s.host_name || "",
            mode: "Online",
            day: startAt != null ? new Date(startAt).getDay() : 0,
            time: startAt != null ? new Date(startAt).toLocaleTimeString(locale === "ar" ? "ar" : "en-GB", { hour: "2-digit", minute: "2-digit" }) : "",
            mins: 60,
            price: 0,
            seats: 0,
            booked: s.join_count || 0,
            listed: true,
            startedAt: startAt ?? now,
            status,
          };
          return (
            <TutorSessionCard
              key={s.id}
              session={session}
              hideCancel={mode === "student"}
              onJoin={(id) => void join(Number(id), s.title)}
              onCancel={(id) => {
                void classroomApi
                  .cancelSession(Number(id), locale === "ar" ? "أُلغيت الحصة" : "Class cancelled")
                  .then(() => load())
                  .catch((e) => setErr(userMessageFromError(e, locale === "ar" ? "تعذّر إلغاء الحصة" : "Could not cancel the class")));
              }}
              labels={
                locale === "ar"
                  ? {
                      scheduled: "مجدولة",
                      live: "مباشر الآن",
                      ended: "انتهت",
                      cancelled: "أُلغيت",
                      min: "د",
                      online: "عبر الإنترنت",
                      students: "طلاب",
                      elapsed: "المنقضي",
                      remaining: "المتبقي",
                      startsIn: "تبدأ خلال",
                      join: "انضم",
                      cancelClass: "إلغاء الحصة",
                    }
                  : undefined
              }
            />
          );
        }

        return (
          <Card key={s.id}>
            <View style={styles.cardInner}>
              <View style={styles.row}>
                <Text style={styles.title}>{s.title}</Text>
                <Chip tone={live ? "good" : "amber"}>
                  {live ? "Live" : "Soon"}
                </Chip>
              </View>
              {s.host_name ? (
                <Text style={styles.meta}>{s.host_name}</Text>
              ) : null}
              <View style={styles.statusRow}>
                {countdown ? (
                  <Text style={styles.countdown}>Starts in {countdown}</Text>
                ) : live ? (
                  <Text style={styles.liveNow}>Live now</Text>
                ) : (
                  <Text style={styles.wait}>{privateOffering(s) ? tutorLocale(locale).opens :
                    locale === "ar" ? "يُتاح الانضمام قبل الحصة بدقيقة." : "Join opens 1 minute before class."}</Text>
                )}
                {joinReady ? (
                  <Pressable
                    disabled={busy}
                    onPress={() => void join(s.id, s.title)}
                    style={styles.join}
                  >
                    <Text style={styles.joinText}>
                      {mode !== "student"
                        ? "Enter as teacher"
                        : live
                          ? "Join"
                          : "Join · test audio & video"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </Card>
        );
      })}
      {roomModal}
    </View>
  );

  if (embedded) return body;

  return (
    <ScrollView
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void onPull()}
          tintColor={colors.brand}
        />
      }
      contentContainerStyle={{ flexGrow: 1 }}
    >
      {body}
    </ScrollView>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    wrap: { gap: 12, paddingBottom: 24 },
    cardInner: { gap: 10 },
    row: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
    },
    statusRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 10,
    },
    title: { flex: 1, fontSize: 16, fontWeight: "700", color: colors.ink },
    meta: { color: colors.muted, fontSize: 13 },
    countdown: {
      flex: 1,
      color: colors.brand,
      fontSize: 15,
      fontWeight: "700",
    },
    liveNow: { flex: 1, color: colors.good, fontSize: 13, fontWeight: "700" },
    wait: { flex: 1, color: colors.muted, fontSize: 13 },
    join: {
      backgroundColor: colors.brand,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    joinText: { color: "#fff", fontWeight: "700" },
    err: { color: "#b91c1c", fontSize: 13 },
  });
}

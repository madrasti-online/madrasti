import { CircleHelp, X } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { router, type Href } from "expo-router";

import { userMessageFromError } from "../../api/client";
import { quranApi, type QuranPlayerPayload } from "../../api/quran";
import { useI18n } from "../../i18n";
import { useKidsTheme } from "../../theme/KidsThemeContext";
import { useTheme } from "../../theme/ThemeContext";
import { Button, Empty, Eyebrow, Title } from "../ui";
import { QuranRecorder } from "./QuranRecorder";
import { QuranWordPlayer } from "./QuranWordPlayer";

type Mode = "hub" | "school" | "personal";

const STEPS = [
  {
    id: "revision",
    label: "Revision",
    labelAr: "مراجعة",
    help: "Warm up with what you already know. Replay yesterday’s ayahs before new material.",
  },
  {
    id: "listen",
    label: "Listen",
    labelAr: "استماع",
    help: "Play the surah audio. Tap any word to hear just that word when word-sync is on.",
  },
  {
    id: "repeat",
    label: "Repeat",
    labelAr: "تكرار",
    help: "Repeat after the reciter — listen, pause, then say the ayah out loud.",
  },
  {
    id: "memorise",
    label: "Memorise",
    labelAr: "حفظ",
    help: "Text hides so you practise from memory. Use Play surah and tap ayah numbers if needed.",
  },
  {
    id: "record",
    label: "Record",
    labelAr: "تسجيل",
    help: "Record your recitation, listen back to check it, then send it to your teacher or tutor.",
  },
  {
    id: "done",
    label: "Done",
    labelAr: "تم",
    help: "Finished for this session. School homework is with your teacher for marking.",
  },
] as const;

/** In-app Quran for students: listen, tap words, record, send to teacher. */
export function QuranStudentPanel() {
  const { colors } = useTheme();
  const { t, locale, isRtl } = useI18n();
  const align = isRtl ? ("right" as const) : ("left" as const);
  const SETUP_QURAN = "/(auth)/setup-quran" as Href;
  const kids = useKidsTheme();
  const insets = useSafeAreaInsets();
  const styles = makeStyles(colors, kids.enabled ? kids.theme.cardBorder : colors.line);

  const [mode, setMode] = useState<Mode>("hub");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [schoolHw, setSchoolHw] = useState<Array<Record<string, unknown>>>([]);
  const [today, setToday] = useState<Record<string, unknown> | null>(null);
  const [player, setPlayer] = useState<QuranPlayerPayload | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [step, setStep] = useState("listen");
  const [hideText, setHideText] = useState(false);
  const [title, setTitle] = useState("");
  const [sent, setSent] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const loadHub = useCallback(async () => {
    setErr("");
    try {
      const [hw, td] = await Promise.all([
        quranApi.studentHomework().catch(() => ({ assignments: [], read_only: true })),
        quranApi.meToday().catch(() => null),
      ]);
      setSchoolHw(hw.assignments || []);
      setToday(td);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not load Quran"));
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const openSchool = async (assignmentId: number) => {
    setBusy(true);
    setErr("");
    setSent(false);
    try {
      let row = await quranApi.studentHomeworkGet(assignmentId);
      let sid = row.session?.id ? Number(row.session.id) : null;
      if (!sid) {
        const started = await quranApi.studentStartSession(assignmentId);
        sid = Number(started.session?.id);
        row = await quranApi.studentHomeworkGet(assignmentId);
      }
      if (!row.player) throw new Error("Player not ready");
      setPlayer(row.player as QuranPlayerPayload);
      setStep(String(row.session?.current_step || "listen"));
      setHideText(Boolean(row.session?.hide_text));
      setSessionId(sid);
      setTitle(String(row.assignment?.title || "Quran homework"));
      setMode("school");
    } catch (e) {
      setErr(userMessageFromError(e, "Could not open Quran homework"));
    } finally {
      setBusy(false);
    }
  };

  const openPersonal = async () => {
    setBusy(true);
    setErr("");
    setSent(false);
    try {
      const started = await quranApi.meStartSession();
      const sid = Number(started.session?.id);
      if (!sid) throw new Error("No session");
      const row = await quranApi.meGetSession(sid);
      setSessionId(sid);
      setPlayer((row.player as QuranPlayerPayload) || null);
      setStep(String(row.session?.current_step || "listen"));
      setHideText(Boolean(row.session?.hide_text));
      setTitle("Today's memorisation");
      setMode("personal");
    } catch (e) {
      setErr(userMessageFromError(e, "Could not start Quran session"));
    } finally {
      setBusy(false);
    }
  };

  const goStep = async (next: string) => {
    if (!sessionId || next === "done") return;
    setBusy(true);
    setErr("");
    try {
      // Match hub web: memorise hides text; listen/repeat/revision force text visible;
      // record leaves hide_text unchanged on the server.
      const hideTextBody =
        next === "memorise" ? true : next === "record" ? undefined : false;
      if (mode === "school") {
        await quranApi.studentSetStep(sessionId, { step: next, hide_text: hideTextBody });
      } else {
        await quranApi.meSetStep(sessionId, { step: next, hide_text: hideTextBody });
      }
      setStep(next);
      if (hideTextBody !== undefined) setHideText(hideTextBody);
      else if (next === "memorise") setHideText(true);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not update step"));
    } finally {
      setBusy(false);
    }
  };

  const uploadRecording = async (form: FormData) => {
    if (!sessionId) throw new Error("No session");
    if (mode === "school") {
      await quranApi.studentUploadRecording(sessionId, form);
      await quranApi.studentSubmit(sessionId);
      setStep("done");
      setSent(true);
    } else {
      await quranApi.meUploadRecording(sessionId, form);
      await quranApi.meSelfAssess(sessionId, "needs_revision");
      setStep("done");
      setSent(true);
    }
  };

  const helpSheet = (
    <Modal visible={helpOpen} animationType="slide" transparent onRequestClose={() => setHelpOpen(false)}>
      <Pressable style={styles.helpBackdrop} onPress={() => setHelpOpen(false)} />
      <View style={[styles.helpSheet, { paddingBottom: Math.max(insets.bottom, 20), backgroundColor: colors.bg }]}>
        <View style={styles.helpHead}>
          <Text style={[styles.helpTitle, { color: colors.ink }]}>How each step works</Text>
          <Pressable
            onPress={() => setHelpOpen(false)}
            style={[styles.helpClose, { borderColor: colors.line, backgroundColor: colors.panel }]}
            accessibilityLabel="Close help"
          >
            <X size={18} color={colors.ink} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
          {STEPS.map((s) => (
            <View key={s.id} style={[styles.helpCard, { borderColor: colors.line, backgroundColor: colors.panel }]}>
              <Text style={[styles.helpCardTitle, { color: colors.brand }]}>
                {s.label} · {s.labelAr}
              </Text>
              <Text style={[styles.helpCardBody, { color: colors.ink }]}>{s.help}</Text>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );

  if (mode !== "hub" && player) {
    return (
      <View>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Eyebrow>Quran</Eyebrow>
            <Title>{title}</Title>
          </View>
          <Button
            label={t("onboarding.back")}
            variant="secondary"
            onPress={() => {
              setMode("hub");
              setPlayer(null);
              setSessionId(null);
              void loadHub();
            }}
          />
        </View>
        {err ? <Text style={styles.err}>{err}</Text> : null}

        <View style={styles.stepsHead}>
          <Text style={[styles.stepsLabel, { color: colors.muted }]}>Session steps</Text>
          <Pressable
            onPress={() => setHelpOpen(true)}
            style={[styles.helpBtn, { borderColor: colors.line, backgroundColor: colors.panel }]}
            accessibilityRole="button"
            accessibilityLabel="Explain steps"
            hitSlop={8}
          >
            <CircleHelp size={18} color={colors.brand} strokeWidth={2} />
            <Text style={[styles.helpBtnText, { color: colors.brand }]}>Help</Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stepsRow}>
          {STEPS.map((s) => {
            const on = step === s.id || (sent && s.id === "done");
            const canPress = s.id !== "done" && !sent;
            return (
              <Pressable
                key={s.id}
                disabled={!canPress || busy}
                onPress={() => (canPress ? void goStep(s.id) : undefined)}
                style={[
                  styles.stepTag,
                  {
                    borderColor: on ? colors.brand : colors.line,
                    backgroundColor: on ? colors.brandSoft : colors.panel,
                  },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.stepTagEn, { color: on ? colors.brandDeep : colors.ink }]}>{s.label}</Text>
                <Text style={[styles.stepTagAr, { color: on ? colors.brand : colors.muted }]}>{s.labelAr}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {STEPS.find((s) => s.id === step)?.help ? (
          <Text style={[styles.stepCue, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.panel }]}>
            {STEPS.find((s) => s.id === step)!.help}
          </Text>
        ) : null}

        {/* Same as hub web: text stays visible on Repeat; Memorise hides it. */}
        <QuranWordPlayer payload={player} hideText={hideText || step === "memorise"} step={step} />

        {/* Same as hub web: recorder only on Record (not on Listen/Repeat). */}
        {sessionId && step === "record" ? (
          <QuranRecorder
            disabled={sent}
            submitLabel={mode === "school" ? "Send to teacher" : "Send to tutor"}
            hint={
              mode === "school"
                ? "Record, listen to your voice, then send to your teacher for marking."
                : "Record, listen to check yourself, then send to your tutor."
            }
            onUpload={async (form) => {
              setErr("");
              try {
                await uploadRecording(form);
              } catch (e) {
                setErr(userMessageFromError(e, "Could not send recording"));
                throw e;
              }
            }}
          />
        ) : null}
        {sent ? (
          <Text style={styles.ok}>
            {mode === "school" ? "Sent to your teacher for marking." : "Recording sent."}
          </Text>
        ) : null}
        {helpSheet}
      </View>
    );
  }

  return (
    <View>
      <Eyebrow>{t("quran.learn")}</Eyebrow>
      <Title>{t("quran.title")}</Title>
      <Text style={[styles.hint, { textAlign: align }]}>
        {t("quran.hint")}
      </Text>
      {err ? <Text style={styles.err}>{err}</Text> : null}

      <View style={styles.card}>
        <Text style={[styles.cardTitle, { textAlign: align }]}>{t("quran.personal")}</Text>
        <Text style={[styles.hint, { textAlign: align }]}>
          {today
            ? t("quran.today_ready").replace("{mins}", String((today as { estimated_minutes?: number }).estimated_minutes || 15))
            : t("quran.open_when_ready")}
        </Text>
        <Button label={busy ? t("quran.opening") : t("quran.start_today")} loading={busy} onPress={() => void openPersonal()} />
        <Button label={t("quran.edit_plan")} variant="secondary" onPress={() => router.push(SETUP_QURAN)} />
      </View>

      <Text style={[styles.section, { textAlign: align }]}>{t("quran.school_hw")}</Text>
      {schoolHw.map((a) => (
        <View key={String(a.id)} style={styles.card}>
          <Text style={[styles.cardTitle, { textAlign: align }]}>{String(a.title || "Assignment")}</Text>
          <Text style={[styles.hint, { textAlign: align }]}>
            {[a.chapter_number != null ? `${locale === "ar" ? "سورة" : "Surah"} ${a.chapter_number}` : null, a.ayah_from != null ? `${a.ayah_from}–${a.ayah_to}` : null]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          <Button
            label={busy ? t("quran.opening") : t("quran.open_in_app")}
            variant="soft"
            disabled={busy}
            onPress={() => void openSchool(Number(a.id))}
          />
        </View>
      ))}
      {!schoolHw.length ? <Empty text={t("quran.no_hw")} /> : null}
      {helpSheet}
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"], border: string) {
  return StyleSheet.create({
    topRow: { flexDirection: "row", alignItems: "flex-end", gap: 10, marginBottom: 8 },
    hint: { color: colors.muted, fontSize: 12, marginTop: 6, lineHeight: 18 },
    err: { color: colors.rose, marginTop: 8, fontSize: 13 },
    ok: { color: colors.brand, marginTop: 12, fontSize: 14, fontWeight: "700" },
    section: {
      fontFamily: "BricolageGrotesque_700Bold",
      fontSize: 18,
      color: colors.ink,
      marginTop: 18,
      marginBottom: 8,
    },
    card: {
      borderWidth: 1.5,
      borderColor: border,
      backgroundColor: "rgba(255,255,255,0.94)",
      borderRadius: 20,
      padding: 14,
      marginTop: 10,
      gap: 8,
    },
    cardTitle: { fontSize: 16, fontWeight: "800", color: colors.ink },
    stepsHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 4,
      marginBottom: 8,
    },
    stepsLabel: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.4 },
    helpBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    helpBtnText: { fontSize: 13, fontWeight: "700" },
    stepsRow: { gap: 8, paddingBottom: 4, paddingRight: 8 },
    stepTag: {
      minWidth: 84,
      borderWidth: 1.5,
      borderRadius: 16,
      paddingHorizontal: 12,
      paddingVertical: 10,
      alignItems: "center",
      gap: 2,
    },
    stepTagEn: { fontSize: 13, fontWeight: "800" },
    stepTagAr: { fontSize: 12, fontWeight: "600", writingDirection: "rtl" },
    stepCue: {
      marginTop: 8,
      borderWidth: 1.5,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 13,
      lineHeight: 19,
      fontWeight: "600",
    },
    helpBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(26,53,63,0.4)" },
    helpSheet: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      maxHeight: "78%",
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingHorizontal: 18,
      paddingTop: 14,
    },
    helpHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
    helpTitle: { flex: 1, fontFamily: "BricolageGrotesque_700Bold", fontSize: 18 },
    helpClose: {
      width: 40,
      height: 40,
      borderRadius: 14,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    helpCard: { borderWidth: 1.5, borderRadius: 16, padding: 14, gap: 6 },
    helpCardTitle: { fontSize: 14, fontWeight: "800" },
    helpCardBody: { fontSize: 13, lineHeight: 20 },
  });
}

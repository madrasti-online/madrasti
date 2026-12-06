import { Image } from "expo-image";
import { ChevronLeft } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

const QURAN_ICON = require("../../assets/self-study/quran-icon.jpg");
const ARABIC_ICON = require("../../assets/self-study/arabic-icon.jpg");

import { selfStudyApi, type SelfStudyMe, type SelfStudyToday } from "../api/selfStudy";
import { useAuth } from "../auth/AuthContext";
import { useI18n } from "../i18n";
import { mediaUrl } from "../lib/mediaUrl";
import { KidsHero } from "./kids/KidsHero";
import { QuranStudentPanel } from "./quran/QuranStudentPanel";
import { PlacementWebPanel } from "./self-study/PlacementWebPanel";
import { ArabicLessonPlayer } from "./study/ArabicLessonPlayer";
import { useKidsTheme } from "../theme/KidsThemeContext";
import { parseKidsAgeBand, ageBandFromYears } from "../theme/kidsThemes";
import { useTheme } from "../theme/ThemeContext";

type TabId = "home" | "learn" | "practice" | "progress" | "account";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "home", label: "Home" },
  { id: "learn", label: "Learn" },
  { id: "practice", label: "Practice" },
  { id: "progress", label: "Progress" },
  { id: "account", label: "Account" },
];

export function SelfStudyHomePanel() {
  const { colors } = useTheme();
  const { t } = useI18n();
  const { user } = useAuth();
  const kids = useKidsTheme();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<SelfStudyMe | null>(null);
  const [contexts, setContexts] = useState<
    Array<{
      kind: string;
      role?: string;
      display_name?: string;
      entitlements?: { has_active_subscription?: boolean; arabic_access?: boolean; quran_access?: boolean };
    }>
  >([]);
  const [today, setToday] = useState<SelfStudyToday | null>(null);
  const [tab, setTab] = useState<TabId>("home");
  const [lessonId, setLessonId] = useState<number | null>(null);
  const [ssSessionId, setSsSessionId] = useState<number | null>(null);
  const [assessmentOn, setAssessmentOn] = useState(false);
  const [showPlacement, setShowPlacement] = useState(false);
  const [showQuran, setShowQuran] = useState(false);

  const reloadToday = async (learnerId: number) => {
    try {
      setToday(await selfStudyApi.today(learnerId));
    } catch {
      setToday(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [ctx, mine, pub] = await Promise.all([
          selfStudyApi.contexts(),
          selfStudyApi.me(),
          selfStudyApi.publicStatus().catch(() => ({ module_enabled: false, public_assessment_enabled: false })),
        ]);
        if (cancelled) return;
        setContexts(ctx.contexts || []);
        setMe(mine);
        setAssessmentOn(Boolean(pub.public_assessment_enabled));
        if (mine.learner?.id && mine.entitlements?.has_active_subscription && mine.entitlements?.arabic_access) {
          await reloadToday(mine.learner.id);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Unavailable");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const openLesson = (lid: number, sessionId?: number | null) => {
    setLessonId(lid);
    setSsSessionId(sessionId ?? today?.primary?.id ?? null);
  };

  if (showPlacement) {
    return <PlacementWebPanel onBack={() => setShowPlacement(false)} />;
  }

  if (showQuran) {
    return (
      <View>
        <Pressable
          onPress={() => setShowQuran(false)}
          style={styles.quranBack}
          accessibilityRole="button"
          accessibilityLabel={t("onboarding.back")}
        >
          <ChevronLeft size={18} color={colors.brand} strokeWidth={2.2} />
          <Text style={[styles.quranBackText, { color: colors.brand }]}>{t("onboarding.back")}</Text>
        </Pressable>
        <QuranStudentPanel />
      </View>
    );
  }

  if (lessonId) {
    return (
      <ArabicLessonPlayer
        lessonId={lessonId}
        selfStudySessionId={ssSessionId}
        onBack={() => {
          setLessonId(null);
          setSsSessionId(null);
        }}
        onComplete={async () => {
          setLessonId(null);
          setSsSessionId(null);
          if (me?.learner?.id) await reloadToday(me.learner.id);
        }}
      />
    );
  }

  const school = contexts.filter((c) => c.kind === "school");
  const ss = contexts.filter((c) => c.kind === "self_study");
  const subscribed = Boolean(me?.entitlements?.has_active_subscription);
  const learner = me?.learner;
  const primary = today?.primary;
  const band =
    parseKidsAgeBand(learner?.age_band || undefined) ||
    ageBandFromYears(learner?.age_years, learner?.learner_kind);
  const accent = kids.enabled ? kids.theme.cta : colors.brand;
  const accentInk = kids.enabled ? kids.theme.ctaInk : "#fff";
  const cardBorder = kids.enabled ? kids.theme.cardBorder : colors.line;
  const cardRadius = kids.enabled ? kids.theme.radiusCard : 12;

  const featureCards = (
    <View style={styles.featureRow}>
      <Pressable
        onPress={() => setShowQuran(true)}
        style={({ pressed }) => [
          styles.featureCard,
          styles.quranCard,
          pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] },
        ]}
        accessibilityRole="button"
        accessibilityLabel={t("self_study.quran_kareem")}
      >
        <Image source={QURAN_ICON} style={styles.featureArt} contentFit="cover" />
      </Pressable>

      <Pressable
        onPress={() => {
          if (primary?.lesson_id) {
            openLesson(Number(primary.lesson_id), primary.id);
            return;
          }
          setTab("learn");
        }}
        style={({ pressed }) => [
          styles.featureCard,
          styles.arabicCard,
          pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] },
        ]}
        accessibilityRole="button"
        accessibilityLabel={t("self_study.arabic")}
      >
        <Image source={ARABIC_ICON} style={styles.featureArt} contentFit="cover" />
      </Pressable>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.pad}>
        {featureCards}
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.pad}>
      {kids.enabled ? (
        <KidsHero
          title={learner?.display_name || "Self Study"}
          subtitle="School and personal learning stay separated"
          chips={[band, subscribed ? "Subscribed" : "No plan"].filter(Boolean)}
          initials={(learner?.display_name || "SS").slice(0, 2)}
          avatarUri={mediaUrl(user?.avatar_url)}
        />
      ) : (
        <>
          <Text style={[styles.title, { color: colors.ink }]}>Self Study</Text>
          <Text style={{ color: colors.muted, marginTop: 6 }}>
            School and personal learning stay separated. Switch context when both are available.
          </Text>
        </>
      )}

      {featureCards}

      {error ? (
        <Text style={{ color: colors.muted, marginTop: 10 }}>
          Plan status unavailable — Quran and Arabic still work above.
        </Text>
      ) : null}

      <View style={styles.tabs}>
        {TABS.map((t) => {
          const on = tab === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[
                styles.tab,
                { borderRadius: kids.enabled ? kids.theme.radiusIcon : 8 },
                on && { backgroundColor: accent },
              ]}
            >
              <Text style={[styles.tabLabel, { color: on ? accentInk : colors.muted }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {tab === "home" ? (
        <View>
          {school.length > 0 || ss.length > 0 ? (
            <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Learning contexts</Text>
              {school.map((c, i) => (
                <Text key={`s-${i}`} style={{ color: colors.muted, marginTop: 4 }}>
                  School · {String(c.role)}
                </Text>
              ))}
              {ss.map((c, i) => (
                <Text key={`ss-${i}`} style={{ color: colors.muted, marginTop: 4 }}>
                  Self Study · {c.display_name || c.role}
                </Text>
              ))}
            </View>
          ) : null}

          {!learner ? (
            <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
              <Text style={{ color: colors.muted }}>
                No Self Study learner profile yet.
                {assessmentOn
                  ? " Take the free placement inside the app to get started."
                  : " Placement opens here when public assessment is enabled."}
              </Text>
              {assessmentOn ? (
                <Pressable
                  style={[styles.cta, { backgroundColor: accent, borderRadius: cardRadius - 4 }]}
                  onPress={() => setShowPlacement(true)}
                >
                  <Text style={[styles.ctaText, { color: accentInk }]}>Start placement in app</Text>
                </Pressable>
              ) : null}
            </View>
          ) : !subscribed ? (
            <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>{learner.display_name}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                No active subscription. Plans are shown after assessment; live checkout stays disabled until approval.
              </Text>
            </View>
          ) : (
            <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Today&apos;s session</Text>
              {primary ? (
                <>
                  <Text style={{ color: colors.muted, marginTop: 6 }}>
                    {primary.session_kind} · {primary.estimated_minutes} min
                  </Text>
                  {(primary.why_ar || primary.why) ? (
                    <Text style={{ color: colors.muted, marginTop: 4 }}>
                      Why: {primary.why_ar || primary.why}
                    </Text>
                  ) : null}
                  {(primary.activities || []).slice(0, 4).map((a, i) => (
                    <Text key={i} style={{ color: colors.ink, marginTop: 4 }}>
                      {i + 1}. {a.title || `Lesson ${a.lesson_id}`}
                    </Text>
                  ))}
                  {primary.lesson_id ? (
                    <Pressable
                      style={[styles.cta, { backgroundColor: accent, borderRadius: cardRadius - 4 }]}
                      onPress={() => openLesson(Number(primary.lesson_id), primary.id)}
                    >
                      <Text style={[styles.ctaText, { color: accentInk }]}>
                        {primary.action === "continue" ? "Continue in app" : "Start in app"}
                      </Text>
                    </Pressable>
                  ) : null}
                </>
              ) : today?.next_session ? (
                <Text style={{ color: colors.muted, marginTop: 6 }}>
                  Not a study day. Next: {today.next_session.scheduled_on} ·{" "}
                  {today.next_session.estimated_minutes} min
                </Text>
              ) : (
                <Text style={{ color: colors.muted, marginTop: 6 }}>
                  No scheduled session yet. Curriculum must be activated first.
                </Text>
              )}
            </View>
          )}
        </View>
      ) : null}

      {tab === "learn" ? (
        <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>Learn</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Follow Today&apos;s Arabic lesson in the app — pages and approved audio only.
          </Text>
          {primary?.lesson_id ? (
            <Pressable
              style={[styles.cta, { backgroundColor: accent, borderRadius: cardRadius - 4 }]}
              onPress={() => openLesson(Number(primary.lesson_id), primary.id)}
            >
              <Text style={[styles.ctaText, { color: accentInk }]}>Open today&apos;s lesson</Text>
            </Pressable>
          ) : (
            <Text style={{ color: colors.muted, marginTop: 8 }}>No lesson scheduled for today.</Text>
          )}
        </View>
      ) : null}

      {tab === "practice" ? (
        <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>Practice</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Reviews come from scheduled Self Study sessions. Placement stays inside the app when enabled.
          </Text>
          {primary?.lesson_id ? (
            <Pressable
              style={[styles.cta, { backgroundColor: accent, borderRadius: cardRadius - 4 }]}
              onPress={() => openLesson(Number(primary.lesson_id), primary.id)}
            >
              <Text style={[styles.ctaText, { color: accentInk }]}>Open lesson in app</Text>
            </Pressable>
          ) : null}
          {assessmentOn ? (
            <Pressable
              style={[styles.cta, { backgroundColor: accent, borderRadius: cardRadius - 4, marginTop: 8 }]}
              onPress={() => setShowPlacement(true)}
            >
              <Text style={[styles.ctaText, { color: accentInk }]}>Placement in app</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {tab === "progress" ? (
        <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>Progress</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Progress synchronises with the web study home for the same learner account.
          </Text>
          {learner ? (
            <Text style={{ color: colors.muted, marginTop: 8 }}>
              Arabic: {me?.entitlements?.arabic_access ? "on" : "off"} · Quran:{" "}
              {me?.entitlements?.quran_access ? "on" : "off"}
            </Text>
          ) : (
            <Text style={{ color: colors.muted, marginTop: 8 }}>Complete assessment to start tracking.</Text>
          )}
        </View>
      ) : null}

      {tab === "account" ? (
        <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>Account</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Independent learners are not forced to connect to a school. Subscriptions stay learner-scoped.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16 },
  center: { padding: 24, alignItems: "center" },
  title: { fontSize: 22, fontWeight: "700" },
  featureRow: { flexDirection: "row", gap: 10, marginTop: 16 },
  featureCard: {
    flex: 1,
    borderRadius: 22,
    overflow: "hidden",
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
    aspectRatio: 1,
    backgroundColor: "#fff",
  },
  quranCard: {
    shadowColor: "#0A4A40",
  },
  arabicCard: {
    shadowColor: "#12365F",
  },
  featureArt: {
    width: "100%",
    height: "100%",
  },
  quranBack: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 8,
    alignSelf: "flex-start",
  },
  quranBackText: { fontSize: 15, fontWeight: "700" },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14, marginBottom: 10 },
  tab: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  tabLabel: { fontSize: 13, fontWeight: "600" },
  card: { borderWidth: 1.5, borderRadius: 12, padding: 14, marginTop: 10, backgroundColor: "rgba(255,255,255,0.92)" },
  cardTitle: { fontSize: 16, fontWeight: "700" },
  cta: { marginTop: 12, borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  ctaText: { fontWeight: "700" },
});

import { Image } from "expo-image";
import { ChevronLeft } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import {
  selfStudyApi,
  unfinishedLessonProgress,
  type SelfStudyHomeProgress,
  type SelfStudyMe,
  type SelfStudyToday,
} from "../api/selfStudy";
import { useAuth } from "../auth/AuthContext";
import { useI18n } from "../i18n";
import { mediaUrl } from "../lib/mediaUrl";
import { KidsHero } from "./kids/KidsHero";
import { QuranStudentPanel } from "./quran/QuranStudentPanel";
import { PlacementWebPanel } from "./self-study/PlacementWebPanel";
import { ArabicLessonPlayer } from "./study/ArabicLessonPlayer";
import { SelfHome } from "../screens/self/learning/SelfHome";
import { SelfProgress } from "../screens/self/more/SelfProgress";
import { MenuLink } from "../screens/shared/menu";
import { PreferencesPanel } from "./PreferencesPanel";
import { useKidsTheme } from "../theme/KidsThemeContext";
import { parseKidsAgeBand, ageBandFromYears } from "../theme/kidsThemes";
import { useTheme } from "../theme/ThemeContext";

const QURAN_ICON = require("../../assets/self-study/quran-icon.jpg");
const ARABIC_ICON = require("../../assets/self-study/arabic-icon.jpg");

const TABS = ["home", "learn", "practice", "progress", "account"] as const;
type TabId = (typeof TABS)[number] | "preferences";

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
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof selfStudyApi.dailySummary>> | null>(null);
  const [homeProgress, setHomeProgress] = useState<SelfStudyHomeProgress | null>(null);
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
        const ent = mine.entitlements;
        if (
          mine.learner?.id &&
          ent?.has_active_subscription &&
          (ent.arabic_access || ent.quran_access)
        ) {
          await reloadToday(mine.learner.id);
          const [day, progress] = await Promise.all([
            selfStudyApi.dailySummary(mine.learner.id).catch(() => null),
            selfStudyApi.homeProgress(mine.learner.id).catch(() => null),
          ]);
          if (!cancelled) {
            setSummary(day);
            setHomeProgress(progress);
          }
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
  const lessonProgress = unfinishedLessonProgress(primary ?? null);
  const quranToday = summary?.quran?.today;
  const quranAyahs = [
    ...(quranToday?.sabaq || []),
    ...(quranToday?.sabqi || []),
    ...(quranToday?.manzil || []),
  ];
  const quranMins = summary?.quran?.estimated_minutes || summary?.quran?.programme?.session_minutes || 15;
  const quranTarget = homeProgress?.quran?.target_verses || 0;
  const quranPractised = homeProgress?.quran?.practised || 0;
  const quranPct = quranTarget > 0 ? Math.min(99, Math.round((quranPractised / quranTarget) * 100)) : 0;
  const quranUnfinished = Boolean(summary?.quran?.bound && quranAyahs.length);
  const quranChapter = summary?.quran?.programme?.goal_chapter;
  const quranSurah = quranChapter ? `Surah ${quranChapter}` : homeProgress?.quran?.surah || "Quran";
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
        {TABS.map((id) => {
          const on = tab === id || (id === "account" && tab === "preferences");
          return (
            <Pressable
              key={id}
              onPress={() => setTab(id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[
                styles.tab,
                { borderRadius: kids.enabled ? kids.theme.radiusIcon : 8 },
                on && { backgroundColor: accent },
              ]}
            >
              <Text style={[styles.tabLabel, { color: on ? accentInk : colors.muted }]}>{t(`nav.${id}`)}</Text>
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
            <SelfHome
              avatar={(learner.display_name || "SS").slice(0, 2).toUpperCase()}
              eyebrow={learner.age_band ? `Self Study · ${learner.age_band}` : "Self Study"}
              title={`Assalamu alaikum, ${learner.display_name.split(" ")[0]}`}
              access={{
                arabic: Boolean(me?.entitlements?.arabic_access),
                quran: Boolean(me?.entitlements?.quran_access),
              }}
              goalMinutes={0}
              goalTarget={Math.max(1, primary?.estimated_minutes || today?.session_minutes || quranMins || 20)}
              streak={homeProgress?.streak_days ? `${homeProgress.streak_days}-day` : ""}
              showDemo={false}
              current={
                lessonProgress && primary?.lesson_id
                  ? {
                      id: String(primary.lesson_id),
                      title: primary.activities?.[0]?.title || primary.why || primary.session_kind,
                      ar: primary.why_ar || "",
                      art: "school",
                      mins: primary.estimated_minutes,
                      pct: lessonProgress.pct,
                      minsLeft: lessonProgress.minsLeft,
                    }
                  : null
              }
              quranBar={
                quranUnfinished
                  ? {
                      pct: quranPct,
                      line: `about ${Math.max(1, Math.ceil(quranMins * (1 - quranPct / 100)))} min left`,
                    }
                  : null
              }
              quran={{
                surah: quranSurah,
                surahAr: quranAyahs[0] || "",
                target: quranAyahs.length ? quranAyahs.slice(0, 3).join(" · ") : "Today",
                recent: quranToday?.sabqi?.[0] || quranToday?.manzil?.[0] || homeProgress?.quran?.recent || "",
              }}
              arabicUnit={primary?.why || "Today's Arabic"}
              arabicPct={0}
              quranPct={0}
              week={["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => ({
                day,
                state: i === new Date().getDay() ? "today" : "rest",
              }))}
              badges={[]}
              onOpenLesson={(id) => openLesson(Number(id), primary?.id)}
              onStartQuran={() => setShowQuran(true)}
              onOpenLearn={(kind) => {
                if (kind === "quran") setShowQuran(true);
                else setTab("learn");
              }}
              onTimetable={() => setTab("progress")}
              onAssessments={() => {
                if (assessmentOn) setShowPlacement(true);
              }}
              onAchievements={() => setTab("progress")}
              labels={{
                streakSuffix: "streak not recorded yet",
                monthlyAssessment: today?.next_session ? "Next session" : "Coming up",
                assessmentSubArabic: today?.next_session
                  ? `${today.next_session.scheduled_on} · ${today.next_session.estimated_minutes} min`
                  : "Nothing scheduled",
                assessmentSubQuran: today?.next_session?.why || "Nothing scheduled",
                arabicTime: "",
                revisionSub: today?.next_session?.scheduled_on || "",
              }}
            />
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
        learner && homeProgress ? (
          <SelfProgress
            access={{
              arabic: Boolean(me?.entitlements?.arabic_access),
              quran: Boolean(me?.entitlements?.quran_access && homeProgress.quran),
            }}
            done={homeProgress.done}
            total={Math.max(homeProgress.total, homeProgress.done)}
            minutes={[0, 0, 0, 0, 0, 0, 0]}
            minutesMeasured={homeProgress.minutes_measured}
            streakDays={homeProgress.streak_days}
            skills={homeProgress.skills}
            weakSkills={homeProgress.weak_skills}
            monthlyDone={homeProgress.monthly_done}
            quran={{
              practised: homeProgress.quran?.practised || 0,
              selfReported: homeProgress.quran?.self_reported || 0,
              parentConfirmed: homeProgress.quran?.verified || 0,
              surah: homeProgress.quran?.surah || "Quran",
              targetVerses: homeProgress.quran?.target_verses || 0,
              recent: homeProgress.quran?.recent || "",
            }}
            stars={0}
            badges={[]}
            labels={{
              demo: "",
              sample: "",
              placementSub: homeProgress.placement_note || "Not taken yet",
              placementLevel: homeProgress.placement_level || "—",
              monthlyNotTaken: homeProgress.monthly_note || "Not taken yet",
              parentConfirmed: "Verified",
              studied: homeProgress.minutes_measured ? "{mins} min studied this week" : "Study minutes are not measured yet",
            }}
          />
        ) : (
          <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
            <Text style={[styles.cardTitle, { color: colors.ink }]}>Progress</Text>
            <Text style={{ color: colors.muted, marginTop: 4 }}>
              {learner ? "Progress appears after the first study session." : "Complete assessment to start tracking."}
            </Text>
          </View>
        )
      ) : null}

      {tab === "account" ? (
        <View style={[styles.card, { backgroundColor: colors.panel, borderColor: cardBorder, borderRadius: cardRadius }]}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>{t("nav.account")}</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Independent learners are not forced to connect to a school. Subscriptions stay learner-scoped.
          </Text>
          <MenuLink icon="settings" title={t("more.preferences")} subtitle={t("more.hint.preferences")} onPress={() => setTab("preferences")} last />
        </View>
      ) : null}
      {tab === "preferences" ? <PreferencesPanel /> : null}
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

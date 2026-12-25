import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { router, type Href } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import {
  selfStudyApi,
  unfinishedLessonProgress,
  type SelfStudyHomeProgress,
  type SelfStudyMe,
  type SelfStudyToday,
} from "../api/selfStudy";
import { quranApi } from "../api/quran";
import { useI18n, useRtlFlip } from "../i18n";
import { PlacementWebPanel } from "./self-study/PlacementWebPanel";
import { LiveLearn, LivePractice } from "../screens/self/learning/LiveLearn";
import { LiveLessonPlayer } from "../screens/self/learning/LiveLessonPlayer";
import { LiveQuran } from "../screens/self/learning/LiveQuran";
import { SelfHome } from "../screens/self/learning/SelfHome";
import { SelfProgress } from "../screens/self/more/SelfProgress";
import { MenuLink } from "../screens/shared/menu";
import { PreferencesPanel } from "./PreferencesPanel";
import { useKidsTheme } from "../theme/KidsThemeContext";
import { useTheme } from "../theme/ThemeContext";

const TABS = ["home", "learn", "practice", "progress", "account"] as const;

function weekDays(locale: string) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
  const labels =
    locale === "ar"
      ? ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"]
      : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return labels.map((day, i) => {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    return {
      day,
      date: date.getDate(),
      state: date.toDateString() === now.toDateString() ? ("today" as const) : ("rest" as const),
    };
  });
}
type TabId = (typeof TABS)[number] | "preferences";

type PanelSection = "home" | "learn" | "practice" | "progress";

export function SelfStudyHomePanel({
  section,
  onSection,
  learnerId,
  childName,
}: {
  section?: PanelSection;
  onSection?: (section: PanelSection) => void;
  learnerId?: number | null;
  childName?: string;
} = {}) {
  const { colors } = useTheme();
  const { t, isRtl, locale } = useI18n();
  const rtlFlip = useRtlFlip();
  const align = isRtl ? ("right" as const) : ("left" as const);
  const SETUP_QURAN = "/(auth)/setup-quran" as Href;
  const kids = useKidsTheme();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<SelfStudyMe | null>(null);
  const [today, setToday] = useState<SelfStudyToday | null>(null);
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof selfStudyApi.dailySummary>> | null>(null);
  const [homeProgress, setHomeProgress] = useState<SelfStudyHomeProgress | null>(null);
  const [localTab, setLocalTab] = useState<TabId>("home");
  const tab: TabId = section ?? localTab;
  const setTab = (next: TabId) => {
    if (onSection && (next === "home" || next === "learn" || next === "practice" || next === "progress")) {
      onSection(next);
      return;
    }
    setLocalTab(next);
  };
  const [lessonId, setLessonId] = useState<number | null>(null);
  const [ssSessionId, setSsSessionId] = useState<number | null>(null);
  const [assessmentOn, setAssessmentOn] = useState(false);
  const [showPlacement, setShowPlacement] = useState(false);
  const [showQuran, setShowQuran] = useState(false);
  const [quranPlayer, setQuranPlayer] = useState(false);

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
        const pub = await selfStudyApi.publicStatus().catch(() => ({ module_enabled: false, public_assessment_enabled: false }));
        const mine = learnerId
          ? await selfStudyApi.parentChildren().then((res) => {
              const hit = (res.children || []).find((row) => row.learner.id === learnerId);
              return {
                learner: { id: learnerId, display_name: childName || hit?.learner.display_name || "Child" },
                entitlements: hit?.entitlements || { arabic_access: false, quran_access: false, has_active_subscription: false },
              };
            })
          : await selfStudyApi.me();
        const qToday = await quranApi.meToday().catch(() => null);
        if (cancelled) return;
        const quranOpen = Boolean(qToday || mine.entitlements?.quran_access);
        const resolved = {
          learner: mine.learner || (quranOpen ? { id: 0, display_name: childName || "Quran" } : null),
          entitlements: {
            ...(mine.entitlements || {}),
            quran_access: quranOpen,
            arabic_access: Boolean(mine.entitlements?.arabic_access),
          },
        };
        setMe(resolved);
        setAssessmentOn(Boolean(pub.public_assessment_enabled));
        const ent = resolved.entitlements;
        if (
          mine.learner?.id &&
          (ent?.arabic_access || ent?.quran_access)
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
  }, [learnerId, childName]);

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
        {quranPlayer ? null : (
          <Pressable
            onPress={() => setShowQuran(false)}
            style={[styles.quranBack, rtlFlip && styles.rowRtl, isRtl && { alignSelf: "flex-end" }]}
            accessibilityRole="button"
            accessibilityLabel={t("onboarding.back")}
          >
            {isRtl ? (
              <ChevronRight size={18} color={colors.brand} strokeWidth={2.2} />
            ) : (
              <ChevronLeft size={18} color={colors.brand} strokeWidth={2.2} />
            )}
            <Text style={[styles.quranBackText, { color: colors.brand }]}>{t("onboarding.back")}</Text>
          </Pressable>
        )}
        <LiveQuran
          onClosePlayer={() => {
            setQuranPlayer(false);
            setShowQuran(false);
          }}
          onPlayerOpen={setQuranPlayer}
        />
      </View>
    );
  }

  if (lessonId) {
    return (
      <LiveLessonPlayer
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

  const subscribed = Boolean(me?.entitlements?.arabic_access || me?.entitlements?.quran_access);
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
  const quranSurah = quranChapter
    ? locale === "ar"
      ? `سورة ${quranChapter}`
      : `Surah ${quranChapter}`
    : homeProgress?.quran?.surah || t("quran.title");
  const accent = kids.enabled ? kids.theme.cta : colors.brand;
  const accentInk = kids.enabled ? kids.theme.ctaInk : "#fff";
  const cardBorder = kids.enabled ? kids.theme.cardBorder : colors.line;
  const cardRadius = kids.enabled ? kids.theme.radiusCard : 12;

  if (loading) {
    return (
      <View style={styles.pad}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.pad}>
      {error ? (
        <Text style={{ color: colors.muted, marginBottom: 10, textAlign: align }}>
          {t("self.plan_unavailable")}
        </Text>
      ) : null}

      {tab === "home" ? (
        <View>
          {!learner ? (
            <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
              <Text style={{ color: colors.muted, textAlign: align }}>
                {t("self.no_profile")} {assessmentOn ? t("self.placement_on") : t("self.placement_off")}
              </Text>
              {assessmentOn ? (
                <Pressable
                  style={[styles.cta, { backgroundColor: accent, borderRadius: cardRadius - 4 }]}
                  onPress={() => setShowPlacement(true)}
                >
                  <Text style={[styles.ctaText, { color: accentInk }]}>{t("self.start_placement")}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : !subscribed ? (
            <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
              <Text style={[styles.cardTitle, { color: colors.ink, textAlign: align }]}>{learner.display_name}</Text>
              <Text style={{ color: colors.muted, marginTop: 4, textAlign: align }}>
                {t("self.no_subscription")}
              </Text>
            </View>
          ) : (
            <SelfHome
              avatar={(learner.display_name || "SS").slice(0, 2).toUpperCase()}
              eyebrow=""
              title=""
              access={{
                arabic: Boolean(me?.entitlements?.arabic_access),
                quran: Boolean(me?.entitlements?.quran_access),
              }}
              goalMinutes={0}
              goalTarget={Math.max(1, primary?.estimated_minutes || today?.session_minutes || quranMins || 20)}
              streak={homeProgress?.streak_days ? `${homeProgress.streak_days}-day` : ""}
              showDemo={false}
              showGoal={false}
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
                      line: t("self.home.min_left").replace("{n}", String(Math.max(1, Math.ceil(quranMins * (1 - quranPct / 100))))),
                    }
                  : null
              }
              quran={{
                surah: quranSurah,
                surahAr: quranAyahs[0] || "",
                target: quranAyahs.length ? quranAyahs.slice(0, 3).join(" · ") : t("self.home.today"),
                recent: quranToday?.sabqi?.[0] || quranToday?.manzil?.[0] || homeProgress?.quran?.recent || "",
              }}
              arabicUnit={primary?.why || t("self.home.today_arabic")}
              arabicPct={0}
              quranPct={0}
              week={weekDays(locale)}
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
                arabicLearning: t("self.home.arabic_learning"),
                quranMemorisation: t("self.home.quran_memorisation"),
                todaysSession: t("self.home.todays_session"),
                timetable: t("self.home.timetable"),
                arabic: t("self.home.arabic"),
                review: t("self.home.review"),
                today: t("self.home.today"),
                min: t("self.home.min"),
                comingUp: t("self.home.coming_up"),
                upcoming: t("self.home.upcoming"),
                revision: t("self.home.revision"),
                thisWeek: t("self.home.this_week"),
                open: t("self.home.open"),
                recentAchievements: t("self.home.recent"),
                all: t("self.home.all"),
                quranSession: quranAyahs.length ? `${t("self.home.quran_memorisation")} · ${quranAyahs.slice(0, 2).join("–")}` : t("self.home.quran_today"),
                quranSessionSub: `${quranMins} ${t("self.home.min")}`,
                streakSuffix: t("self.home.nothing_scheduled"),
                monthlyAssessment: today?.next_session ? t("self.home.next_session") : t("self.home.coming_up"),
                assessmentSubArabic: today?.next_session
                  ? `${today.next_session.scheduled_on} · ${today.next_session.estimated_minutes} ${t("self.home.min")}`
                  : t("self.home.nothing_scheduled"),
                assessmentSubQuran: today?.next_session?.why || t("self.home.nothing_scheduled"),
                arabicTime: "",
                revisionSub: today?.next_session?.scheduled_on || "",
              }}
            />
          )}
        </View>
      ) : null}

      {tab === "learn" ? <LiveLearn /> : null}

      {tab === "practice" ? (
        <View>
          <LivePractice onOpenLesson={(id, session) => openLesson(id, session)} />
          {assessmentOn ? (
            <Pressable
              style={[styles.cta, { backgroundColor: accent, borderRadius: cardRadius - 4, marginTop: 8 }]}
              onPress={() => setShowPlacement(true)}
            >
              <Text style={[styles.ctaText, { color: accentInk }]}>{t("self.placement_in_app")}</Text>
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
              eyebrow: locale === "ar" ? "التقدم" : "Progress",
              title: locale === "ar" ? "تقدّمي" : "My progress",
              overall: locale === "ar" ? "الإجمالي" : "overall",
              completed: locale === "ar" ? "{done} من {total} مكتمل" : "{done} of {total} completed",
              studied: homeProgress.minutes_measured
                ? locale === "ar"
                  ? "{mins} دقيقة دراسة هذا الأسبوع"
                  : "{mins} min studied this week"
                : locale === "ar"
                  ? "دقائق الدراسة غير مقاسة بعد"
                  : "Study minutes are not measured yet",
              streakDays: locale === "ar" ? "{n} يوم" : "{n}-day",
              streak: locale === "ar" ? "متتالية" : "streak",
              weekly: locale === "ar" ? "نشاط الأسبوع" : "Weekly activity",
              minutes: locale === "ar" ? "دقائق" : "minutes",
              minutesUnknown: locale === "ar" ? "الدقائق غير مقاسة بعد." : "Minutes are not measured yet.",
              skillPractice: locale === "ar" ? "تدريب المهارات" : "Skill practice",
              participation: locale === "ar" ? "المشاركة" : "Participation",
              needsImprovement: locale === "ar" ? "يحتاج تحسين: {skills}" : "Needs improvement: {skills}",
              noPractice: locale === "ar" ? "لا يوجد تدريب مسجّل بعد." : "No practice recorded yet.",
              assessmentResults: locale === "ar" ? "نتائج التقييم" : "Assessment results",
              placementTest: locale === "ar" ? "اختبار تحديد المستوى" : "Placement test",
              placementSub: homeProgress.placement_note || (locale === "ar" ? "لم يُجرَ بعد" : "Not taken yet"),
              placementLevel: homeProgress.placement_level || "—",
              monthly: locale === "ar" ? "التقييم الشهري" : "Monthly assessment",
              monthlyDone: locale === "ar" ? "مكتمل" : "Completed",
              monthlyNotTaken: homeProgress.monthly_note || (locale === "ar" ? "لم يُجرَ بعد" : "Not taken yet"),
              upcoming: locale === "ar" ? "قادم" : "Upcoming",
              quranTitle: locale === "ar" ? "حفظ القرآن" : "Quran memorisation",
              notVerified: locale === "ar" ? "غير موثّق" : "Not verified",
              practised: locale === "ar" ? "تدرّب" : "Practised",
              selfReported: locale === "ar" ? "أبلغ بنفسه" : "Self-reported",
              parentConfirmed: locale === "ar" ? "موثّق" : "Verified",
              quranNote: locale === "ar" ? "{surah} · من {total} آية هدف. المراجعة: {recent}." : "{surah} · of {total} target verses. Revision: {recent}.",
              starsBadges: locale === "ar" ? "النجوم والشارات" : "Stars & badges",
            }}
          />
        ) : (
          <View style={[styles.card, { borderColor: cardBorder, borderRadius: cardRadius }]}>
            <Text style={[styles.cardTitle, { color: colors.ink, textAlign: align }]}>{t("nav.progress")}</Text>
            <Text style={{ color: colors.muted, marginTop: 4, textAlign: align }}>
              {learner ? t("self.progress_after") : t("self.progress_assess")}
            </Text>
          </View>
        )
      ) : null}

      {tab === "account" ? (
        <View style={[styles.card, { backgroundColor: colors.panel, borderColor: cardBorder, borderRadius: cardRadius }]}>
          <Text style={[styles.cardTitle, { color: colors.ink, textAlign: align }]}>{t("nav.account")}</Text>
          <Text style={{ color: colors.muted, marginTop: 4, textAlign: align }}>
            {t("self.account_body")}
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
  rowRtl: { flexDirection: "row-reverse" },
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

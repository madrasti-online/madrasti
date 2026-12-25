/**
 * Live Learn / Practice — preview layouts fed by self-study, study, and Quran APIs.
 */
import { router, type Href } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { userMessageFromError } from "../../../api/client";
import { quranApi } from "../../../api/quran";
import { selfStudyApi, type SelfStudyHomeProgress, type SelfStudyToday } from "../../../api/selfStudy";
import { studyLessonsApi } from "../../../api/studyLessons";
import { studySchoolApi } from "../../../api/studySchool";
import { useI18n } from "../../../i18n";
import { useTheme } from "../../../theme/ThemeContext";
import { LiveLessonPlayer } from "./LiveLessonPlayer";
import { LiveQuran } from "./LiveQuran";
import { SBtn, SMuted } from "./parts";
import { SelfArabicJourney } from "./SelfArabicJourney";
import { SelfLearn, type SelfLearnTab } from "./SelfLearn";
import { SelfPractice } from "./SelfPractice";
import type { SelfLesson, SelfPracticeCategory, SelfUnit } from "./types";

const PACKS = "/packs" as Href;

type PlanSession = {
  id: number;
  scheduled_on: string;
  session_kind: string;
  status: string;
  lesson_id: number | null;
  titles: string[];
  minutes?: number | null;
};

type ArabicPlan = {
  state?: string;
  placement?: { level?: string | null } | null;
  plan?: { paused?: boolean } | null;
  completed_sessions?: number;
  upcoming?: PlanSession[];
  week?: PlanSession[];
};

export function LiveLearn({
  initialTab = "arabic",
  lockTab = false,
}: {
  initialTab?: SelfLearnTab;
  /** Student My learning already has a subject menu, so the Arabic/Quran segment stays hidden. */
  lockTab?: boolean;
}) {
  const { colors } = useTheme();
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [tab, setTab] = useState<SelfLearnTab>(initialTab);
  const tabPicked = React.useRef(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [arabic, setArabic] = useState(false);
  const [quran, setQuran] = useState(false);
  const [expired, setExpired] = useState(false);
  const [level, setLevel] = useState("");
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [units, setUnits] = useState<SelfUnit[]>([]);
  const [lessonId, setLessonId] = useState<number | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [today, setToday] = useState<SelfStudyToday | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const me = await selfStudyApi.me().catch(() => null);
      const entitled = Boolean(me?.entitlements?.has_active_subscription);
      setArabic(Boolean(me?.entitlements?.arabic_access));
      setQuran(Boolean(me?.entitlements?.quran_access));
      setExpired(Boolean(me?.learner && !entitled));
      const learnerId = me?.learner?.id;
      let plan: ArabicPlan | null = null;
      let day: SelfStudyToday | null = null;
      if (learnerId && entitled) {
        [plan, day] = await Promise.all([
          selfStudyApi.arabicPlan(learnerId).catch(() => null),
          selfStudyApi.today(learnerId).catch(() => null),
        ]);
      }
      setToday(day);
      const qToday = await quranApi.meToday().catch(() => null);
      if (qToday) setQuran(true);
      const sessions = [...(plan?.week || []), ...(plan?.upcoming || [])].filter(
        (s, i, all) => all.findIndex((x) => x.id === s.id) === i,
      );
      const currentId = day?.primary?.lesson_id || null;
      const lessons: SelfLesson[] = [];
      if (day?.primary?.lesson_id) {
        lessons.push({
          id: String(day.primary.lesson_id),
          title: day.primary.activities?.[0]?.title || day.primary.why || (ar ? "درس اليوم" : "Today's lesson"),
          ar: day.primary.why_ar || "",
          mins: day.primary.estimated_minutes || 0,
          kind: day.primary.session_kind === "assessment" ? "assessment" : "lesson",
          art: "school",
          status: "current",
        });
      }
      for (const s of sessions) {
        if (!s.lesson_id || s.lesson_id === currentId || lessons.some((l) => l.id === String(s.lesson_id))) continue;
        lessons.push({
          id: String(s.lesson_id),
          title: s.titles?.[0] || day?.primary?.why || (ar ? "درس" : "Lesson"),
          ar: "",
          mins: Number(s.minutes || 0),
          kind: s.session_kind === "assessment" ? "assessment" : s.session_kind === "revision" || s.session_kind === "review" ? "checkpoint" : "lesson",
          art: "family",
          status: s.status === "completed" ? "done" : "upcoming",
        });
      }
      if (!lessons.length) {
        const homework = await studySchoolApi.mine().catch(() => []);
        for (const hw of homework || []) {
          for (const item of hw.items || []) {
            if (!item.lesson_id) continue;
            lessons.push({
              id: String(item.lesson_id),
              title: item.title || hw.title,
              ar: "",
              mins: 0,
              kind: "lesson",
              art: "school",
              status: "upcoming",
            });
          }
        }
        if (lessons.length) setArabic(true);
      }
      if (lessons.length && !lessons.some((l) => l.status === "current")) {
        const first = lessons.find((l) => l.status !== "done");
        if (first) first.status = "current";
      }
      await Promise.all(
        lessons.map(async (lesson) => {
          if (lesson.title && lesson.title !== "Lesson" && lesson.title !== "درس") return;
          const row = await studyLessonsApi.get(Number(lesson.id)).catch(() => null);
          if (row?.title) lesson.title = row.title;
        }),
      );
      const completed = Number(plan?.completed_sessions || 0);
      setDone(completed);
      setTotal(Math.max(completed + lessons.filter((l) => l.status !== "done").length, completed));
      setLevel(plan?.placement?.level || (lessons.length ? (ar ? "العربية" : "Arabic") : ar ? "لا مسار بعد" : "No path yet"));
      setUnits(lessons.length ? [{ id: "server", title: ar ? "دروسك" : "Your lessons", lessons }] : []);
      setSessionId(day?.primary?.id ?? null);
    } catch (e) {
      setErr(userMessageFromError(e, ar ? "تعذّر تحميل التعلّم" : "Could not load learning"));
    } finally {
      setLoading(false);
    }
  }, [ar]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (lockTab || loading || tabPicked.current) return;
    if (!arabic && quran) setTab("quran");
  }, [lockTab, loading, arabic, quran]);

  if (lessonId) {
    return (
      <LiveLessonPlayer
        lessonId={lessonId}
        selfStudySessionId={sessionId}
        onBack={() => {
          setLessonId(null);
          void load();
        }}
        onComplete={async () => {
          setLessonId(null);
          await load();
        }}
      />
    );
  }

  if (loading) {
    return (
      <View style={{ padding: 24, alignItems: "center" }}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const openLesson = (id: string) => {
    const n = Number(id);
    if (!n) return;
    setSessionId(today?.primary?.lesson_id === n ? today.primary.id : null);
    setLessonId(n);
  };

  if (lockTab) {
    return (
      <View>
        {err ? <SMuted style={{ textAlign: "right", marginBottom: 8 }}>{err}</SMuted> : null}
        {initialTab === "quran" ? (
          <LiveQuran />
        ) : (
          <SelfArabicJourney
            level={level}
            lessonsDone={done}
            lessonsTotal={total}
            pct={pct}
            units={units}
            onOpenLesson={openLesson}
          />
        )}
        {initialTab !== "quran" && !units.length ? (
          <SMuted style={{ textAlign: "right", marginTop: 12 }}>
            {ar ? "لا يوجد درس مجدول على الخادم." : "No lesson is scheduled on the server."}
          </SMuted>
        ) : null}
      </View>
    );
  }

  return (
    <View>
      {err ? <SMuted style={{ textAlign: "right", marginBottom: 8 }}>{err}</SMuted> : null}
      <SelfLearn
        tab={tab}
        onTab={(next) => {
          tabPicked.current = true;
          setTab(next);
        }}
        access={{ arabic, quran }}
        expired={expired}
        onSeePlans={() => router.push(PACKS)}
        arabic={{
          level,
          lessonsDone: done,
          lessonsTotal: total,
          pct,
          units,
          onOpenLesson: openLesson,
        }}
        quranContent={tab === "quran" && quran ? <LiveQuran /> : null}
        quran={{
          plan: { surah: "", surahAr: "", reciter: "", verses: [], marks: [] },
          reciters: [],
          onSetReciter: () => undefined,
          onStartQuran: () => undefined,
          onOpenVerse: () => undefined,
        }}
        labels={{
          eyebrow: ar ? "تعلّم" : "Learn",
          title: ar ? "تعلّمي" : "My learning",
          arabicLearning: ar ? "تعلّم العربية" : "Arabic Learning",
          quranLearning: ar ? "تعلّم القرآن" : "Quran Learning",
        }}
        arabicLabels={{
          currentLevel: ar ? "المستوى الحالي" : "Current level",
          of: ar ? "من" : "of",
          lessonsCompleted: ar ? "دروس مكتملة" : "lessons completed",
          lesson: ar ? "درس" : "Lesson",
          revisionCheckpoint: ar ? "مراجعة" : "Revision checkpoint",
          monthlyAssessment: ar ? "تقييم" : "Assessment",
          min: ar ? "د" : "min",
          completed: ar ? "مكتمل" : "Completed",
          resume: ar ? "متابعة" : "Resume",
          upNext: ar ? "التالي" : "Up next",
          locked: ar ? "مقفل" : "Locked",
        }}
      />
      {tab === "arabic" && arabic && !units.length ? (
        <SMuted style={{ textAlign: "right", marginTop: 12 }}>
          {ar ? "لا يوجد درس مجدول على الخادم." : "No lesson is scheduled on the server."}
        </SMuted>
      ) : null}
    </View>
  );
}

export function LivePractice({ onOpenLesson }: { onOpenLesson?: (lessonId: number, sessionId: number | null) => void }) {
  const { colors } = useTheme();
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<SelfStudyHomeProgress | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [arabic, setArabic] = useState(false);
  const [lessonId, setLessonId] = useState<number | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [openQuran, setOpenQuran] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const me = await selfStudyApi.me();
        if (!alive) return;
        setArabic(Boolean(me.entitlements?.arabic_access));
        if (me.learner?.id) {
          const [hp, day, miss] = await Promise.all([
            selfStudyApi.homeProgress(me.learner.id).catch(() => null),
            selfStudyApi.today(me.learner.id).catch(() => null),
            selfStudyApi.mistakes(me.learner.id).catch(() => ({ items: [] })),
          ]);
          if (!alive) return;
          setProgress(hp);
          setMistakes(miss.items?.length || 0);
          setLessonId(day?.primary?.lesson_id ?? null);
          setSessionId(day?.primary?.id ?? null);
        }
      } catch (e) {
        if (alive) setErr(userMessageFromError(e, ar ? "تعذّر تحميل التدريب" : "Could not load practice"));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [ar]);

  if (openQuran) return <LiveQuran onClosePlayer={() => setOpenQuran(false)} />;
  if (lessonId && onOpenLesson) {
    /* parent may host the player */
  }

  if (loading) {
    return (
      <View style={{ padding: 24, alignItems: "center" }}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  const skills = progress?.skills || [];
  const categories: SelfPracticeCategory[] = skills.map((s) => ({
    id: s.key,
    label: s.label,
    icon: "book",
    tone: "",
    pct: s.pct,
  }));
  if (mistakes > 0) {
    categories.push({ id: "mistakes", label: ar ? "أخطاء" : "Mistakes", icon: "book", tone: "rose", mistakes });
  }
  const weak = (progress?.weak_skills || [])
    .map((key) => categories.find((c) => c.id === key || c.label === key))
    .filter((c): c is SelfPracticeCategory => Boolean(c));

  return (
    <View>
      {err ? <SMuted style={{ textAlign: "right" }}>{err}</SMuted> : null}
      <SelfPractice
        arabic={arabic}
        weak={weak}
        categories={categories}
        stars={0}
        onOpenPractice={(id) => {
          if (id === "quran") {
            setOpenQuran(true);
            return;
          }
          if (lessonId) onOpenLesson?.(lessonId, sessionId);
        }}
        labels={{
          eyebrow: ar ? "تدريب" : "Practice",
          title: ar ? "منطقة التدريب" : "Practice area",
          dailyChallenge: ar ? "تحدي اليوم" : "Daily challenge",
          challengeArabic: lessonId ? (ar ? "افتح درس اليوم" : "Open today's lesson") : ar ? "لا درس اليوم" : "No lesson today",
          challengeQuran: ar ? "راجع آيات اليوم" : "Revise today's verses",
          challengeSub: ar ? "من الخطة المحفوظة على الخادم" : "From the plan saved on the server",
          recommended: ar ? "موصى به لك" : "Recommended for you",
          weakSkills: ar ? "مهارات تحتاج تدريباً" : "Weak skills",
          practiseToImprove: ar ? "تدرّب للتحسين" : "practise to improve",
          start: ar ? "ابدأ" : "Start",
          toReview: ar ? "للمراجعة" : "to review",
          complete: ar ? "مكتمل" : "complete",
          recommendedTag: ar ? "موصى به" : "Recommended",
          starsEarned: ar ? "نجوم" : "stars earned",
          rewards: ar ? "التقدّم يأتي من الخادم" : "Progress comes from the server",
        }}
      />
      {!categories.length ? (
        <SBtn
          variant="primary"
          full
          label={lessonId ? (ar ? "افتح درس اليوم" : "Open today's lesson") : ar ? "لا تدريب اليوم" : "No practice today"}
          disabled={!lessonId}
          onPress={() => lessonId && onOpenLesson?.(lessonId, sessionId)}
        />
      ) : null}
    </View>
  );
}

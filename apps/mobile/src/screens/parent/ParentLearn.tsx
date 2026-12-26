/**
 * Parent · Learn — child switcher, Arabic | Quran, then school / self study / tutor.
 */
import { router, type Href } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";

import { directoryApi, type DirectoryTutor, type TutorOffering } from "../../api/directory";
import { familyApi, type FamilyChildRow } from "../../api/family";
import type { Child, Homework } from "../../api/learning";
import { opsApi, type ParentBooking } from "../../api/ops";
import { quranApi } from "../../api/quran";
import { selfStudyApi } from "../../api/selfStudy";
import { userMessageFromError } from "../../api/client";
import { Icon, type IconName } from "../../components/icons/Icon";
import { Button, Card, Eyebrow, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useAuth } from "../../auth/AuthContext";
import { useI18n } from "../../i18n";
import { PlacementWebPanel } from "../../components/self-study/PlacementWebPanel";
import { LiveLearn } from "../self/learning/LiveLearn";
import { LiveClassroomPanel } from "../../components/LiveClassroomPanel";

const QURAN = "/quran" as Href;

type Subject = "arabic" | "quran";
type ViewName = "hub" | "choose" | "wizard" | "tutors" | "tutor";

export type LearnChild = {
  key: string;
  name: string;
  username: string | null;
  studentId: number | null;
  familyChildId: number | null;
  userId: number | null;
  hasPin: boolean;
  className: string;
  classNames: string[];
  schoolName: string;
};

type SelfRow = {
  learnerId: number;
  familyChildId: number | null;
  userId: number | null;
  name: string;
  arabic: boolean;
  quran: boolean;
};

const QURAN_RE = /quran|qur'an|قرآن|تحفيظ|tajweed|تجويد/i;
const ARABIC_RE = /arabic|عرب|عربي/i;

function subjectHit(text: string, subject: Subject) {
  return subject === "quran" ? QURAN_RE.test(text) : ARABIC_RE.test(text);
}

export function buildLearnChildren(school: Child[], family: FamilyChildRow[]): LearnChild[] {
  const usedFamily = new Set<number>();
  const rows: LearnChild[] = school.map((c) => {
    if (c.family_child_id) usedFamily.add(c.family_child_id);
    const fam = family.find((row) => row.id === c.family_child_id);
    return {
      key: `s-${c.id}`,
      name: c.full_name,
      username: fam?.username ?? null,
      studentId: c.id,
      familyChildId: c.family_child_id ?? null,
      userId: c.user_id ?? fam?.user_id ?? null,
      hasPin: Boolean(fam?.has_pin),
      className: c.class_name || "",
      classNames: c.class_names?.length ? c.class_names : c.class_name ? [c.class_name] : [],
      schoolName: c.school_name || "",
    };
  });
  for (const f of family) {
    if (usedFamily.has(f.id)) continue;
    if (rows.some((r) => r.familyChildId === f.id)) continue;
    rows.push({
      key: `f-${f.id}`,
      name: f.full_name,
      username: f.username,
      studentId: null,
      familyChildId: f.id,
      userId: f.user_id,
      hasPin: Boolean(f.has_pin),
      className: "",
      classNames: [],
      schoolName: "",
    });
  }
  return rows;
}

export type ParentLearnPreview = {
  family: FamilyChildRow[];
  selfRows?: SelfRow[];
  programme?: Record<string, unknown> | null;
  tutors?: DirectoryTutor[];
  offerings?: TutorOffering[];
  startView?: ViewName;
  startSubject?: Subject;
};

export function ParentLearn({
  schoolChildren,
  selectedStudentId,
  selectedFamilyChildId,
  bookings,
  homework,
  onSelectStudent,
  onSelectFamilyChild,
  onManage,
  onOpenCalendar,
  onReload,
  preview,
  startView,
  focusMode = null,
}: {
  schoolChildren: Child[];
  selectedStudentId: number | null;
  selectedFamilyChildId?: number | null;
  bookings: ParentBooking[];
  homework: Homework[];
  onSelectStudent: (id: number) => void;
  onSelectFamilyChild?: (id: number | null) => void;
  onManage: () => void;
  onOpenCalendar: () => void;
  onReload: () => void;
  preview?: ParentLearnPreview;
  startView?: ViewName;
  focusMode?: "school" | "self_study" | "tutor" | null;
}) {
  const { colors } = useTheme();
  const { t, isRtl } = useI18n();
  const { enterChildMode } = useAuth();
  const [family, setFamily] = useState<FamilyChildRow[]>([]);
  const [showPlacement, setShowPlacement] = useState(false);
  const [selfRows, setSelfRows] = useState<SelfRow[]>([]);
  const [quranKids, setQuranKids] = useState<Array<Record<string, unknown>>>([]);
  const [childKey, setChildKey] = useState("");
  const [subject, setSubject] = useState<Subject>(preview?.startSubject || "arabic");
  const [view, setView] = useState<ViewName>(startView || preview?.startView || "hub");
  const [programme, setProgramme] = useState<Record<string, unknown> | null>(null);
  const [progress, setProgress] = useState<Record<string, unknown> | null>(null);
  const [quranHomework, setQuranHomework] = useState<Array<Record<string, unknown>>>([]);
  const [weekReport, setWeekReport] = useState("");
  const [error, setError] = useState("");
  const [tutors, setTutors] = useState<DirectoryTutor[]>(preview?.tutors || []);
  const [tutor, setTutor] = useState<DirectoryTutor | null>(null);
  const [offerings, setOfferings] = useState<TutorOffering[]>([]);
  const [busy, setBusy] = useState(false);
  const [ownReady, setOwnReady] = useState(Boolean(preview));

  const children = useMemo(() => buildLearnChildren(schoolChildren, family), [schoolChildren, family]);
  const child = children.find((c) => c.key === childKey) || children[0] || null;

  const load = useCallback(async () => {
    setError("");
    if (preview) {
      setFamily(preview.family);
      setSelfRows(preview.selfRows || []);
      setQuranKids([]);
      return;
    }
    const [fam, ss, qKids] = await Promise.all([
      familyApi.list().catch(() => [] as FamilyChildRow[]),
      selfStudyApi.parentChildren().catch(() => ({ children: [] })),
      quranApi.parentChildren().catch(() => ({ children: [] })),
    ]);
    setFamily(fam);
    setSelfRows(
      (ss.children || []).map((row) => ({
        learnerId: row.learner.id,
        familyChildId: row.learner.family_child_id ?? null,
        userId: row.learner.user_id ?? null,
        name: row.learner.display_name,
        arabic: Boolean(row.entitlements?.arabic_access || row.entitlements?.has_active_subscription),
        quran: Boolean(row.entitlements?.quran_access || row.entitlements?.has_active_subscription),
      })),
    );
    setQuranKids(qKids.children || []);
    setOwnReady(true);
  }, [preview]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (startView) setView(startView);
  }, [startView]);

  useEffect(() => {
    if (view === "tutors") void openTutors();
    // Load the tutor list when Learn opens on Find a tutor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    if (!children.length) return;
    const familySelected = children.find((c) => c.familyChildId && c.familyChildId === selectedFamilyChildId && !c.studentId);
    const selected = familySelected || children.find((c) => c.studentId && c.studentId === selectedStudentId);
    setChildKey(selected?.key || children[0]!.key);
  }, [children, selectedStudentId, selectedFamilyChildId]);

  useEffect(() => {
    if (!child) {
      setProgramme(null);
      setProgress(null);
      setQuranHomework([]);
      setWeekReport("");
      return;
    }
    let cancelled = false;
    void (async () => {
      if (preview) {
        setProgramme(preview.programme ?? null);
        setProgress(null);
        setQuranHomework([]);
        setWeekReport("");
        return;
      }
      const prog = child.familyChildId
        ? await quranApi.parentChildProgramme(child.familyChildId).catch(() => ({ programme: null }))
        : { programme: null };
      const progess = child.studentId
        ? await quranApi.parentProgress(child.studentId).catch(() => null)
        : null;
      const hw = child.studentId
        ? await quranApi.parentHomework(child.studentId).catch(() => ({ assignments: [] }))
        : { assignments: [] };
      const learner = selfRows.find(
        (r) =>
          (child.familyChildId && r.familyChildId === child.familyChildId) ||
          (child.userId && r.userId === child.userId),
      );
      const report = learner
        ? await selfStudyApi.parentWeeklyReport(learner.learnerId).catch(() => null)
        : null;
      if (cancelled) return;
      setProgramme(prog.programme);
      setProgress(progess);
      setQuranHomework(hw.assignments || []);
      const attendance = (report?.arabic?.attendance || {}) as Record<string, unknown>;
      setWeekReport(
        attendance.completed != null || attendance.missed != null
          ? `${String(attendance.completed ?? 0)} lessons done · ${String(attendance.missed ?? 0)} missed`
          : "",
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [child, selfRows, preview]);

  const self = child
    ? selfRows.find(
        (r) =>
          (child.familyChildId && r.familyChildId === child.familyChildId) ||
          (child.userId && r.userId === child.userId),
      )
    : undefined;

  const childBookings = bookings.filter(
    (b) => child && b.student_name === child.name && !/declin|cancel/i.test(b.status || ""),
  );
  const classText = child ? `${child.classNames.join(" ")} ${child.className} ${child.schoolName}` : "";
  const subjectClass =
    child?.classNames.find((name) => subjectHit(name, subject)) ||
    (child && subjectHit(child.className, subject) ? child.className : "") ||
    "";
  const arabicHomework = homework.some(
    (h) =>
      child &&
      (!h.student_ids || !child.studentId || h.student_ids.includes(child.studentId)) &&
      subjectHit(`${h.class_name || ""} ${h.title || ""}`, "arabic"),
  );
  const schoolOn = Boolean(
    child &&
      (subject === "quran"
        ? subjectHit(classText, "quran") ||
          quranKids.some((k) => Number(k.student_id) === child.studentId && Number(k.open_homework || 0) > 0) ||
          quranHomework.length > 0
        : Boolean(child.studentId && child.className && !subjectHit(classText, "quran")) ||
          subjectHit(classText, "arabic") ||
          arabicHomework),
  );
  const selfOn = Boolean(subject === "quran" ? programme || self?.quran : self);
  const tutorBooking = childBookings.find((b) => subjectHit(`${b.offering || ""} ${b.note || ""} ${b.requested_slot || ""}`, subject));

  const openTutors = async () => {
    setView("tutors");
    setError("");
    if (preview) {
      setTutors(preview.tutors || []);
      return;
    }
    try {
      const rows = await directoryApi.tutors({ q: subject === "quran" ? "Quran" : "Arabic", limit: "30" });
      setTutors(rows.length ? rows : await directoryApi.tutors({ limit: "30" }));
    } catch (e) {
      setError(userMessageFromError(e, t("parent.tutors_load_fail")));
    }
  };

  const openTutor = async (row: DirectoryTutor) => {
    setTutor(row);
    setView("tutor");
    setOfferings([]);
    if (preview) {
      setOfferings(preview.offerings || []);
      return;
    }
    try {
      const [detail, classes] = await Promise.all([
        directoryApi.tutor(row.slug),
        directoryApi.tutorOfferings(row.slug).catch(() => [] as TutorOffering[]),
      ]);
      setTutor(detail);
      setOfferings(classes);
    } catch (e) {
      setError(userMessageFromError(e, t("parent.tutor_load_fail")));
    }
  };

  const book = async (offeringId: number) => {
    if (!child?.familyChildId) {
      setError(t("parent.tutor_need_child"));
      onManage();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await opsApi.parentCreateBooking({
        offering_id: offeringId,
        family_child_id: child.familyChildId,
        note: `${subject} for ${child.name}`,
      });
      setError("");
      setView("hub");
      onReload();
    } catch (e) {
      setError(userMessageFromError(e, t("parent.booking_fail")));
    } finally {
      setBusy(false);
    }
  };

  const studyOnPhone = () => {
    if (!child) return;
    const learner = self;
    enterChildMode({
      name: child.name,
      username: child.username,
      learnerId: learner?.learnerId ?? null,
      studentId: child.studentId,
      familyChildId: child.familyChildId,
      school: Boolean(child.studentId && child.schoolName),
      self: selfOn ? (subject === "quran" ? "quran" : "arabic") : learner?.quran && learner?.arabic ? "both" : learner?.quran ? "quran" : learner?.arabic ? "arabic" : null,
    });
  };

  if (view === "wizard" && child) {
    return (
      <View>
        {showPlacement ? <PlacementWebPanel onBack={() => setShowPlacement(false)} /> : null}
        <View style={showPlacement ? { display: "none" } : undefined}>
          <ParentLearnWizard
            child={child}
            subject={subject}
            onBack={() => setView("hub")}
            onManage={onManage}
            onDone={() => {
              setView("hub");
              void load();
            }}
            onPlacement={() => setShowPlacement(true)}
            onStudy={studyOnPhone}
            preview={Boolean(preview)}
          />
        </View>
      </View>
    );
  }

  if (view === "tutors") {
    return (
      <View style={{ gap: 10 }}>
        <Pressable onPress={() => setView(selfOn || schoolOn ? "hub" : "choose")}>
          <Text style={{ color: colors.brand, fontWeight: "800", textAlign: isRtl ? "right" : "left" }}>{t("parent.back_learn_subject").replace("{subject}", subject === "quran" ? t("parent.mode_quran") : t("parent.mode_arabic"))}</Text>
        </Pressable>
        <Eyebrow>{t("parent.tutor_for").replace("{name}", child?.name || "")}</Eyebrow>
        <Title>{t("parent.find_tutor")}</Title>
        {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
        {tutors.map((row) => (
          <Card key={row.id}>
            <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 16 }}>{row.display_name}</Text>
            <Text style={{ color: colors.muted, marginTop: 4 }}>
              {[row.subjects, row.city, row.rate_label || (row.rate_from_gbp != null ? t("parent.from_price").replace("{price}", String(row.rate_from_gbp)) : "")]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <View style={{ marginTop: 10 }}>
              <Button label={t("parent.view_book")} onPress={() => void openTutor(row)} />
            </View>
          </Card>
        ))}
        {!tutors.length ? <Text style={{ color: colors.muted }}>{t("parent.tutors_empty")}</Text> : null}
      </View>
    );
  }

  if (view === "tutor" && tutor) {
    return (
      <View style={{ gap: 10 }}>
        <Pressable onPress={() => setView("tutors")}>
          <Text style={{ color: colors.brand, fontWeight: "800", textAlign: isRtl ? "right" : "left" }}>{t("parent.back_tutors")}</Text>
        </Pressable>
        <Eyebrow>{t("parent.tutor_for").replace("{name}", child?.name || "")}</Eyebrow>
        <Title>{tutor.display_name}</Title>
        <Text style={{ color: colors.muted }}>{tutor.bio || tutor.subjects || t("parent.mode_tutor")}</Text>
        {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
        {offerings.map((o) => (
          <Card key={o.id}>
            <Text style={{ fontWeight: "800", color: colors.ink }}>{o.title}</Text>
            <Text style={{ color: colors.muted, marginTop: 4 }}>{o.schedule || t("parent.ask_time")}</Text>
            <View style={{ marginTop: 10 }}>
              <Button label={busy ? t("parent.sending") : t("parent.book_child")} onPress={() => void book(o.id)} loading={busy} />
            </View>
          </Card>
        ))}
        {!offerings.length ? <Text style={{ color: colors.muted }}>{t("parent.tutor_no_class")}</Text> : null}
      </View>
    );
  }

  if (view === "choose" && child) {
    return (
      <View style={{ gap: 10 }}>
        <Pressable onPress={() => setView("hub")}>
          <Text style={{ color: colors.brand, fontWeight: "800" }}>{t("parent.back_learn")}</Text>
        </Pressable>
        <Eyebrow>{`${t("parent.learn")} · ${child.name}`}</Eyebrow>
        <Title>{subject === "quran" ? t("parent.mode_quran") : t("parent.mode_arabic")}</Title>
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{t("parent.not_enrolled").replace("{name}", child.name).replace("{subject}", subject === "quran" ? t("parent.mode_quran") : t("parent.mode_arabic"))}</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>{t("parent.choose_start")}</Text>
        </Card>
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18 }}>{t("parent.self_study")}</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            {subject === "quran" ? t("parent.self_quran") : t("parent.self_arabic")}
          </Text>
          <View style={{ marginTop: 10 }}>
            <PathButton icon="spark" label={t("parent.start_self")} tone="saffron" onPress={() => setView("wizard")} />
          </View>
        </Card>
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18 }}>{t("parent.mode_tutor")}</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            {subject === "quran" ? t("parent.tutor_choose_quran") : t("parent.tutor_choose_arabic")}
          </Text>
          <View style={{ marginTop: 10 }}>
            <PathButton icon="headphones" label={t("parent.find_tutor")} tone="sky" onPress={() => void openTutors()} />
          </View>
        </Card>
      </View>
    );
  }

  const schoolPath = Boolean(child?.studentId && child.schoolName);
  const anySelf = Boolean(self || programme);
  const anyTutor = childBookings[0];
  const hasPath = schoolPath || anySelf || Boolean(anyTutor);

  return (
    <View style={{ gap: 10 }}>
      <Eyebrow>{t("parent.learn")}</Eyebrow>
      <Title>{child?.name || t("parent.learn")}</Title>
      {!children.length ? (
        <View style={{ gap: 10 }}>
          {!ownReady ? <Text style={{ color: colors.muted }}>{t("common.loading")}</Text> : null}
          {ownReady && (!focusMode || focusMode === "self_study") ? <LiveLearn /> : null}
          {ownReady && focusMode === "tutor" ? <LiveClassroomPanel mode="student" embedded /> : null}
          {ownReady && focusMode === "school" ? (
            <Card>
              <Button label={t("parent.find_school")} onPress={() => router.push("/(auth)/connect-school" as Href)} />
            </Card>
          ) : null}
          {ownReady && focusMode === "tutor" ? (
            <Button label={t("parent.find_tutor")} variant="secondary" onPress={() => void openTutors()} />
          ) : null}
          <Card>
            <Button label={t("parent.add_child")} variant="secondary" onPress={onManage} />
          </Card>
        </View>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {children.map((c) => {
              const on = child?.key === c.key;
              return (
                <Pressable
                  key={c.key}
                  onPress={() => {
                    setChildKey(c.key);
                    if (c.studentId) {
                      onSelectFamilyChild?.(null);
                      onSelectStudent(c.studentId);
                    } else if (c.familyChildId) {
                      onSelectFamilyChild?.(c.familyChildId);
                    }
                    setView("hub");
                  }}
                  style={[styles.kid, { borderColor: on ? colors.select : colors.line, backgroundColor: colors.panel }]}
                >
                  <Text style={{ fontWeight: "800", color: colors.ink }}>{c.name.split(" ")[0]}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>{on ? t("parent.selected") : t("parent.switch")}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {child?.hasPin ? (
            <Text style={{ color: colors.muted }}>{t("parent.login_ready")}</Text>
          ) : (
            <Text style={{ color: colors.muted }}>{t("parent.need_login")}</Text>
          )}
          <Button label={t("parent.study_phone")} onPress={studyOnPhone} />
          {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
          {schoolPath && (!focusMode || focusMode === "school") ? (
            <Card>
              <Eyebrow>{t("parent.mode_school")}</Eyebrow>
              <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18, marginTop: 4 }}>{child?.schoolName}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>{child?.className || t("parent.homework_attendance")}</Text>
              <View style={{ marginTop: 10 }}>
                <Button label={t("parent.open_class")} variant="secondary" onPress={onOpenCalendar} />
              </View>
            </Card>
          ) : null}
          {anySelf && (!focusMode || focusMode === "self_study") ? (
            <Card>
              <Eyebrow>{t("parent.mode_self")}</Eyebrow>
              <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18, marginTop: 4 }}>
                {[self?.arabic ? t("parent.arabic_learning") : null, programme || self?.quran ? t("parent.quran_plan") : null]
                  .filter(Boolean)
                  .join(" · ") || t("parent.mode_self")}
              </Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                {weekReport || t("parent.follow_progress")}
              </Text>
            </Card>
          ) : null}
          {anyTutor && (!focusMode || focusMode === "tutor") ? (
            <Card>
              <Eyebrow>{t("parent.mode_tutor")}</Eyebrow>
              <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18, marginTop: 4 }}>{anyTutor.offering}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>{anyTutor.requested_slot || anyTutor.status}</Text>
              {/pending/i.test(anyTutor.status || "") ? (
                <Text style={{ color: colors.muted, marginTop: 8 }}>{t("parent.booking_waiting")}</Text>
              ) : null}
              {/awaitingpayment/i.test(anyTutor.status || "") ? (
                <Text style={{ color: colors.muted, marginTop: 8 }}>{t("parent.pay_booking")}</Text>
              ) : null}
            </Card>
          ) : null}
          {!hasPath || (focusMode === "school" && !schoolPath) || (focusMode === "self_study" && !anySelf) || (focusMode === "tutor" && !anyTutor) ? (
            <Card>
              <Text style={{ fontWeight: "800", color: colors.ink }}>{t("parent.no_path")}</Text>
              <View style={{ marginTop: 10, gap: 8 }}>
                {!focusMode || focusMode === "self_study" ? (
                  <PathButton icon="spark" label={t("parent.start_self")} tone="saffron" onPress={() => setView("wizard")} />
                ) : null}
                {!focusMode || focusMode === "tutor" ? (
                  <PathButton icon="headphones" label={t("parent.find_tutor")} tone="sky" onPress={() => void openTutors()} />
                ) : null}
                {focusMode === "school" && !schoolPath ? (
                  <Text style={{ color: colors.muted }}>{t("parent.no_path")}</Text>
                ) : null}
              </View>
            </Card>
          ) : !focusMode ? (
            <Card>
              {!anySelf ? <PathButton icon="spark" label={t("parent.start_self")} tone="saffron" onPress={() => setView("choose")} /> : null}
              {!anyTutor ? (
                <View style={{ marginTop: anySelf ? 0 : 8 }}>
                  <PathButton icon="headphones" label={t("parent.find_tutor")} tone="sky" onPress={() => void openTutors()} />
                </View>
              ) : null}
            </Card>
          ) : null}
        </>
      )}
    </View>
  );
}

function ParentLearnWizard({
  child,
  subject,
  onBack,
  onManage,
  onDone,
  onPlacement,
  onStudy,
  preview = false,
}: {
  child: LearnChild;
  subject: Subject;
  onBack: () => void;
  onManage: () => void;
  onDone: () => void;
  onPlacement: () => void;
  onStudy: () => void;
  preview?: boolean;
}) {
  const { colors } = useTheme();
  const { t, isRtl } = useI18n();
  const steps =
    subject === "quran"
      ? [t("parent.wizard_q_level"), t("parent.wizard_q_goal"), t("parent.wizard_q_time"), t("parent.wizard_q_track"), t("parent.wizard_q_plan")]
      : [t("parent.wizard_pin"), t("parent.wizard_consent"), t("parent.wizard_start")];
  const [step, setStep] = useState(0);
  const [level, setLevel] = useState<"beginner" | "some" | "advanced">("beginner");
  const [goalKind, setGoalKind] = useState<"juz_amma" | "surah" | "full">("juz_amma");
  const [days, setDays] = useState(5);
  const [mins, setMins] = useState(15);
  const [minsText, setMinsText] = useState("15");
  const [track, setTrack] = useState<"self_study" | "async_muhaffiz" | "live_muhaffiz">("self_study");
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const save = async () => {
    setErr("");
    if (!child.hasPin || !child.userId || !child.familyChildId) {
      setErr(t("parent.wizard_need_pin"));
      return;
    }
    const typed = Number(minsText);
    if (subject === "quran" && (!Number.isFinite(typed) || typed < 5 || typed > 120)) {
      setErr(t("parent.wizard_minutes"));
      setStep(2);
      return;
    }
    const sessionMinutes = Math.max(5, Math.min(120, Math.round(typed || mins)));
    setSaving(true);
    try {
      if (preview) {
        setDone(true);
        return;
      }
      await selfStudyApi.createChildLearner({
        child_user_id: child.userId,
        display_name: child.name,
        parental_consent: true,
      });
      if (subject === "quran") {
        await quranApi.parentPutChildProgramme(child.familyChildId, {
          level,
          goal_kind: goalKind,
          goal_chapter: goalKind === "surah" ? 1 : null,
          goal_juz: goalKind === "juz_amma" ? 30 : null,
          days: [0, 1, 2, 3, 4, 5, 6].slice(0, days),
          session_minutes: sessionMinutes,
          goal: "memorize",
          track,
          start_surah: goalKind === "juz_amma" ? 78 : 1,
          juz: goalKind === "juz_amma" ? 30 : null,
          days_per_week: days,
          minutes_per_day: sessionMinutes,
        });
      }
      setDone(true);
    } catch (e) {
      setErr(userMessageFromError(e, t("parent.wizard_save_fail")));
    } finally {
      setSaving(false);
    }
  };

  const last = step === steps.length - 1;
  const canNext =
    subject === "arabic"
      ? step === 0
        ? Boolean(child.hasPin)
        : step === 1
          ? consent
          : true
      : Boolean(child.hasPin);

  if (done) {
    return (
      <View style={{ gap: 10 }}>
        <Eyebrow>{t("parent.wizard_ready")}</Eyebrow>
        <Title>{t("parent.wizard_ready")}</Title>
        <Card>
          <Text style={{ color: colors.muted }}>{t("parent.wizard_open_pin")}</Text>
          <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 20, marginTop: 6 }}>{child.name}</Text>
        </Card>
        <Button label={t("parent.give_phone")} onPress={onStudy} />
        {subject === "arabic" ? (
          <Text style={{ color: colors.muted }}>{t("parent.buy_hours_tab")}</Text>
        ) : null}
        <Button label={t("parent.back_learn")} variant="secondary" onPress={onDone} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
      <Pressable onPress={onBack}>
        <Text style={{ color: colors.brand, fontWeight: "800" }}>{t("parent.back_learn")}</Text>
      </Pressable>
      <Eyebrow>{t("parent.wizard_step").replace("{n}", String(step + 1)).replace("{total}", String(steps.length)).replace("{name}", child.name)}</Eyebrow>
      <Title>{steps[step]}</Title>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {steps.map((name, i) => (
          <View key={name} style={{ flex: 1, height: 7, borderRadius: 99, backgroundColor: i <= step ? colors.brand : colors.line }} />
        ))}
      </View>

      {subject === "quran" && !child.hasPin ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{child.name}</Text>
          <Text style={{ color: colors.muted, marginTop: 6 }}>{t("parent.wizard_need_pin")}</Text>
          <View style={{ marginTop: 10 }}>
            <Button label={t("parent.open_students")} onPress={onManage} />
          </View>
        </Card>
      ) : null}
      {subject === "quran" && child.hasPin && step === 0 ? (
        <>
          <Choice on={level === "beginner"} title={t("parent.level_fresh")} sub={t("parent.level_fresh_sub")} onPress={() => setLevel("beginner")} />
          <Choice on={level === "some"} title={t("parent.level_some")} sub={t("parent.level_some_sub")} onPress={() => setLevel("some")} />
          <Choice on={level === "advanced"} title={t("parent.level_advanced")} sub={t("parent.level_advanced_sub")} onPress={() => setLevel("advanced")} />
        </>
      ) : null}
      {subject === "quran" && child.hasPin && step === 1 ? (
        <>
          <Choice on={goalKind === "juz_amma"} title={t("parent.goal_juz")} sub={t("parent.goal_juz_sub")} onPress={() => setGoalKind("juz_amma")} />
          <Choice on={goalKind === "surah"} title={t("parent.goal_surah")} sub={t("parent.goal_surah_sub")} onPress={() => setGoalKind("surah")} />
          <Choice on={goalKind === "full"} title={t("parent.goal_full")} sub={t("parent.goal_full_sub")} onPress={() => setGoalKind("full")} />
        </>
      ) : null}
      {subject === "quran" && child.hasPin && step === 2 ? (
        <>
          <Text style={{ fontWeight: "800", color: colors.ink, textAlign: isRtl ? "right" : "left" }}>{t("parent.days_week")}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {[3, 5, 7].map((n) => (
              <Choice key={n} on={days === n} title={String(n)} onPress={() => setDays(n)} />
            ))}
          </View>
          <Text style={{ fontWeight: "800", color: colors.ink, textAlign: isRtl ? "right" : "left" }}>{t("parent.mins_day")}</Text>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {[10, 15, 20, 30].map((n) => (
              <Choice
                key={n}
                on={mins === n}
                title={String(n)}
                onPress={() => {
                  setMins(n);
                  setMinsText(String(n));
                }}
              />
            ))}
          </View>
          <Text style={{ fontWeight: "800", color: colors.ink, textAlign: isRtl ? "right" : "left" }}>{t("parent.mins_custom")}</Text>
          <TextInput
            value={minsText}
            onChangeText={(value) => {
              const digits = value.replace(/[^\d]/g, "").slice(0, 3);
              setMinsText(digits);
              const next = Number(digits);
              if (digits && Number.isFinite(next)) setMins(next);
            }}
            keyboardType="number-pad"
            placeholder="15"
            placeholderTextColor={colors.muted}
            style={{
              borderRadius: 14,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.panel,
              paddingHorizontal: 14,
              paddingVertical: 12,
              fontSize: 16,
              fontWeight: "700",
              color: colors.ink,
            }}
          />
        </>
      ) : null}
      {subject === "quran" && child.hasPin && step === 3 ? (
        <>
          <Choice on={track === "self_study"} title={t("parent.track_self")} sub={t("parent.track_self_sub")} onPress={() => setTrack("self_study")} />
          <Choice on={track === "async_muhaffiz"} title={t("parent.track_async")} sub={t("parent.track_async_sub")} onPress={() => setTrack("async_muhaffiz")} />
          <Choice on={track === "live_muhaffiz"} title={t("parent.track_live")} sub={t("parent.track_live_sub")} onPress={() => setTrack("live_muhaffiz")} />
        </>
      ) : null}
      {subject === "quran" && child.hasPin && step === 4 ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{child.name}</Text>
          <Text style={{ color: colors.muted, marginTop: 6 }}>{t("parent.plan_level").replace("{value}", level === "beginner" ? t("parent.level_beginner") : level === "some" ? t("parent.level_some_name") : t("parent.level_advanced_name"))}</Text>
          <Text style={{ color: colors.muted }}>{t("parent.plan_goal").replace("{value}", goalKind === "juz_amma" ? t("parent.goal_juz_name") : goalKind === "surah" ? t("parent.goal_surah_name") : t("parent.goal_full_name"))}</Text>
          <Text style={{ color: colors.muted }}>{t("parent.plan_time").replace("{days}", String(days)).replace("{mins}", String(Math.max(5, Math.min(120, Math.round(Number(minsText) || mins)))))}</Text>
          <Text style={{ color: colors.muted }}>{t("parent.plan_track").replace("{value}", track === "self_study" ? t("parent.track_self_name") : track === "async_muhaffiz" ? t("parent.track_async_name") : t("parent.track_live_name"))}</Text>
        </Card>
      ) : null}

      {subject === "arabic" && step === 0 ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{child.name}</Text>
          <Text style={{ color: colors.muted, marginTop: 6 }}>
            {child.hasPin ? t("parent.wizard_pin_ready") : t("parent.wizard_need_pin")}
          </Text>
          {!child.hasPin ? (
            <View style={{ marginTop: 10 }}>
              <Button label={t("parent.open_students")} onPress={onManage} />
            </View>
          ) : null}
        </Card>
      ) : null}
      {subject === "arabic" && step === 1 ? (
        <Card>
          <View style={{ flexDirection: isRtl ? "row-reverse" : "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <Text style={{ flex: 1, fontWeight: "800", color: colors.ink, textAlign: isRtl ? "right" : "left" }}>{t("parent.wizard_agree")}</Text>
            <Switch value={consent} onValueChange={setConsent} trackColor={{ true: colors.brand, false: colors.line }} />
          </View>
        </Card>
      ) : null}
      {subject === "arabic" && step === 2 ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{t("parent.wizard_placement")}</Text>
          <Text style={{ color: colors.muted, marginTop: 6 }}>
            {t("parent.wizard_placement_sub").replace("{name}", child.name)}
          </Text>
          <View style={{ marginTop: 10 }}>
            <Button label={t("parent.open_placement")} variant="secondary" onPress={onPlacement} />
          </View>
        </Card>
      ) : null}

      {err ? <Text style={{ color: colors.rose }}>{err}</Text> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button label={step === 0 ? t("common.back") : t("common.previous")} variant="secondary" onPress={() => (step === 0 ? onBack() : setStep(step - 1))} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={last ? (saving ? t("common.loading") : t("common.save")) : t("common.next")}
            disabled={!canNext || saving}
            loading={saving}
            onPress={() => {
              if (last) {
                void save();
                return;
              }
              if (subject === "quran" && step === 2) {
                const typed = Number(minsText);
                if (!Number.isFinite(typed) || typed < 5 || typed > 120) {
                  setErr(t("parent.wizard_minutes"));
                  return;
                }
                setMins(Math.round(typed));
                setErr("");
              }
              setStep(step + 1);
            }}
          />
        </View>
      </View>
    </ScrollView>
  );
}

function PathButton({
  icon,
  label,
  tone,
  onPress,
}: {
  icon: IconName;
  label: string;
  tone: "saffron" | "sky";
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const ink = tone === "saffron" ? colors.saffronInk : colors.sky;
  const line = tone === "saffron" ? colors.saffron : colors.sky;
  const wash = tone === "saffron" ? colors.saffronSoft : colors.skySoft;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        minHeight: 52,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: line,
        backgroundColor: wash,
        paddingHorizontal: 14,
        flexDirection: isRtl ? "row-reverse" : "row",
        alignItems: "center",
        gap: 10,
      }}
    >
      <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: colors.panel, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={18} color={ink} strokeWidth={1.9} />
      </View>
      <Text style={{ flex: 1, fontWeight: "800", color: ink, textAlign: isRtl ? "right" : "left" }}>{label}</Text>
    </Pressable>
  );
}

function Choice({
  on,
  title,
  sub,
  onPress,
}: {
  on: boolean;
  title: string;
  sub?: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{
        flex: 1,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: on ? colors.brand : colors.line,
        backgroundColor: on ? colors.brandSoft : colors.panel,
        padding: 14,
      }}
    >
      <Text style={{ fontWeight: "800", color: colors.ink }}>{title}</Text>
      {sub ? <Text style={{ color: colors.muted, marginTop: 4 }}>{sub}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  kid: { minWidth: 120, borderRadius: 16, borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: 10 },
  layer: { flexDirection: "row", gap: 8, borderWidth: 1, borderRadius: 18, padding: 6 },
  layerBtn: { flex: 1, borderRadius: 14, paddingVertical: 12, alignItems: "center" },
});

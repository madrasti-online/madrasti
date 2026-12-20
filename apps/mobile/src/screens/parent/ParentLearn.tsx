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
import { Button, Card, Eyebrow, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";

const QURAN = "/quran" as Href;

type Subject = "arabic" | "quran";
type ViewName = "hub" | "choose" | "wizard" | "tutors" | "tutor";

export type LearnChild = {
  key: string;
  name: string;
  studentId: number | null;
  familyChildId: number | null;
  userId: number | null;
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
    return {
      key: `s-${c.id}`,
      name: c.full_name,
      studentId: c.id,
      familyChildId: c.family_child_id ?? null,
      userId: c.user_id ?? null,
      className: c.class_name || "",
      classNames: c.class_names?.length ? c.class_names : c.class_name ? [c.class_name] : [],
      schoolName: c.school_name || "",
    };
  });
  for (const f of family) {
    if (usedFamily.has(f.id)) continue;
    if (rows.some((r) => r.familyChildId === f.id || r.name === f.full_name)) continue;
    rows.push({
      key: `f-${f.id}`,
      name: f.full_name,
      studentId: null,
      familyChildId: f.id,
      userId: f.user_id,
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
  onOpenPayments,
  onReload,
  preview,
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
  onOpenPayments: () => void;
  onReload: () => void;
  preview?: ParentLearnPreview;
}) {
  const { colors } = useTheme();
  const [family, setFamily] = useState<FamilyChildRow[]>([]);
  const [selfRows, setSelfRows] = useState<SelfRow[]>([]);
  const [quranKids, setQuranKids] = useState<Array<Record<string, unknown>>>([]);
  const [childKey, setChildKey] = useState("");
  const [subject, setSubject] = useState<Subject>(preview?.startSubject || "arabic");
  const [view, setView] = useState<ViewName>(preview?.startView || "hub");
  const [programme, setProgramme] = useState<Record<string, unknown> | null>(null);
  const [progress, setProgress] = useState<Record<string, unknown> | null>(null);
  const [quranHomework, setQuranHomework] = useState<Array<Record<string, unknown>>>([]);
  const [weekReport, setWeekReport] = useState("");
  const [error, setError] = useState("");
  const [tutors, setTutors] = useState<DirectoryTutor[]>(preview?.tutors || []);
  const [tutor, setTutor] = useState<DirectoryTutor | null>(null);
  const [offerings, setOfferings] = useState<TutorOffering[]>([]);
  const [busy, setBusy] = useState(false);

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
  }, [preview]);

  useEffect(() => {
    void load();
  }, [load]);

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
          (child.userId && r.userId === child.userId) ||
          r.name === child.name,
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
          (child.userId && r.userId === child.userId) ||
          r.name === child.name,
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
      setError(userMessageFromError(e, "Could not load tutors"));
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
      setError(userMessageFromError(e, "Could not load this tutor"));
    }
  };

  const book = async (offeringId: number) => {
    if (!child?.familyChildId) {
      setError("Add this child on Manage before booking a tutor");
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
      setView("hub");
      onReload();
    } catch (e) {
      setError(userMessageFromError(e, "Could not send the booking"));
    } finally {
      setBusy(false);
    }
  };

  if (view === "wizard" && child) {
    return (
      <ParentLearnWizard
        child={child}
        subject={subject}
        onBack={() => setView("hub")}
        onManage={onManage}
        onDone={() => {
          setView("hub");
          void load();
        }}
        preview={Boolean(preview)}
      />
    );
  }

  if (view === "tutors") {
    return (
      <View style={{ gap: 10 }}>
        <Pressable onPress={() => setView(selfOn || schoolOn ? "hub" : "choose")}>
          <Text style={{ color: colors.brand, fontWeight: "800" }}>← Learn · {subject === "quran" ? "Quran" : "Arabic"}</Text>
        </Pressable>
        <Eyebrow>{`Tutor · ${child?.name || ""}`}</Eyebrow>
        <Title>Find a tutor</Title>
        {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
        {tutors.map((row) => (
          <Card key={row.id}>
            <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 16 }}>{row.display_name}</Text>
            <Text style={{ color: colors.muted, marginTop: 4 }}>
              {[row.subjects, row.city, row.rate_label || (row.rate_from_gbp != null ? `from £${row.rate_from_gbp}` : "")]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <View style={{ marginTop: 10 }}>
              <Button label="View and book" onPress={() => void openTutor(row)} />
            </View>
          </Card>
        ))}
        {!tutors.length ? <Text style={{ color: colors.muted }}>No tutors listed yet.</Text> : null}
      </View>
    );
  }

  if (view === "tutor" && tutor) {
    return (
      <View style={{ gap: 10 }}>
        <Pressable onPress={() => setView("tutors")}>
          <Text style={{ color: colors.brand, fontWeight: "800" }}>← Tutors</Text>
        </Pressable>
        <Eyebrow>{`Tutor · ${child?.name || ""}`}</Eyebrow>
        <Title>{tutor.display_name}</Title>
        <Text style={{ color: colors.muted }}>{tutor.bio || tutor.subjects || "Tutor"}</Text>
        {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
        {offerings.map((o) => (
          <Card key={o.id}>
            <Text style={{ fontWeight: "800", color: colors.ink }}>{o.title}</Text>
            <Text style={{ color: colors.muted, marginTop: 4 }}>{o.schedule || "Ask for a time"}</Text>
            <View style={{ marginTop: 10 }}>
              <Button label={busy ? "Sending…" : "Book for this child"} onPress={() => void book(o.id)} loading={busy} />
            </View>
          </Card>
        ))}
        {!offerings.length ? <Text style={{ color: colors.muted }}>This tutor has no live class to book yet. Open Messages to write to the school office.</Text> : null}
      </View>
    );
  }

  if (view === "choose" && child) {
    return (
      <View style={{ gap: 10 }}>
        <Pressable onPress={() => setView("hub")}>
          <Text style={{ color: colors.brand, fontWeight: "800" }}>← Learn</Text>
        </Pressable>
        <Eyebrow>{`Learn · ${child.name}`}</Eyebrow>
        <Title>{subject === "quran" ? "Quran" : "Arabic"}</Title>
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{child.name} is not enrolled in {subject === "quran" ? "Quran" : "Arabic"} yet</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>Choose how to start</Text>
        </Card>
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18 }}>Self study</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            {subject === "quran" ? "Learn Quran on your own, with a daily plan" : "Arabic lessons on your own, with a daily plan"}
          </Text>
          <View style={{ marginTop: 10 }}>
            <Button label="Start self study" onPress={() => setView("wizard")} />
          </View>
        </Card>
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18 }}>Tutor</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            {subject === "quran" ? "Choose a Quran teacher and start lessons" : "Choose an Arabic teacher and start lessons"}
          </Text>
          <View style={{ marginTop: 10 }}>
            <Button label="Find a tutor" variant="secondary" onPress={() => void openTutors()} />
          </View>
        </Card>
      </View>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <Eyebrow>Learn</Eyebrow>
      <Title>{subject === "quran" ? "Quran" : "Arabic"}</Title>
      {!children.length ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>Add a child to start Learn</Text>
          <View style={{ marginTop: 10 }}>
            <Button label="Add child" onPress={onManage} />
          </View>
        </Card>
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
                  <Text style={{ color: colors.muted, fontSize: 12 }}>{on ? "Selected" : "Switch"}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={[styles.layer, { borderColor: colors.line, backgroundColor: colors.panel }]}>
            {(["arabic", "quran"] as Subject[]).map((id) => {
              const on = subject === id;
              return (
                <Pressable
                  key={id}
                  onPress={() => {
                    setSubject(id);
                    setView("hub");
                  }}
                  style={[styles.layerBtn, on && { backgroundColor: colors.brand }]}
                >
                  <Text style={{ fontWeight: "800", color: on ? "#fff" : colors.muted }}>{id === "quran" ? "Quran" : "Arabic"}</Text>
                </Pressable>
              );
            })}
          </View>
          {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
          {schoolOn ? (
            <Card>
              <Eyebrow>School class</Eyebrow>
              <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 20, marginTop: 4 }}>
                {subjectClass || childBookings[0]?.offering || (subject === "quran" ? "Quran class" : "Arabic class")}
              </Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                {[child?.schoolName, subjectClass].filter(Boolean).join(" · ")}
              </Text>
              <Text style={{ color: colors.brand, fontWeight: "800", marginTop: 8 }}>
                Progress · homework · next lesson
              </Text>
              {subject === "quran" && quranHomework[0] ? (
                <Text style={{ color: colors.ink, marginTop: 6 }}>{String(quranHomework[0].title || "Quran homework")}</Text>
              ) : null}
              {subject === "quran" && progress ? (
                <Text style={{ color: colors.muted, marginTop: 4 }}>
                  {`${String(progress.school_submitted || 0)} submitted · ${String((progress.by_status as Record<string, number> | undefined)?.mastered || 0)} mastered`}
                </Text>
              ) : null}
              {subject === "arabic" && weekReport ? (
                <Text style={{ color: colors.muted, marginTop: 4 }}>{weekReport}</Text>
              ) : null}
              <View style={{ marginTop: 10 }}>
                <Button
                  label="Open class"
                  onPress={() => {
                    if (subject === "quran") router.push(QURAN);
                    else onOpenCalendar();
                  }}
                />
              </View>
            </Card>
          ) : null}
          {selfOn ? (
            <Card>
              <Eyebrow>Enrolled</Eyebrow>
              <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 20, marginTop: 4 }}>
                {subject === "quran" ? "Quran self study" : "Arabic self study"}
              </Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                {subject === "quran"
                  ? String(programme?.goal_kind || "Daily plan ready")
                  : weekReport || "Daily lesson ready"}
              </Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                The child opens Learn after logging in with their username.
              </Text>
              <View style={{ marginTop: 10 }}>
                <Button
                  label={subject === "quran" ? "Continue Quran" : "Continue Arabic"}
                  onPress={() => {
                    if (subject === "quran") router.push(QURAN);
                    else onManage();
                  }}
                />
              </View>
            </Card>
          ) : null}
          {tutorBooking ? (
            <Card>
              <Eyebrow>Tutor</Eyebrow>
              <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18, marginTop: 4 }}>{tutorBooking.offering}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>{tutorBooking.requested_slot || tutorBooking.status}</Text>
              {/pending/i.test(tutorBooking.status || "") ? (
                <View style={{ marginTop: 10 }}>
                  <Button label="Open Payments" variant="secondary" onPress={onOpenPayments} />
                </View>
              ) : null}
            </Card>
          ) : null}
          {!schoolOn && !selfOn && !tutorBooking ? (
            <Button label={`Start ${subject === "quran" ? "Quran" : "Arabic"}`} onPress={() => setView("choose")} />
          ) : (
            <Card>
              <Text style={{ color: colors.muted }}>Also available</Text>
              <Text style={{ fontWeight: "800", color: colors.ink, marginTop: 4 }}>Add self study or a tutor</Text>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                {!selfOn ? <View style={{ flex: 1 }}><Button label="Self study" variant="secondary" onPress={() => setView("wizard")} /></View> : null}
                <View style={{ flex: 1 }}><Button label="Tutor" variant="secondary" onPress={() => void openTutors()} /></View>
              </View>
            </Card>
          )}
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
  preview = false,
}: {
  child: LearnChild;
  subject: Subject;
  onBack: () => void;
  onManage: () => void;
  onDone: () => void;
  preview?: boolean;
}) {
  const { colors } = useTheme();
  const steps =
    subject === "quran"
      ? ["Your level", "Your goal", "Your time", "Track", "Your plan"]
      : ["Child login", "Parent consent", "Start Arabic"];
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

  const save = async () => {
    setErr("");
    if (!child.userId || !child.familyChildId) {
      setErr("Create a child login on Manage, then start self study");
      return;
    }
    const typed = Number(minsText);
    if (subject === "quran" && (!Number.isFinite(typed) || typed < 5 || typed > 120)) {
      setErr("Enter 5 to 120 minutes");
      setStep(2);
      return;
    }
    const sessionMinutes = Math.max(5, Math.min(120, Math.round(typed || mins)));
    setSaving(true);
    try {
      if (preview) {
        onDone();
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
      onDone();
    } catch (e) {
      setErr(userMessageFromError(e, "Could not save the plan"));
    } finally {
      setSaving(false);
    }
  };

  const last = step === steps.length - 1;
  const canNext =
    subject === "arabic"
      ? step === 0
        ? Boolean(child.userId)
        : step === 1
          ? consent
          : true
      : Boolean(child.userId);

  return (
    <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
      <Pressable onPress={onBack}>
        <Text style={{ color: colors.brand, fontWeight: "800" }}>← Learn</Text>
      </Pressable>
      <Eyebrow>{`Screen ${step + 1} of ${steps.length} · ${child.name} · ${subject === "quran" ? "Quran" : "Arabic"}`}</Eyebrow>
      <Title>{steps[step]}</Title>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {steps.map((name, i) => (
          <View key={name} style={{ flex: 1, height: 7, borderRadius: 99, backgroundColor: i <= step ? colors.brand : colors.line }} />
        ))}
      </View>

      {subject === "quran" && !child.userId ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{child.name}</Text>
          <Text style={{ color: colors.muted, marginTop: 6 }}>Create a child login on Manage before Quran self study.</Text>
          <View style={{ marginTop: 10 }}>
            <Button label="Open Manage" onPress={onManage} />
          </View>
        </Card>
      ) : null}
      {subject === "quran" && child.userId && step === 0 ? (
        <>
          <Choice on={level === "beginner"} title="Starting fresh" sub="Not much memorised yet" onPress={() => setLevel("beginner")} />
          <Choice on={level === "some"} title="Some surahs" sub="I want to continue" onPress={() => setLevel("some")} />
          <Choice on={level === "advanced"} title="Whole parts" sub="I want an advanced plan" onPress={() => setLevel("advanced")} />
        </>
      ) : null}
      {subject === "quran" && child.userId && step === 1 ? (
        <>
          <Choice on={goalKind === "juz_amma"} title="Juz Amma" sub="Start from Juz Amma" onPress={() => setGoalKind("juz_amma")} />
          <Choice on={goalKind === "surah"} title="One surah" sub="New memorisation plan" onPress={() => setGoalKind("surah")} />
          <Choice on={goalKind === "full"} title="The whole Quran" sub="A full plan" onPress={() => setGoalKind("full")} />
        </>
      ) : null}
      {subject === "quran" && child.userId && step === 2 ? (
        <>
          <Text style={{ fontWeight: "800", color: colors.ink }}>Days per week</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {[3, 5, 7].map((n) => (
              <Choice key={n} on={days === n} title={String(n)} onPress={() => setDays(n)} />
            ))}
          </View>
          <Text style={{ fontWeight: "800", color: colors.ink }}>Minutes per day</Text>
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
          <Text style={{ fontWeight: "800", color: colors.ink }}>Or type your own minutes</Text>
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
      {subject === "quran" && child.userId && step === 3 ? (
        <>
          <Choice on={track === "self_study"} title="Self study" sub="Learn on your own" onPress={() => setTrack("self_study")} />
          <Choice on={track === "async_muhaffiz"} title="Async Muhaffiz" sub="A teacher reviews recordings" onPress={() => setTrack("async_muhaffiz")} />
          <Choice on={track === "live_muhaffiz"} title="Live Muhaffiz" sub="Live recitation sessions" onPress={() => setTrack("live_muhaffiz")} />
        </>
      ) : null}
      {subject === "quran" && child.userId && step === 4 ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{child.name}</Text>
          <Text style={{ color: colors.muted, marginTop: 6 }}>Level: {level}</Text>
          <Text style={{ color: colors.muted }}>Goal: {goalKind}</Text>
          <Text style={{ color: colors.muted }}>{days} days · {Math.max(5, Math.min(120, Math.round(Number(minsText) || mins)))} minutes</Text>
          <Text style={{ color: colors.muted }}>Track: {track}</Text>
        </Card>
      ) : null}

      {subject === "arabic" && step === 0 ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{child.name}</Text>
          <Text style={{ color: colors.muted, marginTop: 6 }}>
            {child.userId ? "Child login is ready." : "Create a child login on Manage before Arabic self study."}
          </Text>
          {!child.userId ? (
            <View style={{ marginTop: 10 }}>
              <Button label="Open Manage" onPress={onManage} />
            </View>
          ) : null}
        </Card>
      ) : null}
      {subject === "arabic" && step === 1 ? (
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <Text style={{ flex: 1, fontWeight: "800", color: colors.ink }}>I am the parent and I agree to start Arabic self study</Text>
            <Switch value={consent} onValueChange={setConsent} trackColor={{ true: colors.brand, false: colors.line }} />
          </View>
        </Card>
      ) : null}
      {subject === "arabic" && step === 2 ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>Start Arabic for {child.name}</Text>
          <Text style={{ color: colors.muted, marginTop: 6 }}>The child can open Learn after this plan is saved.</Text>
        </Card>
      ) : null}

      {err ? <Text style={{ color: colors.rose }}>{err}</Text> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button label={step === 0 ? "Back" : "Previous"} variant="secondary" onPress={() => (step === 0 ? onBack() : setStep(step - 1))} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={last ? (saving ? "Saving…" : "Confirm plan") : "Next"}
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
                  setErr("Enter 5 to 120 minutes");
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

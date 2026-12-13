import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { userMessageFromError } from "../../api/client";
import {
  roleDashboard,
  type Agenda,
  type RosterStudent,
  type StudentDetails,
} from "../../api/roleDashboard";
import {
  Button,
  Card,
  Empty,
  ListItem,
  SectionHead,
  Title,
} from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { StudentNoteDrawer } from "../teacher/StudentNoteDrawer";
import { SafeguardingDrawer } from "../teacher/SafeguardingDrawer";

type Form = "note" | "safeguarding";
export function SchoolClassesPanel({
  agenda,
  onCalendar,
  onAttendance,
  refresh,
  agendaError,
}: {
  agenda: Agenda | null;
  onCalendar: () => void;
  onAttendance: (classId: number) => void;
  refresh: number;
  agendaError: string;
}) {
  const { colors } = useTheme();
  const [classId, setClassId] = useState<number | null>(null);
  const [student, setStudent] = useState<RosterStudent | null>(null);
  const [detail, setDetail] = useState<StudentDetails | null>(null);
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState<Form | null>(null);
  const [roster, setRoster] = useState<RosterStudent[] | null>(null);
  const [err, setErr] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const groups = agenda?.classes ?? [];
  useEffect(() => {
    let active = true;
    setRoster(null);
    setStudent(null);
    setErr("");
    setSuccess("");
    if (classId)
      void roleDashboard
        .roster(classId)
        .then((r) => {
          if (active) setRoster(r);
        })
        .catch((e) => {
          if (active) setErr(userMessageFromError(e, "Could not load roster."));
        });
    return () => {
      active = false;
    };
  }, [classId, refresh]);
  useEffect(() => {
    let active = true;
    setDetail(null);
    if (classId && student)
      void roleDashboard
        .studentDetails(classId, student.student_id)
        .then((data) => {
          if (active) setDetail(data);
        })
        .catch((e) => {
          if (active)
            setErr(userMessageFromError(e, "Could not load student details."));
        });
    return () => {
      active = false;
    };
  }, [classId, student, revision]);
  function chooseForm(f: Form) {
    setErr("");
    setSuccess("");
    setForm(f);
  }
  async function save(
    sid: string,
    title: string,
    details: string,
    share = false,
  ) {
    if (!form || !classId || lock.current) return;
    if (!details.trim() || !roster?.some((s) => s.student_id === Number(sid))) {
      setErr("Select a student and enter the details.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setErr("");
    try {
      const out = (await roleDashboard.observation(classId, Number(sid), {
        kind: form,
        title,
        details: details.trim(),
        share,
      })) as { ref_code?: string };
      setSuccess(
        form === "note"
          ? "Student note saved."
          : `Safeguarding concern submitted${out?.ref_code ? ` · ${out.ref_code}` : ""}.`,
      );
      setForm(null);
      setRevision((r) => r + 1);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not submit."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const selectedClass = groups.find((c) => c.id === classId);
  const options = (student ? [student] : (roster ?? [])).map((s) => ({
    label: s.full_name,
    value: String(s.student_id),
  }));
  const back = () => {
    setErr("");
    setSuccess("");
    if (form) setForm(null);
    else if (student) setStudent(null);
    else setClassId(null);
  };
  return (
    <View style={{ gap: 12 }}>
      {classId || form ? (
        <Button
          label="Back"
          variant="secondary"
          disabled={busy}
          onPress={back}
        />
      ) : null}
      <Title>
        {form === "safeguarding"
          ? "Safeguarding"
          : form === "note"
            ? "Quick note"
            : student?.full_name || selectedClass?.name || "My classes"}
      </Title>
      {err || agendaError ? (
        <Text style={{ color: colors.rose }}>{err || agendaError}</Text>
      ) : null}
      {success ? <Text style={{ color: colors.good }}>{success}</Text> : null}
      {!classId ? (
        <>
          <Button label="Calendar" variant="soft" onPress={onCalendar} />
          <Card>
            <SectionHead title={form ? "Choose a class" : "Assigned classes"} />
            {groups.map((c) => (
              <ListItem
                key={c.id}
                title={c.name}
                subtitle={[c.year_label, c.room].filter(Boolean).join(" · ")}
                onPress={() => setClassId(c.id)}
              />
            ))}
            {!groups.length ? (
              <Empty
                text={agenda ? "No assigned classes." : "Loading classes…"}
              />
            ) : null}
          </Card>
        </>
      ) : !roster ? (
        !err ? (
          <Empty text="Loading roster…" />
        ) : null
      ) : form ? (
        !options.length ? (
          <Empty text="There are no enrolled students in this class." />
        ) : (
          <View pointerEvents={busy ? "none" : "auto"}>
            {form === "note" ? (
              <StudentNoteDrawer
                students={options}
                onSave={(v) =>
                  void save(v.studentId, v.type, v.note, v.shareWithGuardian)
                }
                labels={{ share: "Publish to student and guardian" }}
              />
            ) : (
              <SafeguardingDrawer
                students={options}
                onEscalate={(v) => void save(v.studentId, v.concern, v.details)}
              />
            )}
          </View>
        )
      ) : student ? (
        <>
          <Card>
            <ListItem
              title={selectedClass?.name ?? "Class"}
              subtitle={[student.year_label, student.status]
                .filter(Boolean)
                .join(" · ")}
            />
            {student.guardian_name || student.guardian_email ? (
              <ListItem
                title={student.guardian_name || "Guardian"}
                subtitle={student.guardian_email || ""}
              />
            ) : null}
          </Card>
          {detail ? (
            <>
              <Card>
                <SectionHead title="Attendance" />
                {Object.keys(detail.attendance).length ? (
                  Object.entries(detail.attendance).map(([k, v]) => (
                    <ListItem key={k} title={k} subtitle={String(v)} />
                  ))
                ) : (
                  <Empty text="No attendance recorded." />
                )}
              </Card>
              <Card>
                <SectionHead title="Tasks" />
                {detail.submissions.map((s, i) => (
                  <ListItem key={i} title={s.title} subtitle={s.status} />
                ))}
                {!detail.submissions.length ? (
                  <Empty text="No submissions." />
                ) : null}
              </Card>
              <Card>
                <SectionHead title="Student notes" />
                {detail.notes.map((n) => (
                  <ListItem
                    key={n.id}
                    title={n.title}
                    subtitle={[n.published ? "Shared" : "Staff only", n.summary]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                ))}
                {!detail.notes.length ? (
                  <Empty text="No notes recorded." />
                ) : null}
              </Card>
            </>
          ) : !err ? (
            <Empty text="Loading student history…" />
          ) : null}
        </>
      ) : (
        <Card>
          <SectionHead title="Enrolled students" />
          {roster.map((s) => (
            <ListItem
              key={s.student_id}
              title={s.full_name}
              subtitle={s.year_label || s.status}
              onPress={() => {
                setStudent(s);
                setSuccess("");
              }}
            />
          ))}
          {!roster.length ? <Empty text="No enrolled students." /> : null}
          <Button
            label="Take attendance"
            variant="soft"
            onPress={() => onAttendance(classId)}
          />
        </Card>
      )}
      {!form && groups.length > 0 ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            label="Quick note"
            variant="soft"
            onPress={() => chooseForm("note")}
          />
          <Button
            label="Safeguarding"
            variant="secondary"
            onPress={() => chooseForm("safeguarding")}
          />
        </View>
      ) : null}
    </View>
  );
}

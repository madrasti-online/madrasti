import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { opsApi } from "../../api/ops";
import {
  openWebLink,
  roleDashboard,
  type TutorWork,
} from "../../api/roleDashboard";
import { userMessageFromError } from "../../api/client";
import {
  Button,
  Card,
  Empty,
  Field,
  ListItem,
  SectionHead,
} from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { SelectField } from "../teacher/parts";

/** Booking-linked tutor work: family submits; tutor marks or acknowledges. */
export function TutorWorkPanel({
  staff = false,
  refresh,
}: {
  staff?: boolean;
  refresh: number;
}) {
  const { colors } = useTheme();
  const [work, setWork] = useState<TutorWork[] | null>(null);
  const [options, setOptions] = useState<{ label: string; value: string }[]>(
    [],
  );
  const [recipient, setRecipient] = useState("");
  const [kind, setKind] = useState<"homework" | "quran" | "test">("homework");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [reviews, setReviews] = useState<
    Record<number, { grade: string; feedback: string }>
  >({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    setError("");
    void Promise.all([
      roleDashboard.tutorWork(staff),
      staff ? opsApi.tutorStudents() : Promise.resolve([]),
    ])
      .then(([rows, students]) => {
        if (!active) return;
        setWork(rows);
        const recipients = students.flatMap((s) =>
          (s.bookings || [])
            .filter((b) => b.status === "Confirmed")
            .map((b) => ({
              label: `${s.student_name} · ${b.offering}`,
              value: String(b.id),
            })),
        );
        setOptions(recipients);
        setRecipient((current) =>
          recipients.some((o) => o.value === current)
            ? current
            : recipients[0]?.value || "",
        );
      })
      .catch((e) => {
        if (active)
          setError(userMessageFromError(e, "Could not load tutor tasks."));
      });
    return () => {
      active = false;
    };
  }, [staff, refresh]);
  async function send() {
    if (busy || !recipient || title.trim().length < 2) return;
    setBusy(true);
    setError("");
    try {
      const created = await roleDashboard.sendTutorWork({
        booking_id: Number(recipient),
        title: title.trim(),
        instructions: instructions.trim(),
        kind,
      });
      setWork((previous) => [created, ...(previous ?? [])]);
      setTitle("");
      setInstructions("");
      setKind("homework");
    } catch (e) {
      setError(userMessageFromError(e, "Could not send this task."));
    } finally {
      setBusy(false);
    }
  }
  async function submit(id: number) {
    const text = (drafts[id] || "").trim();
    if (!text) {
      setError("Write a short response before submitting.");
      return;
    }
    setBusyId(id);
    setError("");
    try {
      const updated = await roleDashboard.submitTutorWork(id, text);
      setWork((prev) =>
        (prev || []).map((w) => (w.id === id ? { ...w, ...updated } : w)),
      );
      setDrafts((d) => {
        const next = { ...d };
        delete next[id];
        return next;
      });
    } catch (e) {
      setError(userMessageFromError(e, "Could not submit this task."));
    } finally {
      setBusyId(null);
    }
  }
  async function review(id: number, status: "returned" | "acknowledged") {
    const draft = reviews[id] || { grade: "", feedback: "" };
    setBusyId(id);
    setError("");
    try {
      const updated = await roleDashboard.reviewTutorWork(id, {
        status,
        grade: draft.grade.trim() || undefined,
        feedback: draft.feedback.trim() || undefined,
      });
      setWork((prev) =>
        (prev || []).map((w) => (w.id === id ? { ...w, ...updated } : w)),
      );
    } catch (e) {
      setError(userMessageFromError(e, "Could not review this task."));
    } finally {
      setBusyId(null);
    }
  }
  if (!staff && !error && !work?.length) return null;
  return (
    <View style={{ gap: 10, marginVertical: 12 }}>
      {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
      {staff && work && options.length ? (
        <Card>
          <SectionHead title="Assign a tutor task" />
          <SelectField
            label="Student and class"
            value={recipient}
            options={options}
            onChange={setRecipient}
          />
          <SelectField
            label="Type"
            value={kind}
            options={[
              { label: "Homework", value: "homework" },
              { label: "Quran work", value: "quran" },
              { label: "Test lesson", value: "test" },
            ]}
            onChange={(v) => setKind(v as "homework" | "quran" | "test")}
          />
          <Field label="Title" value={title} onChangeText={setTitle} />
          <Field
            label="Instructions"
            value={instructions}
            onChangeText={setInstructions}
            multiline
          />
          <Button
            label="Send task"
            loading={busy}
            disabled={busy || !recipient || title.trim().length < 2}
            onPress={() => void send()}
          />
        </Card>
      ) : null}
      <Card>
        <SectionHead
          title={staff ? "Assigned tutor tasks" : "Tasks from your tutor"}
        />
        {work?.map((w) => {
          const status = w.status || "assigned";
          const reviewDraft = reviews[w.id] || {
            grade: w.grade || "",
            feedback: w.feedback || "",
          };
          return (
            <View key={w.id} style={{ gap: 8, marginBottom: 12 }}>
              <ListItem
                title={w.title}
                subtitle={[
                  w.class_title,
                  staff ? w.student_name : null,
                  w.kind_label,
                  w.due_on,
                  status,
                  w.instructions,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
              {w.link_url ? (
                <Button
                  label="Open resource"
                  variant="soft"
                  onPress={() =>
                    void openWebLink(w.link_url).catch((e) =>
                      setError(
                        userMessageFromError(e, "Could not open resource."),
                      ),
                    )
                  }
                />
              ) : null}
              {w.submission_text ? (
                <Text style={{ color: colors.inkSoft, fontSize: 13 }}>
                  Submission: {w.submission_text}
                </Text>
              ) : null}
              {(w.grade || w.feedback) &&
              (status === "returned" || status === "acknowledged") ? (
                <Text style={{ color: colors.ink, fontSize: 13 }}>
                  {[w.grade ? `Mark: ${w.grade}` : null, w.feedback]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              ) : null}
              {!staff && (status === "assigned" || status === "submitted") ? (
                <View style={{ gap: 8 }}>
                  <Field
                    label="Your response"
                    value={
                      drafts[w.id] ??
                      (status === "submitted" ? w.submission_text || "" : "")
                    }
                    onChangeText={(v) =>
                      setDrafts((d) => ({ ...d, [w.id]: v }))
                    }
                    multiline
                  />
                  <Button
                    label={
                      status === "submitted"
                        ? "Update submission"
                        : "Submit to tutor"
                    }
                    loading={busyId === w.id}
                    disabled={busyId === w.id}
                    onPress={() => void submit(w.id)}
                  />
                </View>
              ) : null}
              {staff && status === "submitted" ? (
                <View style={{ gap: 8 }}>
                  <Field
                    label="Mark (optional)"
                    value={reviewDraft.grade}
                    onChangeText={(v) =>
                      setReviews((r) => ({
                        ...r,
                        [w.id]: { ...reviewDraft, grade: v },
                      }))
                    }
                  />
                  <Field
                    label="Feedback (optional)"
                    value={reviewDraft.feedback}
                    onChangeText={(v) =>
                      setReviews((r) => ({
                        ...r,
                        [w.id]: { ...reviewDraft, feedback: v },
                      }))
                    }
                    multiline
                  />
                  <Button
                    label="Return with mark"
                    loading={busyId === w.id}
                    disabled={busyId === w.id}
                    onPress={() => void review(w.id, "returned")}
                  />
                  <Button
                    label="Acknowledge"
                    variant="soft"
                    loading={busyId === w.id}
                    disabled={busyId === w.id}
                    onPress={() => void review(w.id, "acknowledged")}
                  />
                </View>
              ) : null}
            </View>
          );
        })}
        {!work?.length && !error ? (
          <Empty text={work ? "No assigned tasks." : "Loading tasks…"} />
        ) : null}
      </Card>
    </View>
  );
}

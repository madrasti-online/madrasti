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

/** Separate booking-linked work from school homework. Only school assignments accept submissions. */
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
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
        kind: "homework",
      });
      setWork((previous) => [created, ...(previous ?? [])]);
      setTitle("");
      setInstructions("");
    } catch (e) {
      setError(userMessageFromError(e, "Could not send this task."));
    } finally {
      setBusy(false);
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
        {work?.map((w) => (
          <View key={w.id}>
            <ListItem
              title={w.title}
              subtitle={[
                w.class_title,
                staff ? w.student_name : null,
                w.kind_label,
                w.due_on,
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
          </View>
        ))}
        {!work?.length && !error ? (
          <Empty text={work ? "No assigned tasks." : "Loading tasks…"} />
        ) : null}
      </Card>
    </View>
  );
}

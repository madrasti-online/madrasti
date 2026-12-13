import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { api } from "../api/client";
import { Button, Card, Empty, Eyebrow, ListItem, Title } from "./ui";
import { useTheme } from "../theme/ThemeContext";
import { userMessageFromError } from "../api/client";

type Activity = {
  id: number;
  title: string;
  organisation_id: number;
  status?: string;
  my_registrations?: { id: number; student_profile_id: number; status: string }[];
};

type ActivitiesPayload = {
  activities: Activity[];
  children: { id: number; name: string; organisation_id: number }[];
};

type ReportPayload = {
  children: { id: number; name: string }[];
  report: {
    student: { id: number; full_name?: string; name?: string };
    semester?: { name: string; year_label?: string };
    assessments?: { title: string; score_label?: string | null; percent?: number | null }[];
  } | null;
};

type Mode = "menu" | "activities" | "reportCards";

/** Parent phone: school clubs + published report cards (same APIs as hub). */
export function ParentSchoolExtras({
  refreshKey = 0,
  onBack,
}: {
  refreshKey?: number;
  onBack?: () => void;
}) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<Mode>("menu");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [activities, setActivities] = useState<ActivitiesPayload | null>(null);
  const [reports, setReports] = useState<ReportPayload | null>(null);
  const [childId, setChildId] = useState<number | null>(null);
  const [registerFor, setRegisterFor] = useState<Activity | null>(null);

  const loadActivities = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const data = await api<ActivitiesPayload>("/modules/family_tools/parent/activities");
      setActivities(data);
    } catch (e) {
      setError(userMessageFromError(e, "Could not load activities") || "Could not load activities");
      setActivities(null);
    } finally {
      setBusy(false);
    }
  }, []);

  const loadReports = useCallback(async (sid?: number | null) => {
    setBusy(true);
    setError("");
    try {
      const q = sid ? `?student_id=${sid}` : "";
      const data = await api<ReportPayload>(`/modules/school_tools/parent/report-cards${q}`);
      setReports(data);
      if (!sid && data.children[0]) setChildId(data.children[0].id);
    } catch (e) {
      setError(userMessageFromError(e, "Could not load report cards") || "Could not load report cards");
      setReports(null);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (mode === "activities") void loadActivities();
    if (mode === "reportCards") void loadReports(childId);
  }, [mode, refreshKey, childId, loadActivities, loadReports]);

  const register = async (activity: Activity, studentId: number) => {
    setBusy(true);
    try {
      await api(`/modules/family_tools/parent/activities/${activity.id}/register`, {
        method: "POST",
        body: JSON.stringify({ student_profile_id: studentId }),
      });
      setRegisterFor(null);
      await loadActivities();
    } catch (e) {
      setError(userMessageFromError(e, "Could not register") || "Could not register");
    } finally {
      setBusy(false);
    }
  };

  if (mode === "menu") {
    return (
      <View style={{ gap: 12 }}>
        {onBack ? <Button label="Back" variant="secondary" onPress={onBack} /> : null}
        <Eyebrow>School</Eyebrow>
        <Title>Clubs & grades</Title>
        <Card>
          <ListItem title="Activities" subtitle="Register for school clubs" onPress={() => setMode("activities")} />
          <ListItem title="Report cards" subtitle="Published school grades" onPress={() => setMode("reportCards")} last />
        </Card>
      </View>
    );
  }

  if (mode === "activities") {
    const kids = activities?.children || [];
    return (
      <View style={{ gap: 12 }}>
        <Button label="Back" variant="secondary" onPress={() => setMode("menu")} />
        <Eyebrow>Activities</Eyebrow>
        <Title>School clubs</Title>
        {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
        {busy && !activities ? <Text style={{ color: colors.muted }}>Loading…</Text> : null}
        {(activities?.activities || []).map((a) => {
          const free = kids.filter(
            (c) => c.organisation_id === a.organisation_id && !(a.my_registrations || []).some((r) => r.student_profile_id === c.id),
          );
          return (
            <Card key={a.id} style={{ marginTop: 8 }}>
              <Text style={{ color: colors.ink, fontWeight: "700" }}>{a.title}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>{a.status || "Open"}</Text>
              {(a.my_registrations || []).map((r) => (
                <Text key={r.id} style={{ color: colors.muted, marginTop: 4, fontSize: 13 }}>
                  Registered · {r.status}
                </Text>
              ))}
              {free.length ? (
                <View style={{ marginTop: 10 }}>
                  {registerFor?.id === a.id ? (
                    <View style={{ gap: 8 }}>
                      {free.map((c) => (
                        <Button
                          key={c.id}
                          label={`Register ${c.name}`}
                          size="md"
                          disabled={busy}
                          onPress={() => void register(a, c.id)}
                        />
                      ))}
                      <Button label="Cancel" variant="secondary" size="md" onPress={() => setRegisterFor(null)} />
                    </View>
                  ) : (
                    <Button label="Register child" size="md" onPress={() => setRegisterFor(a)} />
                  )}
                </View>
              ) : null}
            </Card>
          );
        })}
        {!busy && !(activities?.activities || []).length ? <Empty text="No activities yet" /> : null}
      </View>
    );
  }

  const report = reports?.report;
  return (
    <View style={{ gap: 12 }}>
      <Button label="Back" variant="secondary" onPress={() => setMode("menu")} />
      <Eyebrow>Report cards</Eyebrow>
      <Title>Grades</Title>
      {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
      {(reports?.children || []).length > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {reports!.children.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => setChildId(c.id)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: childId === c.id ? colors.brandSoft : colors.panel,
                borderWidth: 1,
                borderColor: colors.line,
              }}
            >
              <Text style={{ color: colors.ink, fontWeight: "600" }}>{c.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {busy && !report ? <Text style={{ color: colors.muted }}>Loading…</Text> : null}
      {report ? (
        <Card>
          <Text style={{ color: colors.ink, fontWeight: "700" }}>
            {report.student.full_name || report.student.name}
          </Text>
          {report.semester ? (
            <Text style={{ color: colors.muted, marginTop: 4 }}>
              {report.semester.name}
              {report.semester.year_label ? ` · ${report.semester.year_label}` : ""}
            </Text>
          ) : null}
          {(report.assessments || []).map((a, i) => (
            <View key={`${a.title}-${i}`} style={{ marginTop: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line, paddingTop: i ? 10 : 0 }}>
              <Text style={{ color: colors.ink, fontWeight: "600" }}>{a.title}</Text>
              <Text style={{ color: colors.muted, marginTop: 2 }}>
                {a.score_label || (a.percent != null ? `${a.percent}%` : "—")}
              </Text>
            </View>
          ))}
          {!(report.assessments || []).length ? <Empty text="No published marks yet" /> : null}
        </Card>
      ) : !busy ? (
        <Empty text="No report card yet" />
      ) : null}
    </View>
  );
}

import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { api } from "../api/client";
import { Button, Card } from "./ui";
import { useTheme } from "../theme/ThemeContext";
import { InputField, Muted, SelectField } from "../screens/teacher/parts";

type Cat = { code: string; en: string; ar: string };

export function ReportConcernPanel({ simplified = false }: { simplified?: boolean }) {
  const { colors } = useTheme();
  const [cats, setCats] = useState<Cat[]>([]);
  const [emergency, setEmergency] = useState<{ number: string; label: string } | null>(null);
  const [category, setCategory] = useState("child_safety");
  const [summary, setSummary] = useState("");
  const [danger, setDanger] = useState("no");
  const [direct, setDirect] = useState("no");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ref, setRef] = useState("");

  useEffect(() => {
    void api<{ categories: Cat[]; emergency: { number: string; label: string } }>("/modules/ops/safeguarding/meta")
      .then((m) => {
        setCats(m.categories || []);
        setEmergency(m.emergency);
      })
      .catch(() => undefined);
  }, []);

  async function submit() {
    if (!summary.trim()) {
      setErr("Please describe what happened.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const r = await api<{ ref_code: string; emergency_notice?: string }>("/modules/ops/safeguarding/report", {
        method: "POST",
        body: JSON.stringify({
          category,
          summary: summary.trim(),
          immediate_danger: danger === "yes",
          report_to_madrasti: direct === "yes",
        }),
      });
      setRef(r.ref_code);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not submit.");
    } finally {
      setBusy(false);
    }
  }

  if (ref) {
    return (
      <Card>
        <Text style={{ fontSize: 16, fontWeight: "700", color: colors.ink }}>Report received</Text>
        <Muted style={{ marginTop: 8 }}>Reference {ref}. Authorised staff will review it.</Muted>
        {danger === "yes" && emergency ? (
          <Muted style={{ marginTop: 8 }}>
            If someone is in danger now, call {emergency.number}. This form is not emergency services.
          </Muted>
        ) : null}
      </Card>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Text style={{ fontSize: 16, fontWeight: "700", color: colors.ink }}>
          {simplified ? "Tell us if you feel unsafe" : "Report a safety concern"}
        </Text>
        <Muted style={{ marginTop: 6 }}>
          {simplified
            ? "You can send this even if you do not know every detail."
            : "For child safety only. Payments and app problems go to support."}
        </Muted>
      </Card>
      {danger === "yes" ? (
        <Card>
          <Text style={{ color: colors.rose, fontWeight: "700" }}>Immediate danger</Text>
          <Muted style={{ marginTop: 6 }}>
            Call emergency services now. UK: 999. {emergency ? `${emergency.label}: ${emergency.number}` : ""} This report does not replace that call.
          </Muted>
        </Card>
      ) : null}
      <SelectField
        label="Kind of concern"
        value={category}
        options={(cats.length ? cats : [{ code: "child_safety", en: "Child safety concern" }]).map((c) => ({
          value: c.code,
          label: c.en,
        }))}
        onChange={setCategory}
      />
      <InputField
        label={simplified ? "What happened?" : "Description"}
        value={summary}
        onChangeText={setSummary}
        placeholder="Facts only"
        multiline
      />
      <SelectField
        label="Is someone in immediate danger?"
        value={danger}
        options={[
          { value: "no", label: "No" },
          { value: "yes", label: "Yes — call emergency services" },
        ]}
        onChange={setDanger}
      />
      <SelectField
        label="Send directly to Madrasti?"
        value={direct}
        options={[
          { value: "no", label: "School first (if I have one)" },
          { value: "yes", label: "Yes, Madrasti only" },
        ]}
        onChange={setDirect}
      />
      {err ? <Text style={{ color: colors.rose }}>{err}</Text> : null}
      <Button label={busy ? "Sending…" : "Submit report"} onPress={() => void submit()} disabled={busy} />
    </View>
  );
}

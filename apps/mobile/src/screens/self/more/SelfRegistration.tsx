/**
 * Self Study · Registration — exact port of the zip's `selfRegistration()` + `selfSaveResult()`.
 * The zip's consent checkbox is a toggle here (project rule: toggles, not checkboxes).
 */
import React, { useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";

import { Field } from "../../../components/ui";
import { useTheme } from "../../../theme/ThemeContext";
import { SBtn, SCard, SHead, SMuted } from "./parts";

export type SelfRegistrationProps = {
  /** sGo('placement') */
  onBack: () => void;
  /** Valid form: state.resultSaved = true; sGo('subscription'); showToast('Result saved for this preview only') */
  onSave: (data: { name: string; email: string }) => void;
  /** Invalid form: showToast(message) */
  onInvalid: (message: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Registration",
  title: "Save your learning result",
  back: "Back",
  name: "Learner name",
  namePh: "First name",
  email: "Parent or guardian email",
  emailPh: "parent@example.com",
  consent: "I am a parent or guardian",
  continue: "Continue",
  invalid: "Add a name, valid parent email and consent",
  note: "Registration preview — no real account is created.",
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SelfRegistration(p: SelfRegistrationProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const save = () => {
    const n = name.trim();
    const e = email.trim();
    if (!n || !e || !EMAIL.test(e) || !consent) {
      p.onInvalid(L.invalid);
      return;
    }
    p.onSave({ name: n, email: e });
  };
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} />
      <SCard>
        <Field label={L.name} value={name} onChangeText={setName} maxLength={80} autoComplete="given-name" placeholder={L.namePh} />
        <Field
          label={L.email}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          placeholder={L.emailPh}
        />
        {/* .lesson-choice — row, gap 12, padding 14/0, bottom line */}
        <Pressable
          onPress={() => setConsent((c) => !c)}
          accessibilityRole="switch"
          accessibilityState={{ checked: consent }}
          style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line }}
        >
          <Switch
            value={consent}
            onValueChange={setConsent}
            trackColor={{ false: colors.line, true: colors.brand }}
            thumbColor={colors.panel}
            accessibilityLabel={L.consent}
          />
          <Text style={{ flex: 1, fontSize: 16, color: colors.ink }}>{L.consent}</Text>
        </Pressable>
        <SBtn label={L.continue} variant="primary" full onPress={save} />
        <SMuted>{L.note}</SMuted>
      </SCard>
    </View>
  );
}

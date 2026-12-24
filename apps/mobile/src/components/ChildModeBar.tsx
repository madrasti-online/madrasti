import React, { useState } from "react";
import { Text, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useI18n } from "../i18n";
import { colors } from "../theme/colors";
import { Button, Field } from "./ui";

export function ChildModeBar() {
  const { childMode, exitChildMode } = useAuth();
  const { t, isRtl } = useI18n();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  if (!childMode) return null;
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
      <Text style={{ fontWeight: "800", color: colors.ink, textAlign: isRtl ? "right" : "left" }}>{t("parent.child_mode")}</Text>
      <Field label={t("parent.pin")} value={pin} onChangeText={setPin} secureTextEntry keyboardType="number-pad" />
      {error ? <Text style={{ color: colors.rose, textAlign: isRtl ? "right" : "left" }}>{error}</Text> : null}
      <Button
        label={t("parent.exit_child_mode")}
        variant="secondary"
        onPress={() => {
          setError("");
          void exitChildMode(pin)
            .then(() => setPin(""))
            .catch((e) => setError(userMessageFromError(e, "Incorrect PIN")));
        }}
      />
    </View>
  );
}

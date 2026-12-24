import React, { useMemo, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";

import { getApiBaseUrl } from "../../api/config";
import { useTheme } from "../../theme/ThemeContext";
import { Button, Eyebrow, Title } from "../ui";

function assessmentUrl(): string {
  const api = getApiBaseUrl();
  if (api.includes("127.0.0.1") || api.includes("localhost")) return "http://127.0.0.1:5173/self-study/assessment";
  return "https://madrasti.online/self-study/assessment";
}

/** Placement assessment inside the app. Phone uses WebView. Browser preview uses an iframe. */
export function PlacementWebPanel({ onBack }: { onBack?: () => void }) {
  const { colors } = useTheme();
  const uri = useMemo(() => assessmentUrl(), []);
  const [err, setErr] = useState("");

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Eyebrow>Self Study</Eyebrow>
          <Title>Placement</Title>
        </View>
        {onBack ? <Button label="Back" variant="secondary" onPress={onBack} /> : null}
      </View>
      <Text style={[styles.hint, { color: colors.muted }]}>
        Free placement runs inside the app. Results stay provisional until educator calibration is approved.
      </Text>
      {err ? <Text style={{ color: colors.rose, marginTop: 8 }}>{err}</Text> : null}
      <View style={[styles.webBox, { borderColor: colors.line }]}>
        {Platform.OS === "web" ? (
          <iframe
            title="Placement"
            src={uri}
            style={{ border: 0, width: "100%", height: "100%", minHeight: 460, background: "#fff" }}
            onError={() => setErr("Could not load placement. Check your connection.")}
          />
        ) : (
          <WebView
            source={{ uri }}
            style={styles.web}
            startInLoadingState
            onError={() => setErr("Could not load placement. Check your connection.")}
            allowsBackForwardNavigationGestures
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minHeight: 520 },
  head: { flexDirection: "row", alignItems: "flex-end", gap: 10, marginBottom: 6 },
  hint: { fontSize: 12, lineHeight: 18, marginBottom: 8 },
  webBox: {
    flex: 1,
    minHeight: 460,
    borderWidth: 1.5,
    borderRadius: 16,
    overflow: "hidden",
  },
  web: { flex: 1, backgroundColor: "#fff" },
});

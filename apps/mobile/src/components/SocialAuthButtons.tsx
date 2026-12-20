import React, { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { getApiBaseUrl } from "../api/config";
import { useI18n } from "../i18n";
import { colors } from "../theme/colors";

type Provider = { id: string; label: string; configured: boolean };

/** Ready for Google / Facebook / Apple — opens OAuth when configured on the server. */
export function SocialAuthButtons({ mode }: { mode: "login" | "register" }) {
  const { t } = useI18n();
  const [providers, setProviders] = useState<Provider[]>([
    { id: "google", label: "Google", configured: false },
    { id: "facebook", label: "Facebook", configured: false },
    { id: "apple", label: "Apple", configured: false },
  ]);
  const [hint, setHint] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/auth/oauth/providers`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          providers?: { id: string; label: string; configured?: boolean; enabled?: boolean }[];
        };
        const raw = data.providers;
        if (Array.isArray(raw) && raw.length) {
          setProviders(
            raw.map((p) => ({
              id: String(p.id || ""),
              label: String(p.label || p.id),
              configured: Boolean(p.configured ?? p.enabled),
            })),
          );
        }
      } catch {
        /* keep stubs */
      }
    })();
  }, []);

  const onPress = async (p: Provider) => {
    if (!p.configured) {
      setHint(`${p.label} login will be available once configured in admin.`);
      return;
    }
    const url = `${getApiBaseUrl()}/auth/oauth/${p.id}/start`;
    await Linking.openURL(url);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.or}>{t("auth.or_continue")}</Text>
      <View style={styles.row}>
        {providers.map((p) => (
          <Pressable key={p.id} onPress={() => void onPress(p)} style={[styles.btn, !p.configured && styles.btnMuted]}>
            <Text style={styles.btnText}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <Text style={styles.note}>
        {mode === "register" ? "Social sign-up is ready — enable providers in platform settings later." : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 18, marginBottom: 8 },
  or: { textAlign: "center", color: colors.muted, fontSize: 12, marginBottom: 10 },
  row: { flexDirection: "row", gap: 8, justifyContent: "center" },
  btn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnMuted: { opacity: 0.85 },
  btnText: { fontWeight: "700", color: colors.ink, fontSize: 12 },
  hint: { marginTop: 8, color: colors.saffronInk, fontSize: 12, textAlign: "center" },
  note: { marginTop: 6, color: colors.muted, fontSize: 11, textAlign: "center" },
});

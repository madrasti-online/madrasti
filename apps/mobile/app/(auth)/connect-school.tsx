import { CameraView, useCameraPermissions } from "expo-camera";
import { Redirect, router } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../../src/api/client";
import * as schoolApi from "../../src/api/school";
import { useAuth } from "../../src/auth/AuthContext";
import { Button, Field, Title } from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";

/** After register (or from account): scan school QR + optional link password. */
export default function ConnectSchoolScreen() {
  const { user, refreshUser } = useAuth();
  const { t } = useI18n();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState("");
  const [linkPassword, setLinkPassword] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [loading, setLoading] = useState(false);

  if (!user) return <Redirect href="/(auth)/login" />;

  const extractCode = (raw: string) => {
    const m = raw.match(/\/join\/([A-Za-z0-9]+)/i) || raw.match(/([A-Z0-9]{4,16})/i);
    return (m?.[1] || raw).toUpperCase().trim();
  };

  const onLookup = async (value: string) => {
    setErr("");
    setOk("");
    const c = extractCode(value);
    setCode(c);
    try {
      const info = await schoolApi.lookupJoinCode(c);
      setSchoolName(info.school?.name || "");
      setOk(`School: ${info.school?.name || c}`);
    } catch (e) {
      setSchoolName("");
      setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
    }
  };

  const onJoin = async () => {
    setErr("");
    setOk("");
    if (!code.trim()) {
      setErr("Enter or scan a school join code");
      return;
    }
    setLoading(true);
    try {
      const res = await schoolApi.joinSchool(code.trim(), linkPassword.trim() || undefined);
      await refreshUser();
      setOk(res.message || `Connected to ${res.school_name}`);
      setTimeout(() => router.replace("/(app)"), 800);
    } catch (e) {
      setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Title>{t("auth.connect_school")}</Title>
      <Text style={styles.sub}>{t("auth.connect_school_hint")}</Text>

      {scanning && permission?.granted ? (
        <View style={styles.cameraBox}>
          <CameraView
            style={StyleSheet.absoluteFill}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }) => {
              setScanning(false);
              void onLookup(data);
            }}
          />
          <Pressable style={styles.closeCam} onPress={() => setScanning(false)}>
            <Text style={styles.closeCamText}>Close camera</Text>
          </Pressable>
        </View>
      ) : (
        <Button
          label={scanning ? "…" : t("auth.scan_qr")}
          variant="soft"
          onPress={async () => {
            if (!permission?.granted) {
              const r = await requestPermission();
              if (!r.granted) {
                setErr("Camera permission is required to scan QR codes");
                return;
              }
            }
            setScanning(true);
          }}
        />
      )}

      <Field
        label={t("auth.join_code")}
        autoCapitalize="characters"
        value={code}
        onChangeText={setCode}
        onEndEditing={() => code && void onLookup(code)}
        placeholder="ABCD12"
      />
      {schoolName ? <Text style={styles.school}>{schoolName}</Text> : null}

      <Field
        label={t("auth.link_password")}
        secureTextEntry
        value={linkPassword}
        onChangeText={setLinkPassword}
        placeholder={t("auth.link_password_hint")}
      />

      {err ? <Text style={styles.err}>{err}</Text> : null}
      {ok ? <Text style={styles.ok}>{ok}</Text> : null}

      <Button label={t("auth.connect")} onPress={() => void onJoin()} loading={loading} />
      <Button label={t("auth.skip_for_now")} variant="soft" onPress={() => router.replace("/(app)")} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg, padding: 24, paddingTop: 64, gap: 4 },
  sub: { color: colors.muted, marginBottom: 16, marginTop: 6, fontSize: 13, lineHeight: 18 },
  cameraBox: { height: 260, borderRadius: 16, overflow: "hidden", marginBottom: 12, backgroundColor: "#000" },
  closeCam: {
    position: "absolute",
    bottom: 12,
    alignSelf: "center",
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  closeCamText: { color: "#fff", fontWeight: "700" },
  school: { color: colors.brand, fontWeight: "700", marginBottom: 8 },
  err: { color: colors.rose, marginVertical: 6 },
  ok: { color: colors.good, marginVertical: 6 },
});

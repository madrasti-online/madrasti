import { CameraView, useCameraPermissions } from "expo-camera";
import { Redirect, router } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../../src/api/client";
import * as schoolApi from "../../src/api/school";
import { useAuth } from "../../src/auth/AuthContext";
import { BrandCornerBar } from "../../src/components/BrandCornerBar";
import { Button, Field, Title } from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";

type Mode = "join" | "parent_invite";

/** After register (or from account): scan school QR, join code, or parent invite code. */
export default function ConnectSchoolScreen() {
  const { user, refreshUser, applySession } = useAuth();
  const { t } = useI18n();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [mode, setMode] = useState<Mode>("join");
  const [code, setCode] = useState("");
  const [linkPassword, setLinkPassword] = useState("");
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [password, setPassword] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [accountExists, setAccountExists] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [loading, setLoading] = useState(false);

  if (!user) return <Redirect href="/(auth)/login" />;

  const extractCode = (raw: string) => {
    const invite = raw.match(/[?&]code=([A-Za-z0-9]+)/i) || raw.match(/\/invite\/parent[^#]*[?&]code=([A-Za-z0-9]+)/i);
    if (invite?.[1]) {
      setMode("parent_invite");
      return invite[1].toUpperCase().trim();
    }
    const m = raw.match(/\/join\/([A-Za-z0-9]+)/i) || raw.match(/([A-Z0-9]{4,16})/i);
    return (m?.[1] || raw).toUpperCase().trim();
  };

  const onLookup = async (value: string) => {
    setErr("");
    setOk("");
    const c = extractCode(value);
    setCode(c);
    if (mode === "parent_invite" || /invite\/parent/i.test(value)) {
      setMode("parent_invite");
      try {
        const info = await schoolApi.lookupParentInvite(c);
        setSchoolName(info.school?.name || "");
        setInviteEmail(info.email || "");
        setAccountExists(Boolean(info.account_exists));
        if (info.parent_name) setFullName(info.parent_name);
        setOk(`Parent invite · ${info.school?.name || c}`);
      } catch (e) {
        setSchoolName("");
        setInviteEmail("");
        setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
      }
      return;
    }
    try {
      const info = await schoolApi.lookupJoinCode(c);
      setSchoolName(info.school?.name || "");
      setOk(`School: ${info.school?.name || c}`);
    } catch {
      // Fall back to parent invite codes (schools email these separately).
      try {
        const info = await schoolApi.lookupParentInvite(c);
        setMode("parent_invite");
        setSchoolName(info.school?.name || "");
        setInviteEmail(info.email || "");
        setAccountExists(Boolean(info.account_exists));
        if (info.parent_name) setFullName(info.parent_name);
        setOk(`Parent invite · ${info.school?.name || c}`);
      } catch (e) {
        setSchoolName("");
        setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
      }
    }
  };

  const onJoin = async () => {
    setErr("");
    setOk("");
    if (!code.trim()) {
      setErr(mode === "parent_invite" ? "Enter or scan a parent invite code" : "Enter or scan a school join code");
      return;
    }
    setLoading(true);
    try {
      if (mode === "parent_invite") {
        if (!fullName.trim()) {
          setErr("Enter your name");
          setLoading(false);
          return;
        }
        if (!accountExists && password.trim().length < 8) {
          setErr("Password must be at least 8 characters");
          setLoading(false);
          return;
        }
        const tokens = await schoolApi.acceptParentInvite({
          code: code.trim(),
          full_name: fullName.trim(),
          password: accountExists ? undefined : password,
        });
        await applySession({
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token,
          token_type: tokens.token_type || "bearer",
        });
        setOk(`Connected as parent${schoolName ? ` · ${schoolName}` : ""}`);
      } else {
        const res = await schoolApi.joinSchool(code.trim(), linkPassword.trim() || undefined);
        await refreshUser();
        setOk(res.message || `Connected to ${res.school_name}`);
      }
      setTimeout(() => router.replace("/(app)"), 800);
    } catch (e) {
      setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BrandCornerBar safeTop />
      <View style={[styles.wrap, { paddingTop: 12 }]}>
      <Title>{mode === "parent_invite" ? "Parent invite" : t("auth.connect_school")}</Title>
      <Text style={styles.sub}>
        {mode === "parent_invite"
          ? "Use the invite code from your school email, or scan the school QR."
          : t("auth.connect_school_hint")}
      </Text>

      <View style={styles.modeRow}>
        <Pressable
          style={[styles.modeChip, mode === "join" && styles.modeChipOn]}
          onPress={() => {
            setMode("join");
            setErr("");
            setOk("");
          }}
        >
          <Text style={styles.modeText}>School join code</Text>
        </Pressable>
        <Pressable
          style={[styles.modeChip, mode === "parent_invite" && styles.modeChipOn]}
          onPress={() => {
            setMode("parent_invite");
            setErr("");
            setOk("");
          }}
        >
          <Text style={styles.modeText}>Parent invite</Text>
        </Pressable>
      </View>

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
        label={mode === "parent_invite" ? "Invite code" : t("auth.join_code")}
        autoCapitalize="characters"
        value={code}
        onChangeText={setCode}
        onEndEditing={() => code && void onLookup(code)}
        placeholder="ABCD12"
      />
      {schoolName ? <Text style={styles.school}>{schoolName}</Text> : null}
      {mode === "parent_invite" && inviteEmail ? (
        <Text style={styles.hint}>Invite email: {inviteEmail}</Text>
      ) : null}

      {mode === "join" ? (
        <Field
          label={t("auth.link_password")}
          secureTextEntry
          value={linkPassword}
          onChangeText={setLinkPassword}
          placeholder={t("auth.link_password_hint")}
        />
      ) : (
        <>
          <Field label="Your name" value={fullName} onChangeText={setFullName} placeholder="Full name" />
          {!accountExists ? (
            <Field
              label="Create password"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              placeholder="At least 8 characters"
            />
          ) : null}
        </>
      )}

      {err ? <Text style={styles.err}>{err}</Text> : null}
      {ok ? <Text style={styles.ok}>{ok}</Text> : null}

      <Button
        label={mode === "parent_invite" ? "Accept invite" : t("auth.connect")}
        onPress={() => void onJoin()}
        loading={loading}
      />
      <Button label={t("auth.skip_for_now")} variant="soft" onPress={() => router.replace("/(app)")} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg, padding: 24, paddingTop: 64, gap: 4 },
  sub: { color: colors.muted, marginBottom: 12, marginTop: 6, fontSize: 13, lineHeight: 18 },
  modeRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  modeChip: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: colors.panel,
  },
  modeChipOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  modeText: { textAlign: "center", color: colors.ink, fontWeight: "600", fontSize: 12 },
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
  hint: { color: colors.muted, fontSize: 12, marginBottom: 6 },
  err: { color: colors.rose, marginVertical: 6 },
  ok: { color: colors.good, marginVertical: 6 },
});

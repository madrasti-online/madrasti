import { CameraView, useCameraPermissions } from "expo-camera";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { setParentPin } from "../../api/auth";
import { ApiError, userMessageFromError } from "../../api/client";
import { familyApi, type ChildLinkCandidate, type FamilyChildRow, type FamilyChildSchool } from "../../api/family";
import type { Child } from "../../api/learning";
import * as schoolApi from "../../api/school";
import { useAuth } from "../../auth/AuthContext";
import { Drawer } from "../../components/Drawer";
import { Icon } from "../../components/icons/Icon";
import { Button, Card, Field, Title } from "../../components/ui";
import { useI18n } from "../../i18n";
import { colors } from "../../theme/colors";

function linkPromptFrom(error: unknown): { studentId: number; candidates: ChildLinkCandidate[] } | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const detail = error.detail;
  if (!detail || typeof detail !== "object") return null;
  const row = detail as { code?: string; student_id?: number; candidates?: ChildLinkCandidate[] };
  if (row.code !== "needs_child_link_confirmation" || !row.student_id) return null;
  return { studentId: row.student_id, candidates: row.candidates || [] };
}

function extractSchoolCode(raw: string) {
  const invite = raw.match(/[?&]code=([A-Za-z0-9]+)/i);
  if (invite?.[1]) return invite[1].toUpperCase().trim();
  const m = raw.match(/([A-Z0-9]{4,16})/i);
  return (m?.[1] || raw).toUpperCase().trim();
}

function schoolsFor(child: FamilyChildRow, schoolKids: Child[]): FamilyChildSchool[] {
  if (Array.isArray(child.schools)) return child.schools;
  return schoolKids
    .filter((k) => k.family_child_id === child.id)
    .map((k) => ({ id: k.school_id, name: k.school_name, student_id: k.id }));
}

export function FamilyManage({
  onSaved,
  preview,
  addOpen,
  onAddClose,
  hideHeader,
}: {
  onSaved?: () => void;
  preview?: { family: FamilyChildRow[]; schoolKids: Child[] };
  addOpen?: boolean;
  onAddClose?: () => void;
  hideHeader?: boolean;
}) {
  const { user, refreshUser } = useAuth();
  const { t, isRtl } = useI18n();
  const align = isRtl ? ("right" as const) : ("left" as const);
  const [permission, requestPermission] = useCameraPermissions();
  const [family, setFamily] = useState<FamilyChildRow[]>(preview?.family || []);
  const [schoolKids, setSchoolKids] = useState<Child[]>(preview?.schoolKids || []);
  const [childOpen, setChildOpen] = useState(false);
  const [schoolFor, setSchoolFor] = useState<FamilyChildRow | null>(null);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [makeLogin, setMakeLogin] = useState(true);
  const [savedLogin, setSavedLogin] = useState("");
  const [resetFor, setResetFor] = useState<number | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [mintFor, setMintFor] = useState<number | null>(null);
  const [mintUsername, setMintUsername] = useState("");
  const [mintPassword, setMintPassword] = useState("");
  const [familyLoginFor, setFamilyLoginFor] = useState<number | null>(null);
  const [usernameFor, setUsernameFor] = useState<number | null>(null);
  const [newUsername, setNewUsername] = useState("");
  const [pin, setPin] = useState("");
  const [childPins, setChildPins] = useState<Record<number, string>>({});
  const [joinCode, setJoinCode] = useState("");
  const [linkPassword, setLinkPassword] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ studentId: number; candidates: ChildLinkCandidate[] } | null>(null);
  const previewSeeded = useRef(false);

  const sheetOpen = childOpen || Boolean(addOpen);

  const load = useCallback(async () => {
    if (preview) {
      if (previewSeeded.current) return;
      previewSeeded.current = true;
      setFamily(preview.family);
      setSchoolKids(preview.schoolKids);
      return;
    }
    const [rows, kids] = await Promise.all([familyApi.list(), familyApi.schoolChildren().catch(() => [] as Child[])]);
    setFamily(rows);
    setSchoolKids(kids);
  }, [preview]);

  useEffect(() => {
    void load().catch((e) => setError(userMessageFromError(e, "Could not load children")));
  }, [load]);

  const closeChild = () => {
    setChildOpen(false);
    onAddClose?.();
  };

  const run = async (fn: () => Promise<void>) => {
    setError("");
    try {
      await fn();
      if (!preview) await load();
      onSaved?.();
    } catch (e) {
      const prompt = linkPromptFrom(e);
      if (prompt) {
        setPending(prompt);
        return;
      }
      setError(userMessageFromError(e, "Could not save"));
    }
  };

  const finishMint = async (studentId: number, extra: { family_child_id?: number; create_new?: boolean } = {}) => {
    if (mintUsername.trim().length < 3 || mintPassword.length < 8) {
      setError("Enter a username and a password of at least 8 characters");
      return;
    }
    await familyApi.createSchoolLogin(studentId, {
      username: mintUsername.trim(),
      password: mintPassword,
      ...extra,
    });
    setMintFor(null);
    setMintUsername("");
    setMintPassword("");
    setPending(null);
  };

  const lookupCode = async (raw: string) => {
    const code = extractSchoolCode(raw);
    setJoinCode(code);
    setSchoolName("");
    try {
      const info = await schoolApi.lookupParentInvite(code);
      setSchoolName(info.school?.name || "");
    } catch (e) {
      setError(userMessageFromError(e, "Invite code not found"));
    }
  };

  const saveChild = () =>
    void run(async () => {
      if (name.trim().length < 2) throw new Error("Enter the child name");
      if (makeLogin && (username.trim().length < 3 || password.length < 8)) {
        throw new Error("Enter a username and a password of at least 8 characters");
      }
      const loginName = makeLogin
        ? username.trim()
        : `${name.trim().toLowerCase().replace(/\s+/g, ".")}.${Date.now().toString().slice(-4)}`;
      const loginPass = makeLogin ? password : `Kid${Date.now().toString().slice(-6)}a`;
      if (preview) {
        setFamily((rows) => [
          ...rows,
          { id: Date.now(), full_name: name.trim(), user_id: null, username: loginName, has_login: makeLogin, is_active: true, schools: [] },
        ]);
      } else {
        const created = await familyApi.create({
          full_name: name.trim(),
          username: loginName,
          password: loginPass,
        });
        setSavedLogin(`Login ready. Username ${created.username || loginName}. Password ${loginPass}. Save these now.`);
      }
      setName("");
      setUsername("");
      setPassword("");
      closeChild();
    });

  const saveSchool = () =>
    void run(async () => {
      if (!schoolFor) return;
      const code = extractSchoolCode(joinCode);
      if (code.length < 4) throw new Error("Enter or scan the invite code from the school email");
      if (preview) {
        const linked = { id: Date.now(), name: schoolName || code, student_id: Date.now() };
        setFamily((rows) =>
          rows.map((row) => {
            if (row.id !== schoolFor.id) return row;
            const current = row.schools || schoolsFor(row, schoolKids);
            if (current.some((s) => s.name === linked.name || s.id === linked.id)) return row;
            return { ...row, schools: [...current, linked] };
          }),
        );
      } else {
        await familyApi.addSchool(schoolFor.id, code, linkPassword.trim() || undefined);
        await refreshUser();
      }
      setSchoolFor(null);
      setJoinCode("");
      setLinkPassword("");
      setSchoolName("");
      setScanning(false);
    });

  return (
    <View style={{ gap: 12 }}>
      {hideHeader ? null : (
        <View style={[styles.head, isRtl && styles.headRtl]}>
          <Title>{t("parent.family")}</Title>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("parent.add_child")}
            onPress={() => setChildOpen(true)}
            style={styles.addBtn}
          >
            <Icon name="plus" size={22} color={colors.onBrand} strokeWidth={2.2} round />
          </Pressable>
        </View>
      )}
      {error ? <Text style={{ color: colors.rose, textAlign: align }}>{error}</Text> : null}
      {savedLogin ? <Text style={{ color: colors.ink, fontWeight: "700", textAlign: align }}>{savedLogin}</Text> : null}
      {family.map((child) => {
        const schools = schoolsFor(child, schoolKids);
        return (
          <Card key={child.id}>
            <Text style={{ fontWeight: "800", color: colors.ink, textAlign: align }}>{child.full_name}</Text>
            <Text style={{ color: colors.muted, textAlign: align }}>
              {child.username || (child.has_login ? t("parent.username_missing") : t("parent.no_login"))}
            </Text>
            <Field
              label={child.has_pin ? t("parent.change_kid_pin") : t("parent.set_kid_pin")}
              value={childPins[child.id] || ""}
              onChangeText={(value) =>
                setChildPins((prev) => ({ ...prev, [child.id]: value.replace(/\D/g, "").slice(0, 4) }))
              }
              secureTextEntry
              keyboardType="number-pad"
            />
            <Button
              label={child.has_pin ? t("parent.kid_pin_saved") : t("parent.save_kid_pin")}
              variant="secondary"
              onPress={() =>
                void run(async () => {
                  const next = childPins[child.id] || "";
                  if (!/^\d{4}$/.test(next)) throw new Error(t("parent.pin_digits"));
                  if (!preview) await familyApi.setChildPin(child.id, next);
                  setChildPins((prev) => ({ ...prev, [child.id]: "" }));
                  setFamily((rows) => rows.map((row) => (row.id === child.id ? { ...row, has_pin: true } : row)));
                })
              }
            />
            {schools.length ? (
              schools.map((school) => (
                <View key={`${child.id}-${school.id}`} style={[styles.schoolRow, isRtl && styles.headRtl]}>
                  <Text style={{ color: colors.ink, flex: 1, textAlign: align }}>{school.name}</Text>
                  <Button
                    label={t("parent.remove_school")}
                    variant="secondary"
                    size="md"
                    onPress={() =>
                      void run(async () => {
                        if (preview) {
                          setFamily((rows) =>
                            rows.map((row) =>
                              row.id === child.id
                                ? { ...row, schools: (row.schools || schools).filter((s) => s.id !== school.id) }
                                : row,
                            ),
                          );
                          return;
                        }
                        await familyApi.removeSchool(child.id, school.id);
                        await refreshUser();
                      })
                    }
                  />
                </View>
              ))
            ) : (
              <Text style={{ color: colors.muted, marginTop: 6, textAlign: align }}>{t("parent.no_school")}</Text>
            )}
            <Button
              label={t("parent.add_school")}
              variant="soft"
              onPress={() => {
                setSchoolFor(child);
                setJoinCode("");
                setLinkPassword("");
                setSchoolName("");
                setScanning(false);
                setError("");
              }}
            />
            {!child.has_login ? (
              familyLoginFor === child.id ? (
                <>
                  <Field label={t("parent.username")} value={mintUsername} onChangeText={setMintUsername} autoCapitalize="none" />
                  <Field label={t("parent.password")} value={mintPassword} onChangeText={setMintPassword} secureTextEntry />
                  <Button
                    label={t("parent.create_login")}
                    onPress={() =>
                      void run(async () => {
                        if (mintUsername.trim().length < 3 || mintPassword.length < 8) {
                          throw new Error("Enter a username and a password of at least 8 characters");
                        }
                        if (!preview) {
                          await familyApi.createFamilyLogin(child.id, {
                            username: mintUsername.trim(),
                            password: mintPassword,
                          });
                        }
                        setFamilyLoginFor(null);
                        setMintUsername("");
                        setMintPassword("");
                      })
                    }
                  />
                </>
              ) : (
                <Button
                  label={t("parent.create_login")}
                  variant="secondary"
                  onPress={() => {
                    setFamilyLoginFor(child.id);
                    setMintUsername("");
                    setMintPassword("");
                  }}
                />
              )
            ) : null}
            {child.has_login && !child.username ? (
              usernameFor === child.id ? (
                <>
                  <Field label={t("parent.username")} value={newUsername} onChangeText={setNewUsername} autoCapitalize="none" />
                  <Button
                    label={t("parent.save_username")}
                    onPress={() =>
                      void run(async () => {
                        if (newUsername.trim().length < 3) throw new Error("Enter a username");
                        if (!preview) await familyApi.setUsername(child.id, newUsername.trim());
                        setUsernameFor(null);
                        setNewUsername("");
                      })
                    }
                  />
                </>
              ) : (
                <Button
                  label={t("parent.set_username")}
                  variant="secondary"
                  onPress={() => {
                    setUsernameFor(child.id);
                    setNewUsername("");
                  }}
                />
              )
            ) : null}
            {child.has_login ? (
              <View style={{ flexDirection: isRtl ? "row-reverse" : "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
                <Text style={{ color: colors.ink, textAlign: align }}>{t("parent.login_enabled")}</Text>
                <Switch
                  value={child.is_active}
                  onValueChange={(on) =>
                    void run(async () => {
                      if (preview) return;
                      if (on) await familyApi.enable(child.id);
                      else await familyApi.disable(child.id);
                    })
                  }
                />
              </View>
            ) : null}
            {child.has_login ? (
              <Button
                label={resetFor === child.id ? t("parent.cancel_reset") : t("parent.reset_password")}
                variant="secondary"
                onPress={() => {
                  setResetFor(resetFor === child.id ? null : child.id);
                  setResetPassword("");
                }}
              />
            ) : null}
            {resetFor === child.id ? (
              <>
                <Field label={t("parent.new_password")} value={resetPassword} onChangeText={setResetPassword} secureTextEntry />
                <Button
                  label={t("parent.save_password")}
                  onPress={() =>
                    void run(async () => {
                      if (resetPassword.length < 8) throw new Error("Password must be at least 8 characters");
                      if (!preview) await familyApi.resetPassword(child.id, resetPassword);
                      setResetFor(null);
                      setResetPassword("");
                    })
                  }
                />
              </>
            ) : null}
          </Card>
        );
      })}
      {schoolKids
        .filter((c) => !c.has_login && !family.some((f) => f.id === c.family_child_id))
        .map((child) => (
          <Card key={`school-${child.id}`}>
            <Text style={{ fontWeight: "800", color: colors.ink, textAlign: align }}>{child.full_name}</Text>
            <Text style={{ color: colors.muted, textAlign: align }}>{child.school_name} · {t("parent.school_login")}</Text>
            {mintFor === child.id ? (
              <>
                <Field label={t("parent.username")} value={mintUsername} onChangeText={setMintUsername} autoCapitalize="none" />
                <Field label={t("parent.password")} value={mintPassword} onChangeText={setMintPassword} secureTextEntry />
                <Button label={t("parent.create_login")} onPress={() => void run(() => finishMint(child.id))} />
              </>
            ) : (
              <Button
                label={t("parent.create_login")}
                variant="secondary"
                onPress={() => {
                  setMintFor(child.id);
                  setMintUsername("");
                  setMintPassword("");
                }}
              />
            )}
          </Card>
        ))}
      {pending ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink, textAlign: align }}>{t("parent.confirm_link")}</Text>
          {pending.candidates.map((c) => (
            <Button
              key={c.id}
              label={c.full_name}
              variant="secondary"
              onPress={() => void run(() => finishMint(pending.studentId, { family_child_id: c.id }))}
            />
          ))}
          <Button
            label={t("parent.create_new_child")}
            onPress={() => void run(() => finishMint(pending.studentId, { create_new: true }))}
          />
        </Card>
      ) : null}
      <Card>
        <Text style={{ fontWeight: "800", color: colors.ink, textAlign: align }}>{t("parent.pin")}</Text>
        <Text style={{ color: colors.muted, textAlign: align }}>{t("parent.pin_help")}</Text>
        <Field
          label={user?.has_parent_pin ? t("parent.pin") : t("parent.set_pin")}
          value={pin}
          onChangeText={setPin}
          secureTextEntry
          keyboardType="number-pad"
        />
        <Button
          label={user?.has_parent_pin ? t("parent.pin_saved") : t("parent.save_pin")}
          onPress={() =>
            void run(async () => {
              if (!/^\d{4}$/.test(pin)) throw new Error("PIN must be 4 digits");
              await setParentPin(pin);
              await refreshUser();
              setPin("");
            })
          }
        />
      </Card>

      <Drawer open={sheetOpen} title={t("parent.add_child")} onClose={closeChild}>
        {error ? <Text style={{ color: colors.rose, textAlign: align, marginBottom: 8 }}>{error}</Text> : null}
        <Field label={t("parent.child_name")} value={name} onChangeText={setName} />
        <View style={[styles.loginRow, isRtl && styles.headRtl]}>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{t("parent.create_login")}</Text>
          <Switch value={makeLogin} onValueChange={setMakeLogin} />
        </View>
        {makeLogin ? (
          <>
            <Field label={t("parent.username")} value={username} onChangeText={setUsername} autoCapitalize="none" />
            <Field label={t("parent.password")} value={password} onChangeText={setPassword} secureTextEntry />
          </>
        ) : null}
        <Button label={t("common.save")} onPress={saveChild} />
      </Drawer>

      <Drawer
        open={schoolFor != null}
        title={t("parent.add_school")}
        subtitle={schoolFor?.full_name}
        onClose={() => {
          setSchoolFor(null);
          setScanning(false);
        }}
      >
        {error ? <Text style={{ color: colors.rose, textAlign: align, marginBottom: 8 }}>{error}</Text> : null}
        {scanning && permission?.granted ? (
          <View style={styles.cameraBox}>
            <CameraView
              style={StyleSheet.absoluteFill}
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={({ data }) => {
                setScanning(false);
                void lookupCode(data);
              }}
            />
            <Pressable style={styles.closeCam} onPress={() => setScanning(false)}>
              <Text style={styles.closeCamText}>{t("parent.close_camera")}</Text>
            </Pressable>
          </View>
        ) : (
          <Button
            label={t("parent.scan_qr")}
            variant="soft"
            onPress={async () => {
              try {
                if (!permission?.granted) {
                  const r = await requestPermission();
                  if (!r.granted) {
                    setError(t("parent.camera_needed"));
                    return;
                  }
                }
                setScanning(true);
              } catch {
                setError(t("parent.camera_needed"));
              }
            }}
          />
        )}
        <Field
          label="Invite code"
          value={joinCode}
          onChangeText={setJoinCode}
          autoCapitalize="characters"
          onEndEditing={() => joinCode && void lookupCode(joinCode)}
        />
        {schoolName ? <Text style={{ color: colors.ink, fontWeight: "700", textAlign: align }}>{schoolName}</Text> : null}
        <Button label={t("common.save")} onPress={saveSchool} />
      </Drawer>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  headRtl: { flexDirection: "row-reverse" },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  schoolRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  loginRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  cameraBox: { height: 220, borderRadius: 18, overflow: "hidden", marginBottom: 12, backgroundColor: "#06262c" },
  closeCam: { position: "absolute", right: 10, top: 10, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  closeCamText: { color: "#fff", fontWeight: "700", fontSize: 12 },
});

import React, { useCallback, useEffect, useState } from "react";
import { Switch, Text, View } from "react-native";

import { setParentPin } from "../../api/auth";
import { ApiError, userMessageFromError } from "../../api/client";
import { familyApi, type ChildLinkCandidate, type FamilyChildRow } from "../../api/family";
import type { Child } from "../../api/learning";
import { useAuth } from "../../auth/AuthContext";
import { Button, Card, Field, Title } from "../../components/ui";
import { colors } from "../../theme/colors";

function linkPromptFrom(error: unknown): { studentId: number; candidates: ChildLinkCandidate[] } | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const detail = error.detail;
  if (!detail || typeof detail !== "object") return null;
  const row = detail as { code?: string; student_id?: number; candidates?: ChildLinkCandidate[] };
  if (row.code !== "needs_child_link_confirmation" || !row.student_id) return null;
  return { studentId: row.student_id, candidates: row.candidates || [] };
}

export function FamilyManage({ onSaved }: { onSaved?: () => void }) {
  const { user, enterChildMode, refreshUser } = useAuth();
  const [family, setFamily] = useState<FamilyChildRow[]>([]);
  const [schoolKids, setSchoolKids] = useState<Child[]>([]);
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
  const [pin, setPin] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [linkPassword, setLinkPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ studentId: number; candidates: ChildLinkCandidate[] } | null>(null);

  const load = useCallback(async () => {
    const [rows, kids] = await Promise.all([familyApi.list(), familyApi.schoolChildren().catch(() => [] as Child[])]);
    setFamily(rows);
    setSchoolKids(kids);
  }, []);

  useEffect(() => {
    void load().catch((e) => setError(userMessageFromError(e, "Could not load children")));
  }, [load]);

  const run = async (fn: () => Promise<void>) => {
    setError("");
    try {
      await fn();
      await load();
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

  return (
    <View style={{ gap: 12 }}>
      <Title>Family</Title>
      {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
      {savedLogin ? <Text style={{ color: colors.ink, fontWeight: "700" }}>{savedLogin}</Text> : null}
      {family.map((child) => (
        <Card key={child.id}>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{child.full_name}</Text>
          <Text style={{ color: colors.muted }}>{child.username || "No login yet"}</Text>
          {child.has_login ? (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
              <Text style={{ color: colors.ink }}>Login enabled</Text>
              <Switch
                value={child.is_active}
                onValueChange={(on) =>
                  void run(async () => {
                    if (on) await familyApi.enable(child.id);
                    else await familyApi.disable(child.id);
                  })
                }
              />
            </View>
          ) : null}
          {child.has_login ? (
            <Button
              label={resetFor === child.id ? "Cancel reset" : "Reset password"}
              variant="secondary"
              onPress={() => {
                setResetFor(resetFor === child.id ? null : child.id);
                setResetPassword("");
              }}
            />
          ) : null}
          {resetFor === child.id ? (
            <>
              <Field label="New password" value={resetPassword} onChangeText={setResetPassword} secureTextEntry />
              <Button
                label="Save password"
                onPress={() =>
                  void run(async () => {
                    if (resetPassword.length < 8) throw new Error("Password must be at least 8 characters");
                    await familyApi.resetPassword(child.id, resetPassword);
                    setResetFor(null);
                    setResetPassword("");
                  })
                }
              />
            </>
          ) : null}
        </Card>
      ))}
      {schoolKids
        .filter((c) => !c.has_login)
        .map((child) => (
          <Card key={`school-${child.id}`}>
            <Text style={{ fontWeight: "800", color: colors.ink }}>{child.full_name}</Text>
            <Text style={{ color: colors.muted }}>{child.school_name} · school login</Text>
            {mintFor === child.id ? (
              <>
                <Field label="Username" value={mintUsername} onChangeText={setMintUsername} autoCapitalize="none" />
                <Field label="Password" value={mintPassword} onChangeText={setMintPassword} secureTextEntry />
                <Button label="Create login" onPress={() => void run(() => finishMint(child.id))} />
              </>
            ) : (
              <Button
                label="Create login"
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
      <Card>
        <Field label="Child name" value={name} onChangeText={setName} />
        {makeLogin ? (
          <>
            <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
          </>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontWeight: "800", color: colors.ink }}>Create child login</Text>
          <Switch value={makeLogin} onValueChange={setMakeLogin} />
        </View>
        <Button
          label="Add child"
          onPress={() =>
            void run(async () => {
              if (name.trim().length < 2) throw new Error("Enter the child name");
              if (makeLogin && (username.trim().length < 3 || password.length < 8)) {
                throw new Error("Enter a username and a password of at least 8 characters");
              }
              const loginName = makeLogin
                ? username.trim()
                : `${name.trim().toLowerCase().replace(/\s+/g, ".")}.${Date.now().toString().slice(-4)}`;
              const loginPass = makeLogin ? password : `Kid${Date.now().toString().slice(-6)}a`;
              const created = await familyApi.create({
                full_name: name.trim(),
                username: loginName,
                password: loginPass,
              });
              setSavedLogin(`Login ready. Username ${created.username || loginName}. Password ${loginPass}. Save these now.`);
              setName("");
              setUsername("");
              setPassword("");
            })
          }
        />
      </Card>
      {pending ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>Confirm which child this school record belongs to</Text>
          {pending.candidates.map((c) => (
            <Button
              key={c.id}
              label={c.full_name}
              variant="secondary"
              onPress={() => void run(() => finishMint(pending.studentId, { family_child_id: c.id }))}
            />
          ))}
          <Button
            label="Create a new child record"
            onPress={() => void run(() => finishMint(pending.studentId, { create_new: true }))}
          />
        </Card>
      ) : null}
      <Card>
        <Field label="School join code" value={joinCode} onChangeText={setJoinCode} autoCapitalize="characters" />
        <Field label="School link password" value={linkPassword} onChangeText={setLinkPassword} secureTextEntry />
        <Button
          label="Link school"
          variant="secondary"
          onPress={() =>
            void run(async () => {
              await familyApi.join(joinCode.trim(), linkPassword.trim() || undefined);
              await refreshUser();
            })
          }
        />
      </Card>
      <Card>
        <Field
          label={user?.has_parent_pin ? "Parent PIN" : "Set a 4-digit parent PIN"}
          value={pin}
          onChangeText={setPin}
          secureTextEntry
          keyboardType="number-pad"
        />
        <Button
          label="Open child mode"
          onPress={() =>
            void run(async () => {
              if (!user?.has_parent_pin) {
                if (!/^\d{4}$/.test(pin)) throw new Error("PIN must be 4 digits");
                await setParentPin(pin);
                await refreshUser();
              }
              enterChildMode();
            })
          }
        />
      </Card>
    </View>
  );
}

import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Camera, Landmark, Link2, School, Trash2, Upload } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native";

import type { TeacherKind, UserOut } from "../api/auth";
import { userMessageFromError } from "../api/client";
import { opsApi, type TutorProfile } from "../api/ops";
import { useAuth } from "../auth/AuthContext";
import { useI18n } from "../i18n";
import { mediaUrl } from "../lib/mediaUrl";
import { accountChanges, accountFields, bankFields, selectDraft, tutorChanges, tutorFields } from "../lib/profileDraft";
import { useProfileDraft } from "../lib/useProfileDraft";
import { type AppRole } from "../theme/colors";
import { useTheme } from "../theme/ThemeContext";
import { Avatar, Button, Card, Chip, Empty, Eyebrow, Field, ListItem, Title } from "./ui";

type Props = {
  user: UserOut | null;
  role: AppRole;
  availableRoles?: AppRole[];
  onRoleChange?: (role: AppRole) => void;
  teacherKind?: TeacherKind | null;
  onSaved: () => Promise<void> | void;
  onConnectSchool?: () => void;
  onDeleted: () => void;
  /** Students and kids edit name and photo only. */
  simple?: boolean;
  onBack?: () => void;
};

export function ProfilePanel(props: Props) {
  if (!props.user) return null;
  return <Editor key={`${props.user.id}-${props.role}-${props.teacherKind}`} {...props} user={props.user} />;
}

function Editor({
  user,
  role,
  availableRoles = [],
  onRoleChange,
  teacherKind,
  onSaved,
  onConnectSchool,
  onDeleted,
  simple = false,
  onBack,
}: Props & { user: UserOut }) {
  const { t } = useI18n();
  const { patchUser } = useAuth();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const isPrivate = role === "teacher" && teacherKind === "private";
  const [tutor, setTutor] = useState<TutorProfile | null>(null);
  const draft = useProfileDraft(user.id);
  const v = draft.values;
  const fullName = v.full_name ?? user.full_name;
  const phone = v.phone ?? user.phone ?? "";
  const country = v.country_code ?? user.country_code ?? "";
  const displayName = v.display_name ?? tutor?.display_name ?? "";
  const subjects = v.subjects ?? tutor?.subjects ?? "";
  const city = v.city ?? tutor?.city ?? "";
  const bio = v.bio ?? tutor?.bio ?? "";
  const rate = v.rate_from_gbp ?? String(tutor?.rate_from_gbp ?? "");
  const currency = v.currency ?? tutor?.currency ?? "gbp";
  const listed = "is_listed" in v ? v.is_listed === "true" : Boolean(tutor?.is_listed);
  const field = (key: string) => (value: string) => draft.edit({ [key]: value });
  const bank = Object.fromEntries(bankFields.map(k => [k, v[`bank.${k}`] ?? tutor?.bank_details?.[k] ?? ""]));
  const docs = tutor?.cert_docs || [];
  const [editBank, setEditBank] = useState(false);
  const alive = useRef(false);
  const active = useRef(false);
  const tutorRequest = useRef(0);
  const avatarUri = mediaUrl(user.avatar_url);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  const initials = useMemo(() => {
    const parts = (fullName || user?.full_name || "?").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  }, [fullName, user?.full_name]);

  const schoolLinks = useMemo(
    () =>
      (user?.memberships || []).filter((m) =>
        ["teacher", "school_admin", "school_manager", "parent", "student"].includes(m.role),
      ),
    [user?.memberships],
  );

  const teacherSchools = useMemo(
    () => schoolLinks.filter((m) => m.role === "teacher"),
    [schoolLinks],
  );

  const loadTutor = useCallback(async () => {
    if (!isPrivate) return;
    const request = ++tutorRequest.current;
    try {
      const p = await opsApi.tutorProfile();
      if (alive.current && request === tutorRequest.current) setTutor(p);
    } catch (e) {
      if (alive.current && request === tutorRequest.current)
        setError(userMessageFromError(e, "Could not load tutor profile.") || "Could not load tutor profile.");
    }
  }, [isPrivate]);

  useEffect(() => {
    alive.current = true;
    void loadTutor();
    return () => { alive.current = false; };
  }, [loadTutor]);

  const save = async () => {
    if (active.current || !draft.ready) return;
    active.current = true;
    setBusy(true);
    setError("");
    setOk("");
    let accountSaved = false;
    try {
      const accountDraft = selectDraft(v, simple ? ["full_name"] : accountFields);
      const tutorDraft = isPrivate ? selectDraft(v, tutorFields) : {};
      if ("full_name" in accountDraft && fullName.trim().length < 2) throw new Error(t("profile.name_required"));
      if ("display_name" in tutorDraft && !displayName.trim()) throw new Error(t("profile.name_required"));
      if ("rate_from_gbp" in tutorDraft && rate.trim() && (!Number.isFinite(Number(rate)) || Number(rate) < 0))
        throw new Error("Enter a valid non-negative rate.");
      if (Object.keys(accountDraft).length) {
        const body = accountChanges(accountDraft);
        await opsApi.accountPatch(isPrivate && "country_code" in body ? { ...body, sync_tutor_country: true } : body);
        patchUser(body, user.id);
        accountSaved = true;
        if (!alive.current) return;
        draft.acknowledge(accountDraft);
        setOk(t("profile.account_saved"));
      }
      if (Object.keys(tutorDraft).length) {
        if (!tutor) throw new Error("Tutor profile unavailable. Retry loading it; your edits have been kept.");
        const body = tutorChanges(tutorDraft, tutor.bank_details || {});
        await opsApi.tutorProfilePatch(body);
        if (!alive.current) return;
        tutorRequest.current++;
        setTutor(prev => prev ? { ...prev, ...body } as TutorProfile : prev);
        draft.acknowledge(tutorDraft);
        await loadTutor();
        if (!alive.current) return;
      }
      setOk(t("profile.saved"));
      setEditBank(false);
      try { await onSaved(); }
      catch { setError(t("profile.saved_refresh_failed")); }
    } catch (e) {
      const message = userMessageFromError(e, t("common.error")) || t("common.error");
      setError(accountSaved ? `${t("profile.tutor_unsaved")} ${message}` : message);
    } finally {
      active.current = false;
      setBusy(false);
    }
  };

  const uploadDoc = async () => {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: [
          "application/pdf",
          "image/*",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "application/vnd.oasis.opendocument.text",
          "application/rtf",
          "text/plain",
          "application/vnd.ms-excel",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ],
      });
      if (!alive.current || picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setBusy(true);
      await opsApi.tutorUploadDoc(asset.uri, asset.name || "document.pdf", asset.mimeType || undefined);
      if (!alive.current) return;
      setOk(t("profile.doc_uploaded"));
      await loadTutor();
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      active.current = false;
      setBusy(false);
    }
  };

  const changeAvatar = async () => {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    setOk("");
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setError(t("common.error"));
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.65,
        exif: false,
      });
      if (!alive.current || picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      if (asset.fileSize != null && asset.fileSize > 25 * 1024 * 1024) {
        setError("Image is too large (max 25MB).");
        return;
      }
      setBusy(true);
      const mime = asset.mimeType || "image/jpeg";
      const name = asset.fileName || `avatar.${mime.includes("png") ? "png" : "jpg"}`;
      // opsApi.accountUploadAvatar → prepareUploadFile materializes the ExpoCrop temp URI.
      // Do not pre-prepare here (double copy raced the crop cache on Android).
      const out = await opsApi.accountUploadAvatar(asset.uri, name, mime);
      const savedUrl = String(out.avatar_url || out.photo_url || "").trim();
      if (!savedUrl) throw new Error("Could not confirm the saved photo. Refresh your profile.");
      // The server writes both URLs in one transaction. No second upload, local preview, or /me race.
      patchUser({ avatar_url: savedUrl }, user.id);
      if (!alive.current) return;
      setOk(t("profile.photo_updated"));
    } catch (e) {
      const msg = userMessageFromError(e, "Could not upload this photo. Try another image.");
      setError(msg || "Could not upload this photo. Try another image.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  };

  const confirmDelete = () => {
    Alert.alert(t("profile.delete_title"), t("profile.delete_body"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("profile.delete_confirm"),
        style: "destructive",
        onPress: () => void doDelete(),
      },
    ]);
  };

  const doDelete = async () => {
    setBusy(true);
    setError("");
    try {
      await opsApi.accountDelete();
      draft.acknowledge(draft.values);
      onDeleted();
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  const roleLabel = isPrivate
    ? t("profile.kind_private")
    : teacherKind === "school"
      ? t("profile.kind_school")
      : role === "student"
        ? t("role.student")
        : role === "teacher"
          ? t("role.teacher")
          : role === "staff"
            ? "School staff"
            : t("role.parent");

  if (!draft.ready) return <View><Text>{draft.error || t("common.loading")}</Text>
    {draft.error ? <Button label={t("common.retry")} onPress={() => void draft.reload()} /> : null}</View>;
  const visibleDraft = selectDraft(v, simple ? ["full_name"] : isPrivate ? [...accountFields, ...tutorFields] : accountFields);

  return (
    <View>
      {onBack ? (
        <Pressable onPress={onBack} accessibilityRole="button" style={{ marginBottom: 8 }}>
          <Text style={{ color: colors.brand, fontWeight: "700" }}>{t("onboarding.back")}</Text>
        </Pressable>
      ) : null}
      <Eyebrow>{t("more.profile")}</Eyebrow>
      <Title>{t("profile.title")}</Title>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {draft.error ? <Pressable onPress={() => void draft.reload()}><Text style={styles.err}>{draft.error} {t("common.retry")}</Text></Pressable> : null}
      {ok ? <Text style={styles.ok}>{ok}</Text> : null}

      <Card style={{ marginTop: 12 }}>
        <View style={styles.avatarRow}>
          <Avatar
            initials={initials}
            uri={avatarUri || mediaUrl(tutor?.photo_url) || undefined}
            size={72}
          />
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={styles.photoName}>{fullName || user?.full_name || roleLabel}</Text>
            <Text style={styles.photoLabel}>{roleLabel}</Text>
            <View style={styles.photoActions}>
              <Pressable
                onPress={() => void changeAvatar()}
                style={styles.photoBtn}
                disabled={busy}
                accessibilityLabel={t("profile.change_photo")}
              >
                <Camera size={16} color={colors.ink} strokeWidth={1.9} />
                <Text style={styles.photoBtnText}>{t("profile.change_photo")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
        <Field label={t("auth.full_name")} value={fullName} onChangeText={field("full_name")} maxLength={200} autoCapitalize="words" />
        {simple ? null : (
          <>
        <Field label={t("auth.email")} value={user?.email || ""} editable={false} />
        <Field
          label={t("profile.mobile")}
          value={phone}
          onChangeText={field("phone")}
          maxLength={64}
          keyboardType="phone-pad"
          placeholder={t("profile.mobile_ph")}
        />
        <Field
          label={t("profile.country")}
          value={country}
          onChangeText={field("country_code")}
          autoCapitalize="characters"
          maxLength={2}
          placeholder="GB"
        />

        <ListItem title={t("profile.role")} subtitle={roleLabel} right={<Chip>{roleLabel}</Chip>} />

        {availableRoles.length > 1 && onRoleChange ? (
          <View style={styles.roleRow}>
            {availableRoles.map((r) => (
              <Pressable key={r} onPress={() => onRoleChange(r)} style={[styles.chip, role === r && styles.chipOn]}>
                <Text style={[styles.chipText, role === r && styles.chipTextOn]}>
                  {r === "teacher"
                    ? t("role.teacher")
                    : r === "student"
                      ? t("role.student")
                      : r === "staff"
                        ? "School staff"
                        : t("role.parent")}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
          </>
        )}
      </Card>

      {simple ? null : role === "teacher" && teacherSchools.length ? (
        <View style={{ marginTop: 14 }}>
          <Text style={styles.section}>{t("profile.linked_school")}</Text>
          <Card>
            {teacherSchools.map((m) => (
              <ListItem
                key={`${m.organisation_id}-${m.role}`}
                title={m.organisation_name || `School #${m.organisation_id}`}
                subtitle={t("profile.kind_school")}
                right={<School size={16} color={colors.brand} strokeWidth={2} />}
              />
            ))}
          </Card>
        </View>
      ) : null}

      {!simple && role !== "teacher" && schoolLinks.length ? (
        <View style={{ marginTop: 14 }}>
          <Text style={styles.section}>{t("profile.memberships")}</Text>
          <Card>
            {schoolLinks.map((m) => (
              <ListItem
                key={`${m.organisation_id}-${m.role}`}
                title={m.organisation_name || `School #${m.organisation_id}`}
                subtitle={String(m.role).replace(/_/g, " ")}
                right={<Chip>{m.status || "active"}</Chip>}
              />
            ))}
          </Card>
        </View>
      ) : null}

      {!simple && isPrivate && !tutor ? <Button label={t("profile.load_tutor")} onPress={() => void loadTutor()} /> : null}
      {!simple && isPrivate && tutor ? (
        <View style={{ marginTop: 14 }}>
          <Text style={styles.section}>{t("profile.public_tutor")}</Text>
          <Card>
            {tutor?.slug ? (
              <ListItem
                title={t("profile.public_url")}
                subtitle={`/tutors/${tutor.slug}`}
                right={tutor.is_verified ? <Chip tone="good">{t("profile.verified")}</Chip> : undefined}
              />
            ) : null}
            <Field label={t("profile.display_name")} value={displayName} onChangeText={field("display_name")} />
            <Field label={t("profile.subjects")} value={subjects} onChangeText={field("subjects")} />
            <Field label={t("profile.city")} value={city} onChangeText={field("city")} />
            <Field label={t("profile.bio")} value={bio} onChangeText={field("bio")} multiline />
            <Field label={t("profile.rate")} value={rate} onChangeText={field("rate_from_gbp")} keyboardType="decimal-pad" />
            <Field label={t("profile.currency")} value={currency} onChangeText={field("currency")} autoCapitalize="none" />
            <View style={[styles.row, { marginTop: 8 }]}>
              <Text style={styles.labelInline}>{t("profile.listed")}</Text>
              <Switch value={listed} onValueChange={next => field("is_listed")(String(next))} trackColor={{ true: colors.brand, false: colors.line }} />
            </View>
          </Card>

          <View style={styles.sectionHead}>
            <Text style={styles.section}>{t("profile.bank")}</Text>
            <Pressable onPress={() => setEditBank((v) => !v)} style={styles.iconBtn} accessibilityLabel={t("profile.edit_bank")}>
              <Landmark size={18} color={colors.brand} strokeWidth={2} />
            </Pressable>
          </View>
          <Card>
            {editBank ? (
              <>
                <Field
                  label={t("profile.account_name")}
                  value={bank.account_name}
                  onChangeText={field("bank.account_name")}
                />
                <Field
                  label={t("profile.bank_name")}
                  value={bank.bank_name}
                  onChangeText={field("bank.bank_name")}
                />
                <Field
                  label={t("profile.sort_code")}
                  value={bank.sort_code}
                  onChangeText={field("bank.sort_code")}
                />
                <Field
                  label={t("profile.account_number")}
                  value={bank.account_number}
                  onChangeText={field("bank.account_number")}
                />
                <Field label={t("profile.iban")} value={bank.iban} onChangeText={field("bank.iban")} />
              </>
            ) : (
              <ListItem
                title={bank.account_name || t("profile.bank_empty")}
                subtitle={[bank.bank_name, bank.sort_code].filter(Boolean).join(" · ") || t("profile.tap_edit_bank")}
                right={<Chip tone="blue">{t("profile.edit_bank")}</Chip>}
                onPress={() => setEditBank(true)}
              />
            )}
          </Card>

          <View style={styles.sectionHead}>
            <Text style={styles.section}>{t("profile.documents")}</Text>
            <Pressable disabled={busy} onPress={() => void uploadDoc()} style={styles.iconBtn} accessibilityLabel={t("profile.upload_doc")}>
              <Upload size={18} color={colors.brand} strokeWidth={2} />
            </Pressable>
          </View>
          <Card>
            {docs.map((d, i) => (
              <ListItem key={`${d.url}-${i}`} title={d.name || d.kind || t("profile.documents")} subtitle={d.kind || ""} />
            ))}
            {!docs.length ? <Empty text={t("profile.no_docs")} /> : null}
          </Card>
        </View>
      ) : null}

      <View style={{ marginTop: 14, gap: 8 }}>
        <Button label={busy ? t("common.loading") : t("profile.save")} loading={busy} onPress={() => void save()} />
        {Object.keys(visibleDraft).length ? <Pressable disabled={busy} onPress={() => draft.acknowledge(visibleDraft)}>
          <Text style={styles.photoBtnText}>{t("profile.discard_draft")}</Text>
        </Pressable> : null}
        {onConnectSchool && !isPrivate && !simple ? (
          <Pressable onPress={onConnectSchool} style={styles.connectBtn}>
            <Link2 size={18} color={colors.brand} strokeWidth={2.2} />
            <Text style={styles.connectText}>{t("account.connect_school")}</Text>
          </Pressable>
        ) : null}
      </View>

      {simple ? null : (
      <Pressable onPress={confirmDelete} style={styles.deleteBtn} disabled={busy} accessibilityRole="button">
        <Trash2 size={16} color={colors.rose} strokeWidth={2} />
        <Text style={styles.deleteText}>{t("profile.delete_account")}</Text>
      </Pressable>
      )}
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    err: { color: colors.rose, marginTop: 8, fontWeight: "600", fontSize: 13 },
    ok: { color: colors.good, marginTop: 8, fontWeight: "600", fontSize: 13 },
    avatarRow: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 12 },
    photoName: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink },
    photoLabel: { fontWeight: "600", color: colors.muted, fontSize: 12 },
    photoActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 },
    photoBtn: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-start",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.panel,
    },
    photoBtnText: { fontWeight: "700", color: colors.ink, fontSize: 13 },
    labelInline: { fontWeight: "700", color: colors.ink, flex: 1 },
    section: { fontWeight: "800", color: colors.ink, fontSize: 14, marginBottom: 6, flex: 1 },
    sectionHead: { marginTop: 14, flexDirection: "row", alignItems: "center" },
    iconBtn: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: colors.brandSoft,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 6,
    },
    row: { flexDirection: "row", alignItems: "center", gap: 8 },
    roleRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.panel,
    },
    chipOn: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
    chipText: { fontWeight: "700", color: colors.muted, fontSize: 12 },
    chipTextOn: { color: colors.brand },
    connectBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingVertical: 12,
      borderRadius: 14,
      backgroundColor: colors.brandSoft,
    },
    connectText: { fontWeight: "700", color: colors.brand, fontSize: 14 },
    deleteBtn: {
      marginTop: 36,
      marginBottom: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingVertical: 14,
    },
    deleteText: { fontWeight: "700", color: colors.rose, fontSize: 13 },
  });
}

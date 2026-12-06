import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Camera, Landmark, Link2, School, Trash2, Upload } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native";

import type { TeacherKind, UserOut } from "../api/auth";
import { userMessageFromError } from "../api/client";
import { opsApi, type TutorDoc, type TutorProfile } from "../api/ops";
import { useAuth } from "../auth/AuthContext";
import { useI18n } from "../i18n";
import { mediaUrl } from "../lib/mediaUrl";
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
};

export function ProfilePanel({
  user,
  role,
  availableRoles = [],
  onRoleChange,
  teacherKind,
  onSaved,
  onConnectSchool,
  onDeleted,
}: Props) {
  const { t } = useI18n();
  const { patchUser } = useAuth();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const isPrivate = teacherKind === "private";
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [country, setCountry] = useState(user?.country_code || "");
  const [tutor, setTutor] = useState<TutorProfile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [subjects, setSubjects] = useState("");
  const [city, setCity] = useState("");
  const [bio, setBio] = useState("");
  const [rate, setRate] = useState("");
  const [currency, setCurrency] = useState("gbp");
  const [listed, setListed] = useState(true);
  const [editBank, setEditBank] = useState(false);
  const [bank, setBank] = useState({
    account_name: "",
    bank_name: "",
    sort_code: "",
    account_number: "",
    iban: "",
  });
  const [docs, setDocs] = useState<TutorDoc[]>([]);
  const [avatarUri, setAvatarUri] = useState<string | null>(user?.avatar_url || null);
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

  useEffect(() => {
    setFullName(user?.full_name || "");
    setPhone(user?.phone || "");
    setCountry(user?.country_code || "");
    setAvatarUri(mediaUrl(user?.avatar_url));
  }, [user?.id, user?.full_name, user?.phone, user?.country_code, user?.avatar_url]);

  const loadTutor = useCallback(async () => {
    if (!isPrivate) {
      setTutor(null);
      return;
    }
    try {
      const p = await opsApi.tutorProfile();
      setTutor(p);
      setDisplayName(p.display_name || "");
      setSubjects(p.subjects || "");
      setCity(p.city || "");
      setCountry((prev) => prev || p.country_code || "");
      setBio(p.bio || "");
      setRate(p.rate_from_gbp != null ? String(p.rate_from_gbp) : "");
      setCurrency(p.currency || "gbp");
      setListed(Boolean(p.is_listed));
      setDocs(p.cert_docs || []);
      const b = p.bank_details || {};
      setBank({
        account_name: b.account_name || "",
        bank_name: b.bank_name || "",
        sort_code: b.sort_code || "",
        account_number: b.account_number || "",
        iban: b.iban || "",
      });
    } catch {
      setTutor(null);
    }
  }, [isPrivate]);

  useEffect(() => {
    void loadTutor();
  }, [loadTutor]);

  const save = async () => {
    setBusy(true);
    setError("");
    setOk("");
    try {
      const name = fullName.trim();
      if (name.length < 2) throw new Error(t("profile.name_required"));
      const countryCode = country.trim().slice(0, 2).toUpperCase() || null;
      await opsApi.accountPatch({
        full_name: name,
        phone: phone.trim() || null,
        country_code: countryCode,
      });
      if (isPrivate) {
        const body: Record<string, unknown> = {
          display_name: displayName.trim() || name,
          subjects: subjects.trim() || null,
          city: city.trim() || null,
          country_code: countryCode,
          bio: bio.trim() || null,
          currency: currency || "gbp",
          is_listed: listed,
          bank_details: {
            account_name: bank.account_name.trim() || null,
            bank_name: bank.bank_name.trim() || null,
            sort_code: bank.sort_code.trim() || null,
            account_number: bank.account_number.trim() || null,
            iban: bank.iban.trim() || null,
          },
        };
        if (rate.trim()) body.rate_from_gbp = Number(rate);
        await opsApi.tutorProfilePatch(body);
      }
      await onSaved();
      setOk(t("profile.saved"));
      setEditBank(false);
      await loadTutor();
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  const uploadDoc = async () => {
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
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setBusy(true);
      await opsApi.tutorUploadDoc(asset.uri, asset.name || "document.pdf", asset.mimeType || undefined);
      setOk(t("profile.doc_uploaded"));
      await loadTutor();
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  const changeAvatar = async () => {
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
      if (picked.canceled || !picked.assets?.[0]) return;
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
      setAvatarUri(asset.uri);
      const out = await opsApi.accountUploadAvatar(asset.uri, name, mime);
      if (isPrivate) {
        try {
          await opsApi.tutorUploadPhoto(asset.uri, name, mime);
        } catch {
          /* account avatar is enough for the header pill */
        }
      }
      const savedUrl = String(out.avatar_url || out.photo_url || "").trim();
      const remote = mediaUrl(savedUrl, Date.now());
      if (!savedUrl || !remote) throw new Error("Could not save this photo. Try another image.");
      setAvatarUri(remote);
      // Refresh first, then re-apply avatar so a stale /me cannot wipe the new photo.
      await onSaved();
      patchUser({ avatar_url: savedUrl });
      setAvatarUri(mediaUrl(savedUrl, Date.now()));
      if (isPrivate) await loadTutor();
      setOk(t("profile.photo_updated"));
    } catch (e) {
      const msg = userMessageFromError(e, "Could not upload this photo. Try another image.");
      setError(msg || "Could not upload this photo. Try another image.");
    } finally {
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
          : t("role.parent");

  return (
    <View>
      <Eyebrow>{t("more.profile")}</Eyebrow>
      <Title>{t("profile.title")}</Title>
      {error ? <Text style={styles.err}>{error}</Text> : null}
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
        <Field label={t("auth.full_name")} value={fullName} onChangeText={setFullName} autoCapitalize="words" />
        <Field label={t("auth.email")} value={user?.email || ""} editable={false} />
        <Field
          label={t("profile.mobile")}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder={t("profile.mobile_ph")}
        />
        {isPrivate ? (
          <Field label={t("profile.city")} value={city} onChangeText={setCity} />
        ) : null}
        <Field
          label={t("profile.country")}
          value={country}
          onChangeText={setCountry}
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
                  {r === "teacher" ? t("role.teacher") : r === "student" ? t("role.student") : t("role.parent")}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </Card>

      {role === "teacher" && teacherSchools.length ? (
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

      {role !== "teacher" && schoolLinks.length ? (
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

      {isPrivate ? (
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
            <Field label={t("profile.display_name")} value={displayName} onChangeText={setDisplayName} />
            <Field label={t("profile.subjects")} value={subjects} onChangeText={setSubjects} />
            <Field label={t("profile.city")} value={city} onChangeText={setCity} />
            <Field label={t("profile.bio")} value={bio} onChangeText={setBio} multiline />
            <Field label={t("profile.rate")} value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
            <Field label={t("profile.currency")} value={currency} onChangeText={setCurrency} autoCapitalize="none" />
            <View style={[styles.row, { marginTop: 8 }]}>
              <Text style={styles.labelInline}>{t("profile.listed")}</Text>
              <Switch value={listed} onValueChange={setListed} trackColor={{ true: colors.brand, false: colors.line }} />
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
                  onChangeText={(v) => setBank((b) => ({ ...b, account_name: v }))}
                />
                <Field
                  label={t("profile.bank_name")}
                  value={bank.bank_name}
                  onChangeText={(v) => setBank((b) => ({ ...b, bank_name: v }))}
                />
                <Field
                  label={t("profile.sort_code")}
                  value={bank.sort_code}
                  onChangeText={(v) => setBank((b) => ({ ...b, sort_code: v }))}
                />
                <Field
                  label={t("profile.account_number")}
                  value={bank.account_number}
                  onChangeText={(v) => setBank((b) => ({ ...b, account_number: v }))}
                />
                <Field label={t("profile.iban")} value={bank.iban} onChangeText={(v) => setBank((b) => ({ ...b, iban: v }))} />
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
            <Pressable onPress={() => void uploadDoc()} style={styles.iconBtn} accessibilityLabel={t("profile.upload_doc")}>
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
        {onConnectSchool && !isPrivate ? (
          <Pressable onPress={onConnectSchool} style={styles.connectBtn}>
            <Link2 size={18} color={colors.brand} strokeWidth={2.2} />
            <Text style={styles.connectText}>{t("account.connect_school")}</Text>
          </Pressable>
        ) : null}
      </View>

      <Pressable onPress={confirmDelete} style={styles.deleteBtn} disabled={busy} accessibilityRole="button">
        <Trash2 size={16} color={colors.rose} strokeWidth={2} />
        <Text style={styles.deleteText}>{t("profile.delete_account")}</Text>
      </Pressable>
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

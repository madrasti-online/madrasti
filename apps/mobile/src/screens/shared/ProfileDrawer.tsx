/**
 * Account drawers — exact ports of the zip's `staffDrawer('profile')` (My profile), `staffDrawer('profileEdit')`
 * (Edit profile + `saveProfile()`), `contextSwitcher()` (students) and `accountDrawer()`.
 * Photo picking is the caller's job (`onChangePhoto`; zip `profilePhoto()` toasts "Photo updated" /
 * "Choose an image").
 */
import React, { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";

import { Button, Card, Field, SectionHead } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { CardList } from "./menu";
import { Btn, H2, KeyValueRow, Muted } from "./parts";
import { RoleOption } from "./RoleSwitcherDrawer";

export type StaffProfile = {
  name: string;
  email: string;
  phone: string;
  address: string;
  country: string;
  city: string;
  title: string;
  joined: string;
  initials: string;
};
export type StudentContext = { id: "school" | "tutor" | "self" | string; label: string; sub: string };

const defaultLabels = {
  drawerTitle: "My profile",
  accountSuffix: "account",
  changePhoto: "Change photo",
  editProfile: "Edit profile",
  fullName: "Full name",
  email: "Email",
  mobile: "Mobile",
  address: "Address",
  country: "Country",
  city: "City",
  role: "Role",
  memberSince: "Member since",
  learningContext: "Learning context",
  editTitle: "Edit profile",
  editSub: "Email can’t be changed",
  saveChanges: "Save changes",
  nameRequired: "Name is required",
};
export type ProfileLabels = Partial<typeof defaultLabels>;

/** Drawer title/subtitle for `profile`: "My profile" / "<Role> account". */
export function profileDrawerTitles(roleLabel: string, labels?: ProfileLabels) {
  const L = { ...defaultLabels, ...(labels || {}) };
  return { title: L.drawerTitle, subtitle: `${roleLabel} ${L.accountSuffix}` };
}

/** `contextSwitcher()` — "Learning context" `.section` head + `.stack` of `.role-option`s (students only). */
export function ContextSwitcher({
  contexts,
  current,
  onSelect,
  title = defaultLabels.learningContext,
}: {
  contexts: StudentContext[];
  current: string;
  onSelect: (id: string) => void;
  title?: string;
}) {
  return (
    <View>
      <View style={{ marginTop: 22 }}>
        <SectionHead title={title} />
      </View>
      <View style={{ gap: 10 }}>
        {contexts.map((c) => (
          <RoleOption
            key={c.id}
            title={c.label}
            sub={c.sub}
            icon={c.id === "self" ? "spark" : c.id === "tutor" ? "user" : "book"}
            tone={c.id === "self" ? "violet" : c.id === "tutor" ? "blue" : "brand"}
            active={current === c.id}
            onPress={() => onSelect(c.id)}
          />
        ))}
      </View>
    </View>
  );
}

/**
 * `profile` drawer body: `.profile-summary` (row, gap 14, mb 16; 72px dark avatar r16 22px or photo;
 * h2 + muted title + `.profile-actions` wrap gap 8 mt 10) then a `.card.pad` (14/16 in drawers) of
 * small-over-bold rows, then the student context switcher.
 */
export function ProfileDrawer({
  profile,
  roleLabel,
  photoUri,
  onChangePhoto,
  onEdit,
  contexts,
  contextId,
  onSelectContext,
  labels,
}: {
  profile: StaffProfile;
  roleLabel: string;
  photoUri?: string | null;
  onChangePhoto: () => void;
  onEdit: () => void;
  /** Students only. */
  contexts?: StudentContext[];
  contextId?: string;
  onSelectContext?: (id: string) => void;
  labels?: ProfileLabels;
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  const { colors } = useTheme();
  const rows: [string, string][] = [
    [L.fullName, profile.name],
    [L.email, profile.email],
    [L.mobile, profile.phone],
    [L.address, profile.address],
    [L.country, profile.country],
    [L.city, profile.city],
    [L.role, roleLabel],
    [L.memberSince, profile.joined],
  ];
  return (
    <View>
      <View style={styles.summary}>
        {photoUri ? (
          <Image source={{ uri: photoUri }} style={styles.avatar} accessibilityLabel="Profile photo" />
        ) : (
          <View style={[styles.avatar, { backgroundColor: colors.solid }]}>
            <Text style={[styles.avatarText, { color: colors.onSolid }]}>{profile.initials}</Text>
          </View>
        )}
        <View style={styles.details}>
          <H2>{profile.name}</H2>
          <Muted>{profile.title}</Muted>
          <View style={styles.actions}>
            <Btn icon="camera" gap={8} label={L.changePhoto} onPress={onChangePhoto} />
            <Btn variant="primary" label={L.editProfile} onPress={onEdit} />
          </View>
        </View>
      </View>
      <Card>
        {rows.map(([k, v], i) => (
          <KeyValueRow key={k} k={k} v={v} last={i === rows.length - 1} />
        ))}
      </Card>
      {contexts && contexts.length && onSelectContext ? (
        <ContextSwitcher contexts={contexts} current={contextId ?? contexts[0]!.id} onSelect={onSelectContext} title={L.learningContext} />
      ) : null}
    </View>
  );
}

export type ProfileEditValues = { name: string; phone: string; address: string; city: string; country: string };

/** `profileEdit` drawer body (title "Edit profile", sub "Email can’t be changed"). `onSave` = saveProfile. */
export function ProfileEditDrawer({
  profile,
  onSave,
  onChangePhoto,
  onToast,
  labels,
}: {
  profile: StaffProfile;
  onSave: (v: ProfileEditValues) => void;
  onChangePhoto: () => void;
  /** Validation message ("Name is required"). */
  onToast: (msg: string) => void;
  labels?: ProfileLabels;
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  const [v, setV] = useState<ProfileEditValues>({
    name: profile.name,
    phone: profile.phone,
    address: profile.address,
    city: profile.city,
    country: profile.country,
  });
  const set = (k: keyof ProfileEditValues) => (t: string) => setV((x) => ({ ...x, [k]: t }));
  return (
    <View>
      <Field label={L.email} value={profile.email} editable={false} />
      <Field label={L.fullName} value={v.name} onChangeText={set("name")} maxLength={120} />
      <Field label={L.mobile} value={v.phone} onChangeText={set("phone")} maxLength={120} keyboardType="phone-pad" />
      <Field label={L.address} value={v.address} onChangeText={set("address")} maxLength={120} />
      <Field label={L.city} value={v.city} onChangeText={set("city")} maxLength={120} />
      <Field label={L.country} value={v.country} onChangeText={set("country")} maxLength={120} />
      <Btn icon="camera" gap={8} full align="flex-start" label={L.changePhoto} onPress={onChangePhoto} />
      <Button
        label={L.saveChanges}
        onPress={() => {
          const t = (x: string) => x.trim();
          if (!t(v.name)) return onToast(L.nameRequired);
          onSave({ name: t(v.name), phone: t(v.phone), address: t(v.address), city: t(v.city), country: t(v.country) });
        }}
      />
    </View>
  );
}

/** `accountDrawer()` — three `cardList` rows. */
export function AccountDrawer({
  onPreferences,
  onNotifications,
  onPrivacy,
  labels,
}: {
  onPreferences?: () => void;
  onNotifications?: () => void;
  onPrivacy?: () => void;
  labels?: Partial<Record<"preferences" | "preferencesSub" | "notifications" | "notificationsSub" | "privacy" | "privacySub", string>>;
}) {
  const L = {
    preferences: "Preferences",
    preferencesSub: "Language, accessibility and appearance",
    notifications: "Notifications",
    notificationsSub: "Push and email preferences",
    privacy: "Privacy & security",
    privacySub: "Password, devices and data",
    ...(labels || {}),
  };
  return (
    <View>
      <CardList icon="settings" title={L.preferences} sub={L.preferencesSub} onPress={onPreferences} />
      <CardList tone="blue" icon="bell" title={L.notifications} sub={L.notificationsSub} onPress={onNotifications} />
      <CardList icon="shield" title={L.privacy} sub={L.privacySub} onPress={onPrivacy} last />
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 16 },
  avatar: { width: 72, height: 72, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 22, fontWeight: "800" },
  details: { flex: 1, minWidth: 0 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
});

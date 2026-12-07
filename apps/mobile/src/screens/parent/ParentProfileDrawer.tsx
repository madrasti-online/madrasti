/**
 * Parent · "My profile" drawer body — exact port of the zip's `staffDrawer('profile')` for the parent:
 * `.profile-summary` (72px dark avatar, name, title, Change photo / Edit profile) and a `.card.pad`
 * of label/value rows. (`contextSwitcher()` renders nothing for parents.)
 */
import React from "react";
import { Image, Text, View } from "react-native";

import { Card } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { Muted, PButton, pstyles } from "./parts";

export type ParentProfile = {
  name: string;
  email: string;
  phone: string;
  address: string;
  country: string;
  city: string;
  /** "Primary guardian" */
  title: string;
  /** "Sep 2024" */
  joined: string;
  initials: string;
  photoUri?: string | null;
};

export const parentProfileDrawerHead = { title: "My profile", subtitle: "Parent account" };

export type ParentProfileDrawerProps = {
  profile: ParentProfile;
  /** "Parent" (roleInfo label) */
  roleLabel: string;
  onChangePhoto: () => void;
  onEdit: () => void;
  labels?: Partial<Record<keyof typeof defaultLabels, string>>;
};

const defaultLabels = {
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
};

export function ParentProfileDrawer(p: ParentProfileDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const pr = p.profile;
  const rows: [string, string][] = [
    [L.fullName, pr.name],
    [L.email, pr.email],
    [L.mobile, pr.phone],
    [L.address, pr.address],
    [L.country, pr.country],
    [L.city, pr.city],
    [L.role, p.roleLabel],
    [L.memberSince, pr.joined],
  ];
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 16 }}>
        {pr.photoUri ? (
          <Image source={{ uri: pr.photoUri }} style={{ width: 72, height: 72, borderRadius: 16 }} />
        ) : (
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 16,
              backgroundColor: colors.solid,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: colors.onSolid, fontSize: 22, fontWeight: "800" }}>{pr.initials}</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[pstyles.h2, { color: colors.ink }]}>{pr.name}</Text>
          <Muted>{pr.title}</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            <PButton label={L.changePhoto} icon="camera" align="start" onPress={p.onChangePhoto} />
            <PButton label={L.editProfile} variant="primary" onPress={p.onEdit} />
          </View>
        </View>
      </View>
      <Card>
        {rows.map(([k, v], i) => (
          <View
            key={k}
            style={{
              paddingVertical: 12,
              borderBottomWidth: i === rows.length - 1 ? 0 : 1,
              borderBottomColor: colors.line,
            }}
          >
            <Text style={[pstyles.listSub, { color: colors.muted }]}>{k}</Text>
            <Text style={[pstyles.listTitle, { color: colors.ink }]}>{v}</Text>
          </View>
        ))}
      </Card>
    </View>
  );
}

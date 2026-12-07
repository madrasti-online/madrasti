/**
 * Parent · "Edit profile" drawer body — exact port of the zip's `staffDrawer('profileEdit')` +
 * `saveProfile()`: read-only Email, editable name / mobile / address / city / country,
 * full-width "Change photo", gradient "Save changes". An empty name toasts "Name is required".
 */
import React, { useState } from "react";
import { View } from "react-native";

import { Button } from "../../components/ui";
import type { ParentProfile } from "./ParentProfileDrawer";
import { PButton, PField } from "./parts";

export const parentProfileEditDrawerHead = { title: "Edit profile", subtitle: "Email can’t be changed" };

export type ParentProfileEdit = Pick<ParentProfile, "name" | "phone" | "address" | "city" | "country">;

export type ParentProfileEditDrawerProps = {
  profile: ParentProfile;
  onChangePhoto: () => void;
  onSave: (next: ParentProfileEdit) => void;
  /** Validation message (the zip toasts it). */
  onInvalid: (message: string) => void;
  labels?: Partial<Record<keyof typeof defaultLabels, string>>;
};

const defaultLabels = {
  email: "Email",
  fullName: "Full name",
  mobile: "Mobile",
  address: "Address",
  city: "City",
  country: "Country",
  changePhoto: "Change photo",
  save: "Save changes",
  nameRequired: "Name is required",
};

export function ParentProfileEditDrawer(p: ParentProfileEditDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [f, setF] = useState<ParentProfileEdit>({
    name: p.profile.name,
    phone: p.profile.phone,
    address: p.profile.address,
    city: p.profile.city,
    country: p.profile.country,
  });
  const set = (k: keyof ParentProfileEdit) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const save = () => {
    const next = {
      name: f.name.trim(),
      phone: f.phone.trim(),
      address: f.address.trim(),
      city: f.city.trim(),
      country: f.country.trim(),
    };
    if (!next.name) return p.onInvalid(L.nameRequired);
    p.onSave(next);
  };
  return (
    <View>
      <PField label={L.email} value={p.profile.email} editable={false} />
      <PField label={L.fullName} value={f.name} onChangeText={set("name")} maxLength={120} />
      <PField label={L.mobile} value={f.phone} onChangeText={set("phone")} maxLength={120} keyboardType="phone-pad" />
      <PField label={L.address} value={f.address} onChangeText={set("address")} maxLength={120} />
      <PField label={L.city} value={f.city} onChangeText={set("city")} maxLength={120} />
      <PField label={L.country} value={f.country} onChangeText={set("country")} maxLength={120} />
      <PButton label={L.changePhoto} icon="camera" full align="start" onPress={p.onChangePhoto} />
      <Button label={L.save} onPress={save} />
    </View>
  );
}

import { Check, Upload, X } from "lucide-react-native";
import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "../theme/colors";
import { Drawer } from "./Drawer";

const TEAL = "#11818F";

export type BgId = "none" | "mosque" | "library" | "classroom" | "custom";

const OPTIONS: { id: BgId; label: string; source?: number }[] = [
  { id: "none", label: "None" },
  { id: "mosque", label: "Mosque", source: require("../../assets/backgrounds/bg-mosque.jpg") },
  { id: "library", label: "Library", source: require("../../assets/backgrounds/bg-library.jpg") },
  { id: "classroom", label: "Classroom", source: require("../../assets/backgrounds/bg-classroom.jpg") },
];

export function LiveClassBackgroundSheet({
  open,
  value,
  onClose,
  onChange,
  onUpload,
}: {
  open: boolean;
  value: BgId;
  onClose: () => void;
  onChange: (id: BgId) => void;
  onUpload?: () => void;
}) {
  return (
    <Drawer open={open} onClose={onClose} title="Change background">
      <View style={styles.grid}>
        {OPTIONS.map((opt) => {
          const on = value === opt.id;
          return (
            <Pressable
              key={opt.id}
              style={[styles.cell, on && styles.cellOn]}
              onPress={() => {
                onChange(opt.id);
                onClose();
              }}
            >
              {opt.source ? (
                <Image source={opt.source} style={styles.thumb} />
              ) : (
                <View style={styles.none}>
                  <X size={22} color={colors.muted} />
                </View>
              )}
              {on ? (
                <View style={styles.check}>
                  <Check size={12} color="#fff" strokeWidth={3} />
                </View>
              ) : null}
              <Text style={styles.label}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        style={styles.upload}
        onPress={() => {
          onUpload?.();
          onClose();
        }}
      >
        <Upload size={18} color={TEAL} />
        <View style={{ flex: 1 }}>
          <Text style={styles.uploadTitle}>Upload photo</Text>
          <Text style={styles.uploadSub}>Use your own image as a background</Text>
        </View>
      </Pressable>
    </Drawer>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  cell: {
    width: "47%",
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.panel,
  },
  cellOn: { borderColor: TEAL },
  thumb: { width: "100%", height: 88 },
  none: {
    height: 88,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bgDeep,
  },
  check: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: TEAL,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: "700",
    color: colors.ink,
  },
  upload: {
    marginTop: 16,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: TEAL,
    borderRadius: 14,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.brandSoft,
  },
  uploadTitle: { fontWeight: "700", color: TEAL, fontSize: 14 },
  uploadSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
});

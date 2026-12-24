import React, { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { useI18n } from "../i18n";
import { useTheme } from "../theme/ThemeContext";
import { Button, Field } from "./ui";
import { Icon } from "./icons/Icon";

export type LearningMode = "school" | "self_study" | "tutor";

export type HeaderKid = {
  id: number;
  name: string;
  hasPin: boolean;
};

type Props = {
  modes: LearningMode[];
  mode: LearningMode | null;
  onMode: (mode: LearningMode) => void;
  kids: HeaderKid[];
  onKidPin: (kid: HeaderKid, pin: string) => Promise<void>;
};

const MODE_KEY: Record<LearningMode, string> = {
  school: "parent.mode_school",
  self_study: "parent.mode_self",
  tutor: "parent.mode_tutor",
};

export function ParentHeaderTools({ modes, mode, onMode, kids, onKidPin }: Props) {
  const { t, isRtl } = useI18n();
  const { colors } = useTheme();
  const [menu, setMenu] = useState<"mode" | "kids" | null>(null);
  const [kid, setKid] = useState<HeaderKid | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const showMode = modes.length > 1;
  const showKids = kids.length > 0;
  if (!showMode && !showKids) return null;

  const close = () => {
    setMenu(null);
    setKid(null);
    setPin("");
    setError("");
  };

  const submitPin = async () => {
    if (!kid) return;
    setBusy(true);
    setError("");
    try {
      await onKidPin(kid, pin);
      close();
    } catch (err) {
      setError(userMessageFromError(err, t("parent.pin_wrong")) || t("parent.pin_wrong"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {showMode ? (
        <Pressable
          onPress={() => setMenu("mode")}
          style={[styles.iconBtn, { borderColor: colors.line, backgroundColor: colors.panel }]}
          accessibilityRole="button"
          accessibilityLabel={t("parent.learning_mode")}
        >
          <Icon name="book" size={18} color={colors.ink} strokeWidth={1.9} />
        </Pressable>
      ) : null}
      {showKids ? (
        <Pressable
          onPress={() => setMenu("kids")}
          style={[styles.iconBtn, { borderColor: colors.line, backgroundColor: colors.panel }]}
          accessibilityRole="button"
          accessibilityLabel={t("parent.kids")}
        >
          <Icon name="people" size={18} color={colors.ink} strokeWidth={1.9} />
        </Pressable>
      ) : null}
      <Modal visible={menu !== null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close}>
          <Pressable
            style={[
              styles.menu,
              { backgroundColor: colors.panel, borderColor: colors.line },
              isRtl ? styles.menuRtl : styles.menuLtr,
            ]}
            onPress={() => undefined}
          >
            {menu === "mode" ? (
              <>
                <Text style={[styles.title, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>
                  {t("parent.learning_mode")}
                </Text>
                {modes.map((item) => (
                  <Pressable
                    key={item}
                    onPress={() => {
                      onMode(item);
                      close();
                    }}
                    style={[styles.row, mode === item && { backgroundColor: colors.brandSoft }]}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.rowText, { color: colors.ink, textAlign: "center" }]}>{t(MODE_KEY[item])}</Text>
                  </Pressable>
                ))}
              </>
            ) : null}
            {menu === "kids" && !kid ? (
              <>
                <Text style={[styles.title, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>
                  {t("parent.kids")}
                </Text>
                {kids.map((row) => (
                  <Pressable
                    key={row.id}
                    onPress={() => {
                      setKid(row);
                      setPin("");
                      setError(row.hasPin ? "" : t("parent.kid_pin_missing"));
                    }}
                    style={[styles.row, isRtl && styles.rowRtl]}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.rowText, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>{row.name}</Text>
                  </Pressable>
                ))}
              </>
            ) : null}
            {menu === "kids" && kid ? (
              <>
                <Text style={[styles.title, { color: colors.ink, textAlign: isRtl ? "right" : "left" }]}>{kid.name}</Text>
                <Field
                  label={t("parent.kid_pin")}
                  value={pin}
                  onChangeText={(value) => setPin(value.replace(/\D/g, "").slice(0, 4))}
                  secureTextEntry
                  keyboardType="number-pad"
                />
                {error ? <Text style={{ color: colors.rose, textAlign: isRtl ? "right" : "left" }}>{error}</Text> : null}
                <Button label={t("parent.open_kid")} loading={busy} disabled={!kid.hasPin || pin.length !== 4} onPress={() => void submitPin()} />
                <Button label={t("common.cancel")} variant="secondary" onPress={close} />
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  backdrop: { flex: 1, backgroundColor: "rgba(18,51,58,0.28)", paddingTop: 64, paddingHorizontal: 16 },
  menu: {
    width: 240,
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  menuLtr: { alignSelf: "flex-end" },
  menuRtl: { alignSelf: "flex-start" },
  title: { fontSize: 14, fontWeight: "800", marginBottom: 4 },
  row: { minHeight: 44, borderRadius: 12, justifyContent: "center", paddingHorizontal: 10 },
  rowRtl: { alignItems: "flex-end" },
  rowText: { fontSize: 14, fontWeight: "700", alignSelf: "stretch" },
});

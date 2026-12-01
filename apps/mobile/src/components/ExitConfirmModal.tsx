import { LogOut } from "lucide-react-native";
import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { useI18n } from "../i18n";
import { colors } from "../theme/colors";
import { radius } from "../theme/spacing";

type Props = {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ExitConfirmModal({ open, onCancel, onConfirm }: Props) {
  const { t } = useI18n();

  return (
    <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <LogOut size={28} color={colors.brand} strokeWidth={2} />
          </View>
          <Text style={styles.title}>{t("exit.title")}</Text>
          <Text style={styles.body}>{t("exit.body")}</Text>
          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              style={({ pressed }) => [styles.btn, styles.btnNo, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.btnNoText}>{t("exit.no")}</Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              style={({ pressed }) => [styles.btn, styles.btnYes, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.btnYesText}>{t("exit.yes")}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(26, 53, 63, 0.48)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  card: {
    width: "100%",
    maxWidth: 340,
    backgroundColor: colors.panel,
    borderRadius: radius.xxl,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 18,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.ink,
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: colors.ink,
    textAlign: "center",
  },
  body: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    textAlign: "center",
    paddingHorizontal: 6,
  },
  actions: {
    marginTop: 22,
    flexDirection: "row",
    gap: 10,
    width: "100%",
  },
  btn: {
    flex: 1,
    height: 48,
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  btnNo: {
    backgroundColor: colors.bgDeep,
    borderWidth: 1,
    borderColor: colors.line,
  },
  btnYes: {
    backgroundColor: colors.brand,
  },
  btnNoText: {
    fontWeight: "700",
    fontSize: 15,
    color: colors.ink,
  },
  btnYesText: {
    fontWeight: "700",
    fontSize: 15,
    color: colors.onBrand,
  },
  pressed: { opacity: 0.88, transform: [{ scale: 0.98 }] },
});

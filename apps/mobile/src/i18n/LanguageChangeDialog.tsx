import React, { useRef } from "react";
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../theme/ThemeContext";

export function LanguageChangeDialog({ title, message, cancel, confirm, onCancel, onConfirm }: {
  title: string;
  message: string;
  cancel: string;
  confirm: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { colors } = useTheme();
  const heading = useRef<React.ComponentRef<typeof Text>>(null);
  return (
    <Modal
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      onShow={() => {
        if (heading.current) AccessibilityInfo.sendAccessibilityEvent?.(heading.current, "focus");
      }}
    >
      <View style={styles.overlay}>
        <ScrollView
          style={[styles.card, { backgroundColor: colors.panel }]}
          contentContainerStyle={styles.content}
          accessibilityViewIsModal
          onAccessibilityEscape={onCancel}
        >
          <Text ref={heading} accessible accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{title}</Text>
          <Text style={{ color: colors.ink, fontSize: 16 }}>{message}</Text>
          <Pressable accessibilityRole="button" onPress={onConfirm} style={[styles.action, { backgroundColor: colors.solid }]}>
            <Text style={[styles.label, { color: colors.onSolid }]}>{confirm}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onCancel} style={[styles.action, { backgroundColor: colors.bgDeep }]}>
            <Text style={[styles.label, { color: colors.ink }]}>{cancel}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", alignItems: "center", padding: 24 },
  card: { width: "100%", maxWidth: 420, maxHeight: "90%", flexGrow: 0, borderRadius: 24, overflow: "hidden" },
  content: { padding: 24, gap: 12 },
  title: { fontSize: 21, fontWeight: "700" },
  action: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderRadius: 16 },
  label: { fontSize: 16, fontWeight: "700", textAlign: "center" },
});

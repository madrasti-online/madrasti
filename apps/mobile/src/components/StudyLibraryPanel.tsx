import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../theme/ThemeContext";
import { Card, Chip, Eyebrow, Title } from "./ui";

/**
 * Run 01 mobile surface for Interactive Learning / Arabic library.
 * Homework and Quran open inside the app (Homework + Quran tabs) — not the browser.
 */
export function StudyLibraryPanel() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  return (
    <View style={styles.wrap}>
      <Card style={styles.card}>
        <Eyebrow>Interactive Learning</Eyebrow>
        <Title>Inside the app</Title>
        <Text style={styles.text}>
          Students open class homework and Quran from the bottom tabs. Tap any Quran word to hear it —
          no browser required.
        </Text>
        <Text style={styles.text}>
          Platform: {Platform.OS} · Published school library items appear when your school assigns them.
        </Text>
        <View style={styles.chips}>
          {["Homework tab", "Quran tab", "Word sync", "Submit in app"].map((c) => (
            <Chip key={c}>{c}</Chip>
          ))}
        </View>
        <Text style={styles.muted}>
          Tip: use Homework for class + interactive tasks, and Quran for school assignments and personal
          memorisation sessions.
        </Text>
      </Card>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    wrap: { paddingVertical: 4, gap: 12 },
    card: { gap: 10 },
    text: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    muted: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  });
}

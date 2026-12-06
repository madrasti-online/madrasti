import * as Linking from "expo-linking";
import React, { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../theme/ThemeContext";
import { Button, Card, Chip, Eyebrow, Title } from "./ui";

const HUB = "https://madrasti.online";

/**
 * Run 01 mobile surface for Interactive Learning / Arabic library.
 * Opens hub draft previews in the system browser (native player is a follow-up pass).
 */
export function StudyLibraryPanel() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [note] = useState(
    "Run 01: import 50 drafts in studio; school app sees only published+distributed items.",
  );

  const open = async (path: string) => {
    const url = path.startsWith("http") ? path : `${HUB}${path}`;
    await Linking.openURL(url);
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Card style={styles.card}>
        <Eyebrow>Interactive Learning</Eyebrow>
        <Title>Arabic library (Run 01)</Title>
        <Text style={styles.text}>{note}</Text>
        <Text style={styles.text}>
          Platform: {Platform.OS} · Filters supported in studio: age, level, category, unit, topic, skills,
          objectives, difficulty, content/interaction type, curriculum ref, duration, audio.
        </Text>
        <View style={styles.chips}>
          {["level", "category", "unit", "audio", "duration"].map((c) => (
            <Chip key={c}>{c}</Chip>
          ))}
        </View>
        <View style={styles.actions}>
          <Button label="Open homework" onPress={() => void open("/study/homework")} />
          <Button label="School library (web)" onPress={() => void open("/dashboard/ilLibrary")} />
        </View>
        <Text style={styles.muted}>
          Illustration/audio validation on device: open a published lesson preview and confirm images use
          object-fit contain and speaker buttons only when approved audio exists.
        </Text>
      </Card>
      <Pressable onPress={() => void open("/study/creation/arabic-library")}>
        <Text style={styles.link}>Studio Arabic library (allowlisted accounts)</Text>
      </Pressable>
    </ScrollView>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    wrap: { paddingVertical: 4, gap: 12 },
    card: { gap: 10 },
    text: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    muted: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    actions: { gap: 8, marginTop: 8 },
    link: { color: colors.brand, fontSize: 14, textAlign: "center", marginTop: 8 },
  });
}

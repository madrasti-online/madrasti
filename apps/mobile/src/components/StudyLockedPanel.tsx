import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "../theme/colors";
import { Card, Eyebrow, Title } from "./ui";

/**
 * Kept for reference — Arabic lessons now open via ArabicLessonPlayer
 * (Self Study + Homework). Do not invent game surfaces here.
 */
export function StudyLockedPanel() {
  return (
    <Card style={styles.card}>
      <Eyebrow>Arabic</Eyebrow>
      <Title>Lesson reader</Title>
      <View style={styles.body}>
        <Text style={styles.text}>
          Open Arabic from Self Study or Homework. Pages and approved audio play in the app. There are no
          separate games — only lesson reading and homework tasks.
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  body: { marginTop: 4 },
  text: { color: colors.muted, fontSize: 14, lineHeight: 20 },
});

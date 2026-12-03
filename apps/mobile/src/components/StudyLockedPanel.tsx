import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "../theme/colors";
import { Card, Eyebrow, Title } from "./ui";

/**
 * Interactive Learning (/study) mobile player — locked follow-up.
 * Hub player + API ship first; wire this panel into student tabs only after
 * flag stages + budget approval. Do not expose in nav until then.
 */
export function StudyLockedPanel() {
  return (
    <Card style={styles.card}>
      <Eyebrow>Interactive Learning</Eyebrow>
      <Title>Study player (mobile)</Title>
      <View style={styles.body}>
        <Text style={styles.text}>
          Mobile lesson player is a mandatory follow-up before public launch. Hub
          `/study` studio and H5P player must stay verified first; this surface stays
          dark until explicitly enabled.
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

import React from "react";
import { Linking, StyleSheet, Text, View } from "react-native";

import { Button, Card, Eyebrow, Title } from "./ui";
import { colors } from "../theme/colors";

const HUB_URL = "https://madrasti.online/dashboard";

/**
 * School admin / manager / accountant / assistant do not have a full phone shell yet.
 * Show an honest redirect instead of dumping them into the parent Connect-school loop.
 */
export function StaffWebPortal({
  membershipLabel,
}: {
  membershipLabel?: string | null;
}) {
  return (
    <View style={styles.wrap}>
      <Eyebrow>School staff</Eyebrow>
      <View style={{ marginTop: 6 }}>
        <Title>Use the web portal</Title>
      </View>
      <Text style={styles.body}>
        {membershipLabel
          ? `Your account is ${membershipLabel}. `
          : "Your account is school staff. "}
        Attendance tools, fees, leave approvals, and staff settings run on the school website — not in this app yet.
      </Text>
      <Card style={styles.card}>
        <Text style={styles.cardTitle}>Open Madrasti on the web</Text>
        <Text style={styles.cardBody}>Sign in with the same email on a browser to manage your school.</Text>
        <View style={{ marginTop: 12 }}>
          <Button
            label="Open web portal"
            onPress={() => {
              void Linking.openURL(HUB_URL);
            }}
          />
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 4, paddingTop: 8 },
  body: { marginTop: 10, color: colors.muted, fontSize: 15, lineHeight: 22 },
  card: { marginTop: 18, padding: 16 },
  cardTitle: { color: colors.ink, fontWeight: "700", fontSize: 16 },
  cardBody: { marginTop: 6, color: colors.muted, fontSize: 14, lineHeight: 20 },
});

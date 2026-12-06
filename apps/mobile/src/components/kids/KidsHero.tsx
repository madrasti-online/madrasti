import React from "react";
import { Image, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { useKidsTheme } from "../../theme/KidsThemeContext";
import { LinearGradient } from "../LinearGradient";

export function KidsHero({
  title,
  subtitle,
  chips,
  initials,
  avatarUri,
  children,
}: {
  title: string;
  subtitle?: string;
  chips?: string[];
  initials?: string;
  avatarUri?: string | null;
  children?: React.ReactNode;
}) {
  const { enabled, theme, starCount } = useKidsTheme();
  const { width } = useWindowDimensions();
  const tablet = width >= 700;

  if (!enabled) return null;

  const stars =
    theme.showStars && starCount > 0
      ? "★".repeat(Math.min(5, Math.max(1, starCount)))
      : null;

  return (
    <LinearGradient
      colors={[theme.hero0, theme.hero1, theme.hero2]}
      style={[styles.wrap, tablet && styles.wrapTablet, { borderBottomLeftRadius: theme.radiusCard + 8, borderBottomRightRadius: theme.radiusCard + 8 }]}
    >
      <View style={styles.inner}>
        <View
          style={[
            styles.avatar,
            {
              borderRadius: theme.radiusAvatar,
              width: tablet ? 72 : 64,
              height: tablet ? 72 : 64,
              backgroundColor: theme.navOn,
              overflow: "hidden",
            },
          ]}
        >
          {avatarUri ? (
            <Image
              source={{ uri: avatarUri }}
              style={{ width: "100%", height: "100%" }}
            />
          ) : (
            <Text style={[styles.avatarText, { color: theme.hero0 }]}>
              {(initials || title).slice(0, 2).toUpperCase()}
            </Text>
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.title, tablet && styles.titleTablet]} numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
          {stars ? <Text style={styles.stars}>{stars}</Text> : null}
        </View>
      </View>
      {chips?.length ? (
        <View style={styles.chips}>
          {chips.map((c) => (
            <View key={c} style={styles.chip}>
              <Text style={styles.chipText}>{c}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {children}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: -4,
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 20,
    overflow: "hidden",
  },
  wrapTablet: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 24 },
  inner: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.55)",
  },
  avatarText: { fontSize: 18, fontWeight: "800" },
  title: { color: "#fff", fontSize: 22, fontWeight: "900", lineHeight: 26 },
  titleTablet: { fontSize: 26, lineHeight: 30 },
  sub: { color: "rgba(255,255,255,0.92)", fontSize: 12, marginTop: 4 },
  stars: { color: "#E5B445", fontSize: 14, letterSpacing: 2, marginTop: 6, fontWeight: "900" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  chip: {
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: { color: "#fff", fontSize: 10, fontWeight: "800" },
});

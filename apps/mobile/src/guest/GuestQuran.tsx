import { BadgeCheck, Sparkles } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";

const VERSES = [
  "قُلْ هُوَ اللَّهُ أَحَدٌ",
  "اللَّهُ الصَّمَدُ",
  "لَمْ يَلِدْ وَلَمْ يُولَدْ",
  "وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ",
];

export function GuestQuran() {
  const { t } = useI18n();
  const [index, setIndex] = useState(0);
  const done = index >= VERSES.length;

  return (
    <View style={styles.wrap}>
      <View style={styles.banner}>
        <View style={styles.pill}>
          <Sparkles size={12} color={lightTokens.good} />
          <Text style={styles.pillText}>{t("guest.trial")}</Text>
        </View>
        <Text style={styles.surah}>{t("guest.ikhlas")}</Text>
        <Text style={styles.sub}>{t("guest.ikhlas_sub")}</Text>
      </View>

      {!done ? (
        <View style={styles.block}>
          <Text style={styles.progress}>{t("guest.verse")} {index + 1} {t("guest.of")} {VERSES.length}</Text>
          <View style={styles.bars}>
            {VERSES.map((_, i) => (
              <View key={i} style={[styles.bar, i <= index && styles.barOn]} />
            ))}
          </View>
          <View style={styles.verseCard}>
            <Text style={styles.verse}>{VERSES[index]}</Text>
            <Text style={styles.hint}>{t("guest.read_repeat")}</Text>
          </View>
          <Pressable onPress={() => setIndex(index + 1)} style={styles.next}>
            <Text style={styles.nextText}>{index === VERSES.length - 1 ? t("guest.finish") : t("guest.next")}</Text>
          </Pressable>
          {index > 0 ? (
            <Pressable onPress={() => setIndex(index - 1)} style={styles.back}>
              <Text style={styles.backText}>{t("guest.back")}</Text>
            </Pressable>
          ) : null}
          <Text style={styles.score}>{t("guest.not_scored")}</Text>
        </View>
      ) : (
        <View style={styles.done}>
          <BadgeCheck size={42} color={lightTokens.good} />
          <Text style={styles.doneTitle}>{t("guest.session_done")}</Text>
          <Text style={styles.doneBody}>{t("guest.session_body")}</Text>
          <Text style={styles.doneCount}>{t("guest.four_of_four")}</Text>
          <Pressable onPress={() => setIndex(0)} style={styles.back}>
            <Text style={styles.backText}>{t("guest.review_again")}</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/(auth)/register")} style={styles.next}>
            <Text style={styles.nextText}>{t("guest.register_quran")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  banner: { borderRadius: 26, backgroundColor: lightTokens.goodSoft, padding: 16, gap: 6 },
  pill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: lightTokens.panel, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { color: lightTokens.good, fontSize: 11, fontWeight: "700" },
  surah: { fontSize: 26, fontWeight: "700", color: lightTokens.ink, fontFamily: "IBMPlexSansArabic_700Bold" },
  sub: { color: lightTokens.good, fontSize: 12, lineHeight: 18 },
  block: { gap: 10 },
  progress: { fontWeight: "700", color: lightTokens.muted, fontSize: 12 },
  bars: { flexDirection: "row", gap: 6 },
  bar: { flex: 1, height: 6, borderRadius: 99, backgroundColor: lightTokens.line },
  barOn: { backgroundColor: lightTokens.good },
  verseCard: { borderRadius: 28, backgroundColor: lightTokens.brand, paddingVertical: 28, paddingHorizontal: 16, alignItems: "center", gap: 12 },
  verse: { color: "#fff", fontSize: 28, lineHeight: 48, textAlign: "center", fontFamily: "IBMPlexSansArabic_700Bold", writingDirection: "rtl" },
  hint: { color: "rgba(255,255,255,0.8)", fontSize: 12 },
  next: { backgroundColor: lightTokens.brand, borderRadius: 18, paddingVertical: 14, alignItems: "center" },
  nextText: { color: "#fff", fontWeight: "800" },
  back: { borderRadius: 18, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingVertical: 12, alignItems: "center" },
  backText: { color: lightTokens.ink, fontWeight: "700" },
  score: { textAlign: "center", color: lightTokens.muted, fontSize: 11, lineHeight: 16 },
  done: { alignItems: "center", gap: 10, paddingTop: 12 },
  doneTitle: { fontSize: 24, fontWeight: "700", color: lightTokens.ink },
  doneBody: { textAlign: "center", color: lightTokens.muted, lineHeight: 20 },
  doneCount: { backgroundColor: lightTokens.goodSoft, color: lightTokens.good, fontWeight: "800", borderRadius: 999, overflow: "hidden", paddingHorizontal: 12, paddingVertical: 6 },
});

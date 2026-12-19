import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HUB_QURAN_BASE, quranApi } from "../../src/api/quran";
import type { Href } from "expo-router";
import { userMessageFromError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { colors } from "../../src/theme/colors";

export default function QuranScreen() {
  const insets = useSafeAreaInsets();
  const { accessToken } = useAuth();
  const [error, setError] = useState("");
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [homework, setHomework] = useState<Array<Record<string, unknown>>>([]);
  const [children, setChildren] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    void (async () => {
      try {
        const st = await quranApi.meStatus().catch(() => null);
        setStatus(st);
        const hw = await quranApi.studentHomework().catch(() => ({ assignments: [] }));
        setHomework(hw.assignments || []);
        const kids = await quranApi.parentChildren().catch(() => ({ children: [] }));
        setChildren(kids.children || []);
      } catch (e) {
        setError(userMessageFromError(e, "Could not load Quran data"));
      }
    })();
  }, []);

  /** base: study = /study/quran… · dash = /dashboard/quran (personal talqeen player) */
  const openHub = (path = "", base: "study" | "dash" = "study") => {
    router.push({
      pathname: "/quran-webview",
      params: {
        path: path || "",
        base,
        token: accessToken || "",
      },
    });
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24, paddingHorizontal: 16 }}
    >
      <Text style={styles.title}>القرآن / Quran</Text>
      <Text style={styles.sub}>Native lists · player opens in secure in-app WebView</Text>
      {error ? <Text style={styles.err}>{error}</Text> : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Open memorisation</Text>
        <Pressable style={styles.btn} onPress={() => openHub("", "dash")}>
          <Text style={styles.btnText}>Study home (talqeen Repeat)</Text>
        </Pressable>
        <Pressable style={styles.btnOutline} onPress={() => openHub("", "dash")}>
          <Text style={styles.btnOutlineText}>Personal plan / today</Text>
        </Pressable>
        <Pressable style={styles.btnOutline} onPress={() => openHub("/homework", "study")}>
          <Text style={styles.btnOutlineText}>School homework (WebView)</Text>
        </Pressable>
        <Pressable style={styles.btnOutline} onPress={() => router.push("/recitation" as Href)}>
          <Text style={styles.btnOutlineText}>Send recitation</Text>
        </Pressable>
      </View>

      {status?.programme ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Programme</Text>
          <Text style={styles.meta}>
            {String((status.programme as Record<string, unknown>).status)} ·{" "}
            {String((status.programme as Record<string, unknown>).goal_kind)}
          </Text>
        </View>
      ) : null}

      {homework.length ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>School homework ({homework.length})</Text>
          {homework.slice(0, 8).map((a) => (
            <Pressable
              key={String(a.id)}
              style={styles.row}
              onPress={() => openHub(`/homework/${a.id}`, "study")}
            >
              <Text style={styles.rowTitle}>{String(a.title)}</Text>
              <Text style={[styles.meta, { writingDirection: "ltr" }]}>
                {String(a.chapter_number)}:{String(a.ayah_from)}–{String(a.ayah_to)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {children.length ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Children (parent read-only)</Text>
          {children.map((c) => (
            <View key={String(c.student_id)} style={styles.row}>
              <Text style={styles.rowTitle}>{String(c.full_name)}</Text>
              <Text style={styles.meta}>
                open {String(c.open_homework)} · overdue {String(c.overdue_homework)} · revision{" "}
                {String(c.revision_due)}
              </Text>
            </View>
          ))}
          <Text style={[styles.meta, { marginTop: 8 }]}>
            Hub: {HUB_QURAN_BASE.replace("/study/quran", "/dashboard/quranParent")}
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  title: { fontSize: 24, fontWeight: "800", color: colors.ink },
  sub: { marginTop: 4, marginBottom: 16, color: colors.muted, fontSize: 13 },
  err: { color: colors.rose, marginBottom: 12 },
  card: {
    backgroundColor: colors.panel,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  cardTitle: { fontWeight: "700", marginBottom: 10, color: colors.ink },
  btn: {
    backgroundColor: colors.brand,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 8,
  },
  btnText: { color: "#fff", fontWeight: "700" },
  btnOutline: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 8,
  },
  btnOutlineText: { color: colors.ink, fontWeight: "600" },
  row: { paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  rowTitle: { fontWeight: "600", color: colors.ink },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
});

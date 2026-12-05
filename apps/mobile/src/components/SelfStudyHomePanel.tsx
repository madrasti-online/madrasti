import React, { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { api } from "../api/client";
import { getApiBaseUrl } from "../api/config";
import { useTheme } from "../theme/ThemeContext";

type ContextsResponse = {
  contexts: Array<{
    kind: string;
    role?: string;
    display_name?: string;
    entitlements?: { has_active_subscription?: boolean; arabic_access?: boolean; quran_access?: boolean };
  }>;
};

type MeResponse = {
  learner: { id: number; display_name: string } | null;
  entitlements: {
    has_active_subscription?: boolean;
    arabic_access?: boolean;
    quran_access?: boolean;
  } | null;
};

type TabId = "home" | "learn" | "practice" | "progress" | "account";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "home", label: "Home" },
  { id: "learn", label: "Learn" },
  { id: "practice", label: "Practice" },
  { id: "progress", label: "Progress" },
  { id: "account", label: "Account" },
];

function hubBase(): string {
  return getApiBaseUrl().includes("127.0.0.1") || getApiBaseUrl().includes("localhost")
    ? "http://127.0.0.1:5173"
    : "https://madrasti.online";
}

export function SelfStudyHomePanel() {
  const { colors } = useTheme();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [contexts, setContexts] = useState<ContextsResponse["contexts"]>([]);
  const [tab, setTab] = useState<TabId>("home");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [ctx, mine] = await Promise.all([
          api<ContextsResponse>("/modules/self_study/contexts"),
          api<MeResponse>("/modules/self_study/learners/me"),
        ]);
        if (cancelled) return;
        setContexts(ctx.contexts || []);
        setMe(mine);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Unavailable");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.pad}>
        <Text style={[styles.title, { color: colors.text }]}>Self Study</Text>
        <Text style={{ color: colors.muted, marginTop: 8 }}>Self Study is disabled or unavailable.</Text>
      </View>
    );
  }

  const school = contexts.filter((c) => c.kind === "school");
  const ss = contexts.filter((c) => c.kind === "self_study");
  const subscribed = Boolean(me?.entitlements?.has_active_subscription);
  const learner = me?.learner;

  return (
    <View style={styles.pad}>
      <Text style={[styles.title, { color: colors.text }]}>Self Study</Text>
      <Text style={{ color: colors.muted, marginTop: 6 }}>
        School and personal learning stay separated. Switch context when both are available.
      </Text>

      <View style={styles.tabs}>
        {TABS.map((t) => {
          const on = tab === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[styles.tab, on && { backgroundColor: colors.brand }]}
            >
              <Text style={[styles.tabLabel, { color: on ? "#fff" : colors.muted }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {tab === "home" ? (
        <View>
          {school.length > 0 || ss.length > 0 ? (
            <View style={[styles.card, { borderColor: colors.border }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Learning contexts</Text>
              {school.map((c, i) => (
                <Text key={`s-${i}`} style={{ color: colors.muted, marginTop: 4 }}>
                  School · {String(c.role)}
                </Text>
              ))}
              {ss.map((c, i) => (
                <Text key={`ss-${i}`} style={{ color: colors.muted, marginTop: 4 }}>
                  Self Study · {c.display_name || c.role}
                </Text>
              ))}
            </View>
          ) : null}

          {!learner ? (
            <View style={[styles.card, { borderColor: colors.border }]}>
              <Text style={{ color: colors.muted }}>No Self Study learner profile yet.</Text>
              <Pressable
                style={[styles.cta, { backgroundColor: colors.brand }]}
                onPress={() => void Linking.openURL(`${hubBase()}/self-study/assessment`)}
              >
                <Text style={styles.ctaText}>Free Assessment</Text>
              </Pressable>
            </View>
          ) : !subscribed ? (
            <View style={[styles.card, { borderColor: colors.border }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>{learner.display_name}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                No active subscription. Plans are shown after assessment; live checkout stays disabled until approval.
              </Text>
              <Text style={{ color: colors.muted, marginTop: 8 }}>Continue Learning · Today&apos;s session · Daily goal</Text>
            </View>
          ) : (
            <View style={[styles.card, { borderColor: colors.border }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Continue Learning</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                Today&apos;s scheduled session and daily goal sync from the web study home.
              </Text>
              <Pressable
                style={[styles.cta, { backgroundColor: colors.brand }]}
                onPress={() => void Linking.openURL(`${hubBase()}/study/`)}
              >
                <Text style={styles.ctaText}>Open study home</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}

      {tab === "learn" ? (
        <View style={[styles.card, { borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Learn</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Arabic and Quran cards reuse the approved web lesson engine. Interactive player opens in study home.
          </Text>
          <Pressable
            style={[styles.cta, { backgroundColor: colors.brand }]}
            onPress={() => void Linking.openURL(`${hubBase()}/study/`)}
          >
            <Text style={styles.ctaText}>Open lessons</Text>
          </Pressable>
        </View>
      ) : null}

      {tab === "practice" ? (
        <View style={[styles.card, { borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Practice</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Games, assessments and Quran revision reuse existing Study / Quran Foundation surfaces.
          </Text>
          <Pressable
            style={[styles.cta, { backgroundColor: colors.brand }]}
            onPress={() => void Linking.openURL(`${hubBase()}/self-study/assessment`)}
          >
            <Text style={styles.ctaText}>Placement / practice check</Text>
          </Pressable>
        </View>
      ) : null}

      {tab === "progress" ? (
        <View style={[styles.card, { borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Progress</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Progress synchronises with the web study home for the same learner account.
          </Text>
          {learner ? (
            <Text style={{ color: colors.muted, marginTop: 8 }}>
              Arabic: {me?.entitlements?.arabic_access ? "on" : "off"} · Quran:{" "}
              {me?.entitlements?.quran_access ? "on" : "off"}
            </Text>
          ) : (
            <Text style={{ color: colors.muted, marginTop: 8 }}>Complete assessment to start tracking.</Text>
          )}
        </View>
      ) : null}

      {tab === "account" ? (
        <View style={[styles.card, { borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Account</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Independent learners are not forced to connect to a school. Subscriptions stay learner-scoped.
          </Text>
          {subscribed ? (
            <Text style={{ color: colors.muted, marginTop: 8 }}>Active Self Study subscription.</Text>
          ) : (
            <Text style={{ color: colors.muted, marginTop: 8 }}>
              No paid plan active. Mobile IAP remains behind a feature flag.
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  title: { fontSize: 22, fontWeight: "700" },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 14 },
  tab: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  tabLabel: { fontSize: 12, fontWeight: "600" },
  card: { marginTop: 16, borderWidth: 1, borderRadius: 12, padding: 14 },
  cardTitle: { fontSize: 16, fontWeight: "600" },
  cta: { marginTop: 12, borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  ctaText: { color: "#fff", fontWeight: "700" },
});

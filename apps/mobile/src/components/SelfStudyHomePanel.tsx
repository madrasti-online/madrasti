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

type TodayPayload = {
  date: string;
  is_study_day: boolean;
  session_minutes: number | null;
  empty_reason: string | null;
  primary: {
    id: number;
    session_kind: string;
    status: string;
    lesson_id: number | null;
    estimated_minutes: number;
    why: string | null;
    why_ar: string | null;
    activities: Array<{ lesson_id?: number; title?: string | null }>;
    action: "start" | "continue";
  } | null;
  next_session: {
    scheduled_on: string;
    estimated_minutes: number;
    why: string | null;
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
  const [today, setToday] = useState<TodayPayload | null>(null);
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
        if (mine.learner?.id && mine.entitlements?.has_active_subscription && mine.entitlements?.arabic_access) {
          try {
            const t = await api<TodayPayload>(`/modules/self_study/learners/${mine.learner.id}/today`);
            if (!cancelled) setToday(t);
          } catch {
            if (!cancelled) setToday(null);
          }
        }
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
  const primary = today?.primary;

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
            </View>
          ) : (
            <View style={[styles.card, { borderColor: colors.border }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Today&apos;s session</Text>
              {primary ? (
                <>
                  <Text style={{ color: colors.muted, marginTop: 6 }}>
                    {primary.session_kind} · {primary.estimated_minutes} min
                  </Text>
                  {(primary.why_ar || primary.why) ? (
                    <Text style={{ color: colors.muted, marginTop: 4 }}>
                      Why: {primary.why_ar || primary.why}
                    </Text>
                  ) : null}
                  {(primary.activities || []).slice(0, 4).map((a, i) => (
                    <Text key={i} style={{ color: colors.text, marginTop: 4 }}>
                      {i + 1}. {a.title || `Lesson ${a.lesson_id}`}
                    </Text>
                  ))}
                  {primary.lesson_id ? (
                    <Pressable
                      style={[styles.cta, { backgroundColor: colors.brand }]}
                      onPress={() =>
                        void Linking.openURL(`${hubBase()}/study/lesson/${primary.lesson_id}`)
                      }
                    >
                      <Text style={styles.ctaText}>
                        {primary.action === "continue" ? "Continue" : "Start"}
                      </Text>
                    </Pressable>
                  ) : null}
                </>
              ) : today?.next_session ? (
                <Text style={{ color: colors.muted, marginTop: 6 }}>
                  Not a study day. Next: {today.next_session.scheduled_on} ·{" "}
                  {today.next_session.estimated_minutes} min
                </Text>
              ) : (
                <Text style={{ color: colors.muted, marginTop: 6 }}>
                  No scheduled session yet. Curriculum must be activated first.
                </Text>
              )}
            </View>
          )}
        </View>
      ) : null}

      {tab === "learn" ? (
        <View style={[styles.card, { borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Learn</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Follow Today&apos;s session — not the general library browse path.
          </Text>
          {primary?.lesson_id ? (
            <Pressable
              style={[styles.cta, { backgroundColor: colors.brand }]}
              onPress={() => void Linking.openURL(`${hubBase()}/study/lesson/${primary.lesson_id}`)}
            >
              <Text style={styles.ctaText}>Open today&apos;s lesson</Text>
            </Pressable>
          ) : (
            <Pressable
              style={[styles.cta, { backgroundColor: colors.brand }]}
              onPress={() => void Linking.openURL(`${hubBase()}/study/`)}
            >
              <Text style={styles.ctaText}>Open study home</Text>
            </Pressable>
          )}
        </View>
      ) : null}

      {tab === "practice" ? (
        <View style={[styles.card, { borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Practice</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>
            Reviews and monthly checks come from scheduled Self Study sessions covering studied material only.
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
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16 },
  center: { padding: 24, alignItems: "center" },
  title: { fontSize: 22, fontWeight: "700" },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14, marginBottom: 10 },
  tab: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  tabLabel: { fontSize: 13, fontWeight: "600" },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 10 },
  cardTitle: { fontSize: 16, fontWeight: "700" },
  cta: { marginTop: 12, borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  ctaText: { color: "#fff", fontWeight: "700" },
});

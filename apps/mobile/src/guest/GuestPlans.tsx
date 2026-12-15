import { ChevronLeft } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { directoryApi, type GuestPlanCard } from "../api/directory";
import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";
import { DEMO_PLANS } from "./demoPlans";

type Props = { onBack: () => void };

/** Layout locked to screenshot 07-plans-prices.png. */
export function GuestPlans({ onBack }: Props) {
  const { t, locale } = useI18n();
  const [plans, setPlans] = useState<GuestPlanCard[]>(DEMO_PLANS);
  const [loading, setLoading] = useState(true);
  const ar = locale === "ar";

  useEffect(() => {
    let cancelled = false;
    void directoryApi
      .guestPlans()
      .then((row) => {
        if (cancelled) return;
        if (row.plans?.length) setPlans(row.plans);
      })
      .catch(() => {
        if (!cancelled) setPlans(DEMO_PLANS);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toneBg = (tone: GuestPlanCard["tag_tone"]) =>
    tone === "good" ? lightTokens.goodSoft : tone === "sky" ? lightTokens.skySoft : lightTokens.saffronSoft;
  const toneInk = (tone: GuestPlanCard["tag_tone"]) =>
    tone === "good" ? lightTokens.good : tone === "sky" ? lightTokens.sky : lightTokens.saffronInk;

  const priceParts = (raw: string) => {
    const m = raw.match(/^(£[\d.]+)\s+(.*)$/);
    if (m) return { big: m[1], rest: m[2] };
    return { big: raw, rest: "" };
  };

  return (
    <View style={styles.wrap}>
      <Pressable onPress={onBack} style={styles.backPill} accessibilityRole="button">
        <ChevronLeft size={16} color={lightTokens.onSolid} />
        <Text style={styles.backPillText}>{t("guest.back_short")}</Text>
      </Pressable>
      <Text style={styles.title}>{t("guest.plans_title")}</Text>
      {loading ? <ActivityIndicator color={lightTokens.brand} /> : null}
      {plans.map((plan) => {
        const price = ar ? plan.price_ar : plan.price_en;
        const parts = price ? priceParts(price) : null;
        return (
          <View key={plan.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardTitle}>{ar ? plan.title_ar : plan.title_en}</Text>
              <View style={[styles.tag, { backgroundColor: toneBg(plan.tag_tone) }]}>
                <Text style={[styles.tagText, { color: toneInk(plan.tag_tone) }]}>{plan.tag}</Text>
              </View>
            </View>
            <Text style={styles.cardBody}>{ar ? plan.body_ar : plan.body_en}</Text>
            {parts?.big ? (
              <Text style={styles.price}>
                <Text style={styles.priceBig}>{parts.big}</Text>
                {parts.rest ? <Text style={styles.priceRest}> {parts.rest}</Text> : null}
              </Text>
            ) : null}
            {plan.packs?.length ? (
              <View style={styles.packs}>
                {plan.packs.map((pack) => (
                  <View key={pack.label_en} style={styles.pack}>
                    <Text style={styles.packLabel}>{ar ? pack.label_ar : pack.label_en}</Text>
                    <Text style={styles.packPrice}>{pack.price}</Text>
                    {pack.label_en !== "60 min" ? <Text style={styles.packNote}>{t("guest.set_by_admin")}</Text> : null}
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
      <Pressable onPress={() => router.push("/(auth)/register")} style={styles.primary}>
        <Text style={styles.primaryText}>{t("guest.create")}</Text>
      </Pressable>
      <Text style={styles.note}>{t("guest.plans_note")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  backPill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: lightTokens.solid, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 },
  backPillText: { color: lightTokens.onSolid, fontWeight: "700", fontSize: 13 },
  title: { fontSize: 28, fontWeight: "800", color: lightTokens.ink },
  card: { borderRadius: 22, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 14, gap: 8 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  cardTitle: { flex: 1, fontSize: 17, fontWeight: "800", color: lightTokens.ink },
  cardBody: { fontSize: 13, lineHeight: 19, color: lightTokens.muted },
  tag: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontSize: 11, fontWeight: "800" },
  price: { marginTop: 2 },
  priceBig: { fontSize: 28, fontWeight: "800", color: lightTokens.brand },
  priceRest: { fontSize: 14, fontWeight: "600", color: lightTokens.muted },
  packs: { flexDirection: "row", gap: 8, marginTop: 4 },
  pack: { flex: 1, borderRadius: 14, backgroundColor: lightTokens.bg, padding: 10, gap: 2 },
  packLabel: { fontSize: 12, fontWeight: "700", color: lightTokens.ink },
  packPrice: { fontSize: 18, fontWeight: "800", color: lightTokens.brand },
  packNote: { fontSize: 10, color: lightTokens.muted },
  primary: { backgroundColor: lightTokens.solid, borderRadius: 999, alignItems: "center", paddingVertical: 14 },
  primaryText: { color: lightTokens.onSolid, fontWeight: "800" },
  note: { color: lightTokens.muted, fontSize: 12, textAlign: "center", lineHeight: 17 },
});

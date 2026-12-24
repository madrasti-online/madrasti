import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { api, userMessageFromError } from "../../api/client";
import { listPayProviders, startPackCheckout } from "../../api/packCheckout";
import { useAuth } from "../../auth/AuthContext";
import { QuranRecorder } from "../../components/quran/QuranRecorder";
import { Button, Card, Field, Title } from "../../components/ui";
import { colors } from "../../theme/colors";

type Recitation = {
  id: number;
  surah: number;
  ayah_from: number;
  ayah_to: number;
  status: string;
  tajweed_notes?: string | null;
};

type Muhaffiz = { id: number; display_name: string; city?: string | null };

export function StudentRecitationScreen() {
  const [surah, setSurah] = useState("1");
  const [from, setFrom] = useState("1");
  const [to, setTo] = useState("1");
  const [rows, setRows] = useState<Recitation[]>([]);
  const [teachers, setTeachers] = useState<Muhaffiz[]>([]);
  const [muhaffizId, setMuhaffizId] = useState<number | null>(null);
  const [credits, setCredits] = useState(0);
  const [track, setTrack] = useState("self_study");
  const [error, setError] = useState("");

  const load = async () => {
    const mine = await api<{ recitations: Recitation[]; remaining_recitation_reviews: number; track?: string }>(
      "/modules/quran/recitations/mine",
    );
    setRows(mine.recitations || []);
    setCredits(mine.remaining_recitation_reviews || 0);
    setTrack(mine.track || "self_study");
    const list = await api<{ muhaffiz: Muhaffiz[] }>("/modules/quran/muhaffiz").catch(() => ({ muhaffiz: [] }));
    setTeachers(list.muhaffiz || []);
  };

  useEffect(() => {
    void load().catch((e) => setError(userMessageFromError(e, "Could not load recitations")));
  }, []);

  return (
    <View style={{ gap: 12 }}>
      <Title>Recitation</Title>
      <Text style={{ color: colors.muted }}>
        {track === "async_muhaffiz" ? `Review credits: ${credits}` : "Self-study recitation"}
      </Text>
      {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
      <Field label="Surah" value={surah} onChangeText={setSurah} keyboardType="number-pad" />
      <Field label="From ayah" value={from} onChangeText={setFrom} keyboardType="number-pad" />
      <Field label="To ayah" value={to} onChangeText={setTo} keyboardType="number-pad" />
      {track === "async_muhaffiz" ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontWeight: "800", color: colors.ink }}>Muhaffiz</Text>
          {teachers.map((teacher) => (
            <Pressable
              key={teacher.id}
              onPress={() => setMuhaffizId(teacher.id)}
              style={{
                borderWidth: 1,
                borderColor: muhaffizId === teacher.id ? colors.brand : colors.line,
                borderRadius: 14,
                padding: 12,
              }}
            >
              <Text style={{ fontWeight: "700", color: colors.ink }}>{teacher.display_name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <QuranRecorder
        submitLabel="Send recitation"
        onUpload={async (form) => {
          if (track === "async_muhaffiz" && !muhaffizId) throw new Error("Choose a Muhaffiz");
          form.append("surah", surah);
          form.append("ayah_from", from);
          form.append("ayah_to", to);
          if (muhaffizId) form.append("muhaffiz_id", String(muhaffizId));
          await api("/modules/quran/recitations", { method: "POST", body: form });
          await load();
        }}
      />
      {rows.map((row) => (
        <Card key={row.id}>
          <Text style={{ fontWeight: "800", color: colors.ink }}>
            Surah {row.surah} · {row.ayah_from}–{row.ayah_to}
          </Text>
          <Text style={{ color: colors.muted }}>{row.status}</Text>
          {row.tajweed_notes ? <Text style={{ color: colors.ink }}>{row.tajweed_notes}</Text> : null}
        </Card>
      ))}
    </View>
  );
}

export function MuhaffizInboxScreen() {
  const [rows, setRows] = useState<Recitation[]>([]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    const data = await api<{ recitations: Recitation[] }>("/modules/quran/muhaffiz/inbox");
    setRows(data.recitations || []);
  };
  useEffect(() => {
    void load().catch((e) => setError(userMessageFromError(e, "Could not load inbox")));
  }, []);

  const review = async (id: number, status: "approved" | "needs_redo") => {
    const form = new FormData();
    form.append("status", status);
    if (notes) form.append("tajweed_notes", notes);
    await api(`/modules/quran/muhaffiz/recitations/${id}/review`, { method: "POST", body: form });
    await load();
  };

  return (
    <View style={{ gap: 12 }}>
      <Title>Recitation inbox</Title>
      {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
      <Field label="Tajweed notes" value={notes} onChangeText={setNotes} />
      {rows.map((row) => (
        <Card key={row.id}>
          <Text style={{ fontWeight: "800", color: colors.ink }}>
            Surah {row.surah} · {row.ayah_from}–{row.ayah_to} · {row.status}
          </Text>
          {row.status === "pending" ? (
            <View style={{ gap: 8, marginTop: 8 }}>
              <Button label="Approve" onPress={() => void review(row.id, "approved").catch((e) => setError(userMessageFromError(e, "Review failed")))} />
              <Button label="Needs redo" variant="secondary" onPress={() => void review(row.id, "needs_redo").catch((e) => setError(userMessageFromError(e, "Review failed")))} />
            </View>
          ) : null}
        </Card>
      ))}
      {!rows.length && !error ? <Text style={{ color: colors.muted }}>No recitations waiting.</Text> : null}
    </View>
  );
}

export function TutorPacksScreen({ canBuy, canPublish }: { canBuy: boolean; canPublish?: boolean }) {
  const { user } = useAuth();
  const [packs, setPacks] = useState<Array<{ id: number; title: string; quantity: number; price_label: string; marketplace_product_id: number | null }>>([]);
  const [mine, setMine] = useState<Array<{ id: number; title: string; quantity: number; price_label: string }>>([]);
  const [balances, setBalances] = useState<Array<{ tutor_name?: string; remaining_live_hours: number; remaining_recitation_reviews: number }>>([]);
  const [kind, setKind] = useState<"hours" | "reviews">("reviews");
  const [title, setTitle] = useState("");
  const [quantity, setQuantity] = useState("5");
  const [price, setPrice] = useState("25");
  const [error, setError] = useState("");
  const [packId, setPackId] = useState<number | null>(null);
  const [providers, setProviders] = useState<{ id: string; label: string }[]>([]);

  const load = async () => {
    const list = await api<{ packs: typeof packs }>("/modules/ops/tutor-packs", { auth: false });
    setPacks(list.packs || []);
    if (canBuy) {
      const bal = await api<{ balances: typeof balances }>("/modules/ops/me/tutor-balances");
      setBalances(bal.balances || []);
    }
    if (canPublish) {
      const own = await api<{ packs: typeof mine }>("/modules/ops/tutor/credit-packs");
      setMine(own.packs || []);
    }
    if (canBuy) setProviders(await listPayProviders());
  };
  useEffect(() => {
    void load().catch((e) => setError(userMessageFromError(e, "Could not load packs")));
  }, [canBuy, canPublish]);

  const buy = async (productId: number | null, provider: "stripe" | "paypal" | "bank_wire" | "simulate") => {
    if (!productId) return;
    const email = (user?.email || "").trim();
    if (!email) throw new Error("Account email is required");
    await startPackCheckout({
      productId,
      email,
      name: user?.full_name || email,
      provider,
    });
    setPackId(null);
    await load();
  };

  return (
    <View style={{ gap: 12 }}>
      <Title>Hour and review packs</Title>
      {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
      {balances.map((b, i) => (
        <Card key={i}>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{b.tutor_name || "Tutor"}</Text>
          <Text style={{ color: colors.muted }}>
            Hours {b.remaining_live_hours} · Reviews {b.remaining_recitation_reviews}
          </Text>
        </Card>
      ))}
      {canPublish ? (
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink }}>Publish a pack</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            <Button label="Reviews" variant={kind === "reviews" ? "primary" : "secondary"} onPress={() => setKind("reviews")} />
            <Button label="Hours" variant={kind === "hours" ? "primary" : "secondary"} onPress={() => setKind("hours")} />
          </View>
          <Field label="Title" value={title} onChangeText={setTitle} />
          <Field label="Quantity" value={quantity} onChangeText={setQuantity} keyboardType="number-pad" />
          <Field label="Price GBP" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
          <Button
            label="Publish"
            onPress={() =>
              void api("/modules/ops/tutor/credit-packs", {
                method: "POST",
                body: JSON.stringify({
                  kind,
                  title: title.trim(),
                  quantity: Number(quantity),
                  price_gbp: Number(price),
                }),
              })
                .then(() => {
                  setTitle("");
                  return load();
                })
                .catch((e) => setError(userMessageFromError(e, "Could not publish pack")))
            }
          />
          {mine.map((pack) => (
            <Text key={pack.id} style={{ color: colors.muted, marginTop: 6 }}>
              {pack.title} · {pack.quantity} · {pack.price_label}
            </Text>
          ))}
        </Card>
      ) : null}
      {packs.map((pack) => (
        <Card key={pack.id}>
          <Text style={{ fontWeight: "800", color: colors.ink }}>{pack.title}</Text>
          <Text style={{ color: colors.muted }}>
            {pack.quantity} · {pack.price_label}
          </Text>
          {canBuy ? (
            <>
              <Button label="Buy" onPress={() => setPackId(pack.marketplace_product_id)} />
              {packId === pack.marketplace_product_id
                ? providers.map((m) => (
                    <Button
                      key={m.id}
                      label={m.label}
                      variant="secondary"
                      onPress={() =>
                        void buy(pack.marketplace_product_id, m.id as "stripe" | "paypal" | "bank_wire" | "simulate").catch((e) =>
                          setError(userMessageFromError(e, "Checkout failed")),
                        )
                      }
                    />
                  ))
                : null}
            </>
          ) : null}
        </Card>
      ))}
    </View>
  );
}

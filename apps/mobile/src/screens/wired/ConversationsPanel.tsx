import React, { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { learningApi } from "../../api/learning";
import { roleDashboard, type DirectMessage } from "../../api/roleDashboard";
import { userMessageFromError } from "../../api/client";
import {
  Button,
  Card,
  Empty,
  Field,
  ListItem,
  Title,
} from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";

export function ConversationsPanel({
  refresh,
  onBack,
}: {
  refresh: number;
  onBack: () => void;
}) {
  const { colors } = useTheme();
  const [rows, setRows] = useState<DirectMessage[] | null>(null);
  const [peer, setPeer] = useState<string | null>(null);
  const [compose, setCompose] = useState(false);
  const [to, setTo] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setRows(await roleDashboard.messages());
  }, []);
  useEffect(() => {
    void load().catch((e) =>
      setError(userMessageFromError(e, "Could not load messages.")),
    );
  }, [load, refresh]);
  const threads = new Map<string, DirectMessage[]>();
  for (const m of rows ?? []) {
    const key = m.peer_email.toLowerCase();
    const thread = threads.get(key) ?? [];
    thread.push(m);
    threads.set(key, thread);
  }
  const thread = peer ? (threads.get(peer) ?? []) : [];
  function close() {
    setPeer(null);
    setCompose(false);
    setBody("");
    setTo("");
    setError("");
  }
  async function send() {
    const email = (peer || to).trim().toLowerCase();
    if (!email || !body.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await learningApi.sendMessage({
        recipient_email: email,
        subject: thread[0]?.subject || "Message",
        body: body.trim(),
      });
      setBody("");
      setTo("");
      setPeer(email);
      setCompose(false);
      await load();
    } catch (e) {
      setError(userMessageFromError(e, "Could not send or refresh messages."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 12 }}>
      <Button
        label="Back"
        variant="secondary"
        disabled={busy}
        onPress={peer || compose ? close : onBack}
      />
      <Title>{peer || (compose ? "New message" : "Messages")}</Title>
      {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
      {peer || compose ? (
        <>
          {peer ? (
            <Card>
              {[...thread].reverse().map((m) => (
                <ListItem
                  key={m.id}
                  title={m.mine ? "You" : m.peer_name}
                  subtitle={[
                    m.created_at && new Date(m.created_at).toLocaleString(),
                    m.body,
                  ]
                    .filter(Boolean)
                    .join("\n")}
                />
              ))}
            </Card>
          ) : (
            <Field
              label="Recipient email"
              value={to}
              onChangeText={setTo}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          )}
          <Field
            label="Message"
            value={body}
            onChangeText={setBody}
            multiline
          />
          <Button
            label="Send"
            loading={busy}
            disabled={busy || !(peer || to.trim()) || !body.trim()}
            onPress={() => void send()}
          />
        </>
      ) : (
        <>
          <Button label="New message" onPress={() => setCompose(true)} />
          <Card>
            {Array.from(threads, ([email, list]) => (
              <ListItem
                key={email}
                title={list.find((m) => !m.mine)?.peer_name || email}
                subtitle={list[0]!.body.slice(0, 90)}
                onPress={() => setPeer(email)}
              />
            ))}
            {!threads.size && !error ? (
              <Empty
                text={rows ? "No conversations yet." : "Loading messages…"}
              />
            ) : null}
          </Card>
        </>
      )}
    </View>
  );
}

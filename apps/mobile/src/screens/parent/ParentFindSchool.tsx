import React, { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";

import { directoryApi, type DirectorySchool } from "../../api/directory";
import { userMessageFromError } from "../../api/client";
import { Button, Card, Eyebrow, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useI18n } from "../../i18n";

export function ParentFindSchool({
  onBack,
  onJoin,
  preview,
}: {
  onBack: () => void;
  onJoin: () => void;
  preview?: DirectorySchool[];
}) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<DirectorySchool[]>(preview || []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const search = async (query: string) => {
    if (preview) {
      const needle = query.trim().toLowerCase();
      setRows(preview.filter((row) => !needle || row.name.toLowerCase().includes(needle)));
      return;
    }
    setBusy(true);
    setError("");
    try {
      setRows(await directoryApi.schools({ q: query.trim() || undefined, limit: "30" }));
    } catch (e) {
      setError(userMessageFromError(e, "Could not search schools"));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void search("");
  }, []);

  return (
    <View style={{ gap: 10 }}>
      <Button label={t("onboarding.back")} variant="secondary" onPress={onBack} />
      <Eyebrow>{t("nav.more")}</Eyebrow>
      <Title>{t("parent.find_school")}</Title>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder={t("parent.search_school")}
        placeholderTextColor={colors.muted}
        onSubmitEditing={() => void search(q)}
        style={{
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.panel,
          paddingHorizontal: 14,
          paddingVertical: 12,
          fontSize: 16,
          color: colors.ink,
        }}
      />
      <Button label={busy ? t("common.loading") : t("parent.search")} onPress={() => void search(q)} loading={busy} />
      {error ? <Text style={{ color: colors.rose }}>{error}</Text> : null}
      {rows.map((row) => (
        <Card key={row.id || row.slug}>
          <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 16 }}>{row.name}</Text>
          <Text style={{ color: colors.muted, marginTop: 4 }}>{[row.city, row.address].filter(Boolean).join(" · ") || "School"}</Text>
          <View style={{ marginTop: 10 }}>
            <Button label={t("parent.join_code")} variant="secondary" onPress={onJoin} />
          </View>
        </Card>
      ))}
      {!busy && !rows.length ? <Text style={{ color: colors.muted }}>{t("parent.no_schools")}</Text> : null}
    </View>
  );
}

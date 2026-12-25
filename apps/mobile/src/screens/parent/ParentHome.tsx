/**
 * Parent · Home — child-first. Today’s work for the selected child,
 * or three start buttons when that child has no path yet.
 * Learn, Messages, and Payments stay on the bottom tabs.
 */
import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ChildCard, Greeting, Section, stripStyle } from "../../components/parts";
import { Drawer } from "../../components/Drawer";
import { Icon, type IconName } from "../../components/icons/Icon";
import { Button, Card, Eyebrow, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useI18n } from "../../i18n";

export type ParentChild = { id: string; name: string; age: string; avatar: string; tone?: "brand" | "violet" };

export type ParentHomePath = {
  id: "school" | "self" | "tutor";
  title: string;
  sub: string;
};

export type ParentHomeProps = {
  eyebrow: string;
  title: string;
  children_: ParentChild[];
  childId: string;
  onSelectChild: (id: string) => void;
  onManage: () => void;
  onAdd?: () => void;
  childName: string;
  paths: ParentHomePath[];
  today: string;
  onStartSchool: () => void;
  onStartSelf: () => void;
  onStartTutor: () => void;
  mode?: "school" | "self_study" | "tutor" | null;
};

export function ParentHome(p: ParentHomeProps) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [guide, setGuide] = useState(false);
  const empty = p.children_.length === 0;
  const noPath = !empty && p.paths.length === 0;

  return (
    <View>
      <Greeting>
        <Eyebrow>{p.eyebrow}</Eyebrow>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Title>{p.title}</Title>
          <Button label={t("parent.guide")} variant="secondary" size="md" onPress={() => setGuide(true)} />
        </View>
      </Greeting>

      {empty ? (
        <Card style={{ marginTop: 8 }}>
          <View style={{ gap: 8 }}>
            {!p.mode || p.mode === "school" ? (
              <Button label={t("parent.start_school")} variant="secondary" onPress={p.onStartSchool} />
            ) : null}
            {!p.mode || p.mode === "self_study" ? (
              <PathButton icon="spark" label={t("parent.start_self")} tone="saffron" onPress={p.onStartSelf} />
            ) : null}
            {!p.mode || p.mode === "tutor" ? (
              <PathButton icon="headphones" label={t("parent.find_tutor")} tone="sky" onPress={p.onStartTutor} />
            ) : null}
            {p.onAdd ? <Button label={t("parent.add_child")} variant="secondary" onPress={p.onAdd} /> : null}
          </View>
        </Card>
      ) : (
        <>
          <Section style={{ marginTop: 6 }}>
            <Text style={{ fontWeight: "800", color: colors.ink, marginBottom: 8 }}>{t("parent.choose_child")}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={stripStyle}>
              {p.children_.map((c) => (
                <ChildCard
                  key={c.id}
                  name={c.name.split(" ")[0]!}
                  sub={c.age}
                  avatar={c.avatar}
                  tone={c.tone}
                  active={p.childId === c.id}
                  onPress={() => p.onSelectChild(c.id)}
                />
              ))}
              {p.onAdd ? <ChildCard name={t("parent.add")} sub="+" avatar="+" tone="brand" onPress={p.onAdd} /> : null}
            </ScrollView>
          </Section>

          <Section>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 16 }}>{p.childName}</Text>
              <Button label={t("parent.manage_child")} variant="secondary" size="md" onPress={p.onManage} />
            </View>
          </Section>

          {noPath ? (
            <Card>
              <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18 }}>{t("parent.start_child").replace("{name}", p.childName)}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>{t("parent.no_path")}</Text>
              <View style={{ marginTop: 10, gap: 8 }}>
                {!p.mode || p.mode === "school" ? (
                  <Button label={t("parent.start_school")} variant="secondary" onPress={p.onStartSchool} />
                ) : null}
                {!p.mode || p.mode === "self_study" ? (
                  <PathButton icon="spark" label={t("parent.start_self")} tone="saffron" onPress={p.onStartSelf} />
                ) : null}
                {!p.mode || p.mode === "tutor" ? (
                  <PathButton icon="headphones" label={t("parent.find_tutor")} tone="sky" onPress={p.onStartTutor} />
                ) : null}
              </View>
            </Card>
          ) : (
            <Card>
              <Eyebrow>{t("parent.today")}</Eyebrow>
              <Text style={{ fontWeight: "800", color: colors.ink, marginTop: 4 }}>{p.today}</Text>
              {p.paths[0] ? (
                <Text style={{ color: colors.muted, marginTop: 4 }}>
                  {p.paths.map((path) => path.title).join(" · ")}
                </Text>
              ) : null}
            </Card>
          )}
        </>
      )}

      <Drawer open={guide} title={t("parent.guide")} subtitle={t("parent.guide_title")} onClose={() => setGuide(false)}>
        <Text style={{ color: colors.ink, lineHeight: 22 }}>{t("parent.guide_body")}</Text>
        <Text style={{ color: colors.muted, marginTop: 12, lineHeight: 22 }}>{t("parent.guide_paths")}</Text>
      </Drawer>
    </View>
  );
}

function PathButton({
  icon,
  label,
  tone,
  onPress,
}: {
  icon: IconName;
  label: string;
  tone: "saffron" | "sky";
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const ink = tone === "saffron" ? colors.saffronInk : colors.sky;
  const line = tone === "saffron" ? colors.saffron : colors.sky;
  const wash = tone === "saffron" ? colors.saffronSoft : colors.skySoft;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        minHeight: 52,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: line,
        backgroundColor: wash,
        paddingHorizontal: 14,
        flexDirection: isRtl ? "row-reverse" : "row",
        alignItems: "center",
        gap: 10,
      }}
    >
      <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: colors.panel, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={18} color={ink} strokeWidth={1.9} />
      </View>
      <Text style={{ flex: 1, fontWeight: "800", color: ink, textAlign: isRtl ? "right" : "left" }}>{label}</Text>
    </Pressable>
  );
}

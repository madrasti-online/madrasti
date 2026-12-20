/**
 * Parent · Children — exact port of the zip's `parentChildren()` (pages/parentChildren.js).
 * One `.card.pad.section` per child: avatar + name/school + "Open", then the child's school and
 * course contexts as `.list-item`s with an "Active" chip.
 */
import React from "react";
import { Pressable, Text, View } from "react-native";

import { Section } from "../../components/parts";
import { Icon } from "../../components/icons/Icon";
import { Avatar, Card, Chip, Eyebrow, ListItem, Title } from "../../components/ui";
import { useI18n } from "../../i18n";
import { colors as brand } from "../../theme/colors";
import { useTheme } from "../../theme/ThemeContext";
import { Muted, PButton, pstyles } from "./parts";

export type ParentChildContext = {
  id: string;
  /** "School" contexts use the blue list icon. */
  type: string;
  title: string;
  sub: string;
};

export type ParentChildRow = {
  id: string;
  name: string;
  school: string;
  avatar: string;
  tone?: "brand" | "violet";
  contexts: ParentChildContext[];
};

export type ParentChildrenProps = {
  children_: ParentChildRow[];
  /** "Open": select the child and go to Home. */
  onOpen: (id: string) => void;
  onAdd?: () => void;
  labels?: Partial<Record<keyof typeof defaultLabels, string>>;
};

const defaultLabels = {
  eyebrow: "Children",
  title: "Family learning",
  open: "Open",
  active: "Active",
  school: "School",
};

export function ParentChildren(p: ParentChildrenProps) {
  const { t, isRtl } = useI18n();
  const L = {
    ...defaultLabels,
    eyebrow: t("nav.children"),
    title: t("parent.family_learning"),
    open: t("parent.open"),
    active: t("parent.active"),
    ...(p.labels || {}),
  };
  const { colors } = useTheme();
  return (
    <View>
      <View
        style={{
          marginTop: 4,
          marginBottom: 16,
          flexDirection: isRtl ? "row-reverse" : "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <Eyebrow>{L.eyebrow}</Eyebrow>
          <Title>{L.title}</Title>
        </View>
        {p.onAdd ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("parent.add_child")}
            onPress={p.onAdd}
            style={{
              width: 44,
              height: 44,
              borderRadius: 16,
              backgroundColor: brand.brand,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="plus" size={22} color={brand.onBrand} strokeWidth={2.2} round />
          </Pressable>
        ) : null}
      </View>

      {p.children_.map((c, i) => (
        <Section key={c.id} style={i === 0 ? { marginTop: 6 } : undefined}>
          <Card pad="list">
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <View style={{ flexDirection: "row", gap: 10, alignItems: "center", flexShrink: 1, minWidth: 0 }}>
                <Avatar initials={c.avatar} tone={c.tone === "violet" ? "violet" : "brand"} />
                <View style={{ flexShrink: 1, minWidth: 0 }}>
                  <Text style={[pstyles.h2, { color: colors.ink }]}>{c.name}</Text>
                  <Muted>{c.school}</Muted>
                </View>
              </View>
              <PButton label={L.open} onPress={() => p.onOpen(c.id)} />
            </View>
            <View style={{ marginTop: 10 }}>
              {c.contexts.map((x, j) => (
                <ListItem
                  key={x.id}
                  icon="book"
                  tone={x.type === L.school || x.type === "School" ? "blue" : "brand"}
                  title={x.title}
                  subtitle={x.sub}
                  right={<Chip tone="good">{L.active}</Chip>}
                  last={j === c.contexts.length - 1}
                />
              ))}
            </View>
          </Card>
        </Section>
      ))}
    </View>
  );
}

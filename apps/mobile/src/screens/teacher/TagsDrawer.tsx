/**
 * Drawer body "Tags" — exact port of the zip's `extraDrawer('tags')` + `toggleTag()`
 * (pages/extraDrawer.js, toggleTag.js): one `label.row` per tag, chip + toggle.
 */
import React from "react";
import { View } from "react-native";

import { Chip } from "../../components/ui";
import { ToggleRow } from "./parts";
import { TEACHER_TAGS, type StudentTagKey } from "./types";

export type TagsDrawerProps = {
  tags: StudentTagKey[];
  onToggle: (k: StudentTagKey) => void;
  labels?: Partial<Record<StudentTagKey, string>>;
};

export function TagsDrawer(p: TagsDrawerProps) {
  return (
    <View>
      {(Object.keys(TEACHER_TAGS) as StudentTagKey[]).map((k) => (
        <ToggleRow
          key={k}
          left={
            <View style={{ flex: 1, alignItems: "flex-start" }}>
              <Chip tone={TEACHER_TAGS[k][0]}>{p.labels?.[k] ?? TEACHER_TAGS[k][1]}</Chip>
            </View>
          }
          value={p.tags.includes(k)}
          onValueChange={() => p.onToggle(k)}
        />
      ))}
    </View>
  );
}

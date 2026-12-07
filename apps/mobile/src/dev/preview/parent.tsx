import React from "react";

import { ParentHome } from "../../screens/parent/ParentHome";
import type { PreviewPage } from "./types";

const noop = () => undefined;

const kids = [
  { id: "yousef", name: "Yousef Saleh", age: "Age 10", avatar: "YS" },
  { id: "layla", name: "Layla Saleh", age: "Age 7", avatar: "LS", tone: "violet" as const },
];

const contexts = [
  { id: "school", type: "School", title: "Al Noor School", sub: "Main branch" },
  { id: "quran", type: "Course", title: "Monday Quran", sub: "Level 4 · 17:00" },
  { id: "arabic", type: "Course", title: "Wednesday Arabic", sub: "A2 · 18:00" },
];

/** Mock-data preview pages for the "parent" role. Key = ?page= value. */
export const pages: Record<string, PreviewPage> = {
  home: {
    tab: "home",
    render: () => (
      <ParentHome
        eyebrow="Family dashboard"
        title="Good evening, Omar"
        children_={kids}
        childId="yousef"
        onSelectChild={noop}
        onManage={noop}
        childName="Yousef Saleh"
        childAvatar="YS"
        contexts={contexts}
        contextId="school"
        onSelectContext={noop}
        detail={{
          att: "96%",
          hw: "2",
          pay: "£45",
          today: "School day · 09:30–13:00",
          next: "Parent meeting · Mon 16:30",
          progress: "Autumn report published",
          update: "School starts 10:30 next Sunday",
        }}
        onCalendar={noop}
        onProgress={noop}
        onMessage={noop}
        onCertificates={noop}
        onPayments={noop}
      />
    ),
  },
};

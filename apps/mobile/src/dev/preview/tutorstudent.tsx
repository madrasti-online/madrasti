/**
 * Mock-data preview pages for the "tutorstudent" role (student, studentContext 'tutor').
 * Data copied verbatim from the zip's tutorStudent*() pages. Key = ?page= value.
 */
import React, { useState } from "react";

import { TutorStudentHome } from "../../screens/tutorstudent/TutorStudentHome";
import { TutorStudentMessages } from "../../screens/tutorstudent/TutorStudentMessages";
import { TutorStudentMore } from "../../screens/tutorstudent/TutorStudentMore";
import { TutorStudentNotifications } from "../../screens/tutorstudent/TutorStudentNotifications";
import { TutorStudentProgress } from "../../screens/tutorstudent/TutorStudentProgress";
import { withStudyBg } from "./self-more";
import { usePreviewGo } from "../previewNav";
import type { PreviewPage } from "./types";

const noop = () => undefined;

function TutorStudentMorePreview() {
  const go = usePreviewGo();
  return <TutorStudentMore name="Yousef Saleh" tutorName="Ustadha Huda" onOpen={go} />;
}
const toast = (msg: string) => console.info(`[toast] ${msg}`);

function MessagesPreview() {
  const [last, setLast] = useState<string | null>(null);
  return (
    <TutorStudentMessages
      tutorName="Ustadha Huda"
      tutorMessage="Practise family words before Thursday."
      lastReply={last}
      onBack={noop}
      onSend={(t) => {
        setLast(t);
        toast("Message added (preview)");
      }}
      onToast={toast}
    />
  );
}

export const pages: Record<string, PreviewPage> = withStudyBg({
  home: {
    tab: "home",
    render: () => (
      <TutorStudentHome
        avatar="YS"
        title="1:1 Arabic with Ustadha Huda"
        nextLesson="Thursday · 16:00 · 45 min online"
        tutorNotes="Practise family words before Thursday"
        onCalendar={noop}
        onProgress={noop}
      />
    ),
  },
  progress: {
    tab: "progress",
    render: () => (
      <TutorStudentProgress
        pct={40}
        course="Beginner Arabic · Level A1"
        sessions="4 of 10 tutor sessions completed"
        feedback="Good listening. Keep practising family vocabulary."
        nextGoal="Introduce your family in Arabic"
      />
    ),
  },
  more: { tab: "more", render: () => <TutorStudentMorePreview /> },
  notifications: {
    tab: "more",
    render: () => (
      <TutorStudentNotifications
        items={[
          { icon: "bell", tone: "blue", title: "Next lesson", sub: "Thursday · 16:00 · Ustadha Huda" },
          { icon: "chart", tone: "brand", title: "Tutor feedback ready", sub: "Your Arabic reading" },
        ]}
        onBack={noop}
      />
    ),
  },
  messages: { tab: "more", render: () => <MessagesPreview /> },
});

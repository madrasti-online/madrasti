import type React from "react";

/** A preview page = a screen rendered with mock data. `tab` is the bottom-nav tab it belongs to. */
export type PreviewPage = { tab: string; render: () => React.ReactElement };
export type PreviewRole = "parent" | "teacher" | "tutor" | "student" | "self" | "tutorstudent";

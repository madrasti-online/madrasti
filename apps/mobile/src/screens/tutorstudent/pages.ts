/**
 * Private Tutor Student context — port of the zip's `TUTOR_STUDENT_NAV` and `tutorStudentPages`
 * map (madrasti.js). Screens referenced by name; `shared` pages (documents, recordings, messages,
 * notifications, preferences, language, appearance) come from sharedMenuPages, then the tutor
 * context overrides home / calendar / progress / account / notifications / messages / profile.
 */
import type { IconName } from "../../components/icons/Icon";

export type TutorStudentPageKey =
  | "home"
  | "calendar"
  | "progress"
  | "account"
  | "notifications"
  | "messages"
  | "profile"
  | "documents"
  | "recordings"
  | "preferences"
  | "language"
  | "appearance";

/** Bottom nav of the tutor context: [page, label, icon]. */
export const TUTOR_STUDENT_NAV: [TutorStudentPageKey, string, IconName][] = [
  ["home", "Home", "home"],
  ["calendar", "Calendar", "cal"],
  ["progress", "Progress", "chart"],
  ["account", "More", "user"],
];

/**
 * Which screen renders each page. `profile` opens the profile drawer over the More page
 * (`setTimeout(() => openDrawer('profile'))` in the zip).
 */
export const tutorStudentPages: Record<TutorStudentPageKey, { screen: string; drawer?: "profile" }> = {
  documents: { screen: "shared:documentsPage" },
  recordings: { screen: "shared:recordingsPage" },
  preferences: { screen: "shared:preferencesPage" },
  language: { screen: "shared:languagePage" },
  appearance: { screen: "shared:appearancePage" },
  home: { screen: "TutorStudentHome" },
  calendar: { screen: "student:classCalendar" },
  progress: { screen: "TutorStudentProgress" },
  account: { screen: "TutorStudentMore" },
  notifications: { screen: "TutorStudentNotifications" },
  messages: { screen: "TutorStudentMessages" },
  profile: { screen: "TutorStudentMore", drawer: "profile" },
};

/** Nav tab highlighted for a page (the zip highlights state.page itself; others → none). */
export function tutorStudentTab(page: TutorStudentPageKey): TutorStudentPageKey | null {
  return TUTOR_STUDENT_NAV.some(([id]) => id === page) ? page : null;
}

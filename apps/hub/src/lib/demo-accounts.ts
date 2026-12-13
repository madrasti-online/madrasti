// Demo-only accounts (no real auth yet). Session kept in localStorage.
export type Role =
  | "parent"
  | "student"
  | "tutor"
  | "school"
  | "school_manager"
  | "school_accountant"
  | "school_teacher"
  | "school_assistant"
  | "admin";
export type DemoUser = { email: string; role: Role; name: string; org: string; initials: string };

export const demoUsers: DemoUser[] = [
  { email: "parent@madrasti.online", role: "parent", name: "Fatima Rahman", org: "Parent of Yusuf & Maryam", initials: "FR" },
  { email: "student@madrasti.online", role: "student", name: "Layla Rahman", org: "Student · Al-Noor Academy", initials: "LR" },
  { email: "tutor@madrasti.online", role: "tutor", name: "Ustadh Bilal Ahmed", org: "Private Quran & Arabic tutor", initials: "BA" },
  { email: "school@madrasti.online", role: "school", name: "Sr. Khadija Malik", org: "Al-Noor Academy · Head", initials: "KM" },
  { email: "admin@madrasti.online", role: "admin", name: "Omar Siddiqui", org: "Madrasti Platform · Super admin", initials: "OS" },
];
export const roleLabel: Record<Role, string> = {
  parent: "Parent",
  student: "Student",
  tutor: "Private tutor",
  school: "School admin",
  school_manager: "School manager",
  school_accountant: "Accountant",
  school_teacher: "School teacher",
  school_assistant: "Teaching assistant",
  admin: "Super admin",
};

const KEY = "madrasti-demo-user";
export function setDemoUser(u: DemoUser) { localStorage.setItem(KEY, u.email); }
export function getDemoUser(): DemoUser | null {
  if (typeof window === "undefined") return null;
  const e = localStorage.getItem(KEY);
  return demoUsers.find((u) => u.email === e) ?? null;
}
export function clearDemoUser() { localStorage.removeItem(KEY); }

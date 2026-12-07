/**
 * Drawer titles / subtitles exactly as the zip sets them in openDrawer(), extraDrawer(),
 * lessonDrawer() and staffDrawer() for the teacher role. Feed them to the shared Drawer shell.
 */
export type DrawerHead = { title: string; subtitle: string };

export const teacherDrawerHeads = {
  attendance: (className = "Quran Level 4", students = 24): DrawerHead => ({ title: "Take attendance", subtitle: `${className} · ${students} students` }),
  lessonHomework: (): DrawerHead => ({ title: "Create weekly homework", subtitle: "Lesson library · demo data" }),
  homework: (): DrawerHead => ({ title: "Create homework", subtitle: "Whole-class assignment" }),
  review: (student = "Yousef Saleh", work = "Arabic Reading"): DrawerHead => ({ title: "Review submission", subtitle: `${student} · ${work}` }),
  message: (): DrawerHead => ({ title: "New message", subtitle: "Send to school, teacher or guardian" }),
  studentNote: (): DrawerHead => ({ title: "Quick student note", subtitle: "Visible to authorised school staff" }),
  safeguarding: (): DrawerHead => ({ title: "Safeguarding escalation", subtitle: "Restricted and audited" }),
  classroom: (): DrawerHead => ({ title: "Online classroom", subtitle: "BigBlueButton class journey" }),
  hwAll: (className: string, students: number): DrawerHead => ({ title: "Homework for all", subtitle: `${className} · ${students} students` }),
  hwExtra: (names: string[]): DrawerHead => ({ title: "Extra work", subtitle: `For: ${names.join(", ")}` }),
  hwStudent: (name: string): DrawerHead => ({ title: "Assign work", subtitle: `For ${name} only` }),
  report: (name: string): DrawerHead => ({ title: "Student report", subtitle: name }),
  tags: (name: string): DrawerHead => ({ title: "Tags", subtitle: `Flag what ${name.split(" ")[0]} needs` }),
  deleteAccount: (): DrawerHead => ({ title: "Delete my account", subtitle: "This removes your profile, classes and documents." }),
};

/** Submit labels of workForm() per drawer. */
export const workFormLabels = {
  hwAll: "Add for whole class",
  hwExtra: (n: number) => `Add for ${n} student${n > 1 ? "s" : ""}`,
  hwStudent: (name: string) => `Assign to ${name.split(" ")[0]}`,
  homework: "Add homework for all",
};

import React, { useState } from "react";
import { View } from "react-native";

import { Drawer } from "../../components/Drawer";
import { Toast, ToastProvider, useToast } from "../../components/Toast";
import type { ThemePref } from "../../theme/ThemeContext";
import { AppearanceScreen, type StudentStyle } from "../../screens/shared/Appearance";
import { DeleteAccountDrawer, deleteAccountLabels } from "../../screens/shared/DeleteAccountDrawer";
import { DocumentsList, DocumentsScreen, docsDrawerSubtitle, type StaffDoc } from "../../screens/shared/Documents";
import {
  AppStatesForm,
  appStatesLabels,
  ClassroomStateForm,
  classroomLabels,
  MessageForm,
  messageFormLabels,
  UploadForm,
  uploadFormLabels,
} from "../../screens/shared/forms";
import { LanguageScreen, type AppLanguage } from "../../screens/shared/LanguageScreen";
import { MessagesScreen } from "../../screens/shared/MessagesScreen";
import { NotificationSwipeList, NotificationsScreen, zipNotifications } from "../../screens/shared/Notifications";
import { PreferencesScreen } from "../../screens/shared/PreferencesScreen";
import {
  AccountDrawer,
  ProfileDrawer,
  ProfileEditDrawer,
  profileDrawerTitles,
  type StaffProfile,
  type StudentContext,
} from "../../screens/shared/ProfileDrawer";
import { RecordingsScreen } from "../../screens/shared/RecordingsScreen";
import { RoleSwitcherDrawer, roleSwitcherLabels } from "../../screens/shared/RoleSwitcherDrawer";
import { StaffMore, moreExtras } from "../../screens/shared/StaffMore";
import type { PreviewPage } from "./types";
import { usePreviewNav } from "../previewNav";

const noop = () => undefined;

function usePreviewBack() {
  const nav = usePreviewNav();
  return () => nav?.back();
}

/** Zip `staffProfiles`. */
const profiles: Record<"parent" | "student" | "teacher" | "tutor", StaffProfile> = {
  parent: { name: "Omar Saleh", email: "omar.saleh@gmail.com", phone: "+44 7700 900789", address: "12 Park Road", country: "United Kingdom", city: "Birmingham", title: "Primary guardian", joined: "Sep 2024", initials: "OS" },
  student: { name: "Yousef Saleh", email: "yousef.saleh@alnoor-school.co.uk", phone: "+44 7700 900321", address: "12 Park Road", country: "United Kingdom", city: "Birmingham", title: "Student · Quran Level 4", joined: "Sep 2024", initials: "YS" },
  teacher: { name: "Mariam Hassan", email: "mariam.hassan@alnoor-school.co.uk", phone: "+44 7700 900123", country: "United Kingdom", address: "45 High Street", city: "Birmingham", title: "Quran & Arabic teacher", joined: "Sep 2023", initials: "MH" },
  tutor: { name: "Karim Haddad", email: "karim.tutor@madrasti.online", phone: "+44 7700 900456", country: "United Kingdom", address: "8 Green Lane", city: "London", title: "Freelance Arabic & Tajweed tutor", joined: "Mar 2025", initials: "KH" },
};

/** Zip `staffDocs`. */
const docsByRole: Record<"parent" | "student" | "teacher" | "tutor", StaffDoc[]> = {
  parent: [{ id: "registration", name: "Registration documents", req: false, status: "missing" }],
  student: [
    { id: "certificate", name: "Quran Level 3 Certificate", req: false, status: "approved", file: "QL3-2841.pdf" },
    { id: "course", name: "Course documents", req: false, status: "missing" },
  ],
  teacher: [
    { id: "dbs", name: "Enhanced DBS certificate", req: true, status: "approved", file: "dbs-2025.pdf", exp: "Aug 2027" },
    { id: "id", name: "Photo ID (passport or licence)", req: true, status: "approved", file: "passport.jpg" },
    { id: "rtw", name: "Right to work in the UK", req: true, status: "pending", file: "share-code.pdf" },
    { id: "cert", name: "Teaching qualification", req: true, status: "missing" },
    { id: "safe", name: "Safeguarding training", req: false, status: "expired", file: "safeguarding-2023.pdf", exp: "Expired Oct 2026" },
  ],
  tutor: [
    { id: "dbs", name: "Enhanced DBS certificate", req: true, status: "pending", file: "dbs.pdf" },
    { id: "id", name: "Photo ID (passport or licence)", req: true, status: "approved", file: "passport.jpg" },
    { id: "addr", name: "Proof of address", req: true, status: "missing" },
    { id: "cert", name: "Ijazah / qualification", req: false, status: "missing" },
  ],
};

/** Zip `studentContexts`. */
const studentContexts: StudentContext[] = [
  { id: "school", label: "School Student", sub: "Al Noor Weekend School" },
  { id: "tutor", label: "Private Tutor Student", sub: "1:1 Arabic with Ustadha Huda" },
  { id: "self", label: "Self Study Student", sub: "Independent Arabic & Quran" },
];

const todo = (d: StaffDoc[]) => d.filter((x) => x.status === "missing" || x.status === "expired").length;

function useDocs(role: keyof typeof docsByRole) {
  const toast = useToast();
  const [docs, setDocs] = useState(docsByRole[role]);
  const onUpload = (id: string) => {
    setDocs((list) => list.map((x) => (x.id === id ? { ...x, file: "upload.pdf", status: "pending", exp: undefined } : x)));
    toast("Document added for review in this preview");
  };
  return { docs, onUpload };
}

function More({ role = "parent" }: { role?: keyof typeof profiles }) {
  const toast = useToast();
  return (
    <StaffMore
      name={profiles[role].name}
      docsTodo={todo(docsByRole[role])}
      extra={moreExtras[role]}
      showAvailability={role === "teacher" || role === "tutor"}
      onNavigate={(page) => toast(`go('${page}')`)}
    />
  );
}

/** Renders the More page with the real Drawer shell open on top (as the zip's `openDrawer(type)`). */
function DrawerPage({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <View>
      <More />
      <Drawer open={open} title={title} subtitle={subtitle} onClose={() => setOpen(false)}>
        {children(() => setOpen(false))}
      </Drawer>
    </View>
  );
}

function Documents() {
  const { docs, onUpload } = useDocs("teacher");
  const onBack = usePreviewBack();
  return <DocumentsScreen docs={docs} onUpload={onUpload} onBack={onBack} />;
}

function Notifications({ drawer }: { drawer?: boolean }) {
  const toast = useToast();
  const onBack = usePreviewBack();
  const [items, setItems] = useState(zipNotifications.teacher);
  const onRead = () => toast("Marked as read");
  const onDelete = (id: string) => {
    setItems((l) => l.filter((x) => x.id !== id));
    toast("Deleted");
  };
  if (drawer)
    return (
      <DrawerPage title="Notifications" subtitle="Swipe right to mark read · swipe left to delete">
        {() => <NotificationSwipeList items={zipNotifications.parent} onRead={onRead} onDelete={noop} />}
      </DrawerPage>
    );
  return <NotificationsScreen items={items} onRead={onRead} onDelete={onDelete} onBack={onBack} />;
}

function RecordingsPreview() {
  return <RecordingsScreen onBack={usePreviewBack()} />;
}

function MessagesPreview() {
  return <MessagesScreen onNewMessage={noop} onBack={usePreviewBack()} />;
}

function Appearance({ student = true }: { student?: boolean }) {
  const [theme, setTheme] = useState<ThemePref>("system");
  const [style, setStyle] = useState<StudentStyle>("clean");
  return (
    <AppearanceScreen
      theme={theme}
      onThemeChange={setTheme}
      studentStyle={student ? style : undefined}
      onStudentStyleChange={student ? setStyle : undefined}
      onBack={usePreviewBack()}
    />
  );
}

function Preferences() {
  const toast = useToast();
  const [theme, setTheme] = useState<ThemePref>("system");
  const [style, setStyle] = useState<StudentStyle>("clean");
  return (
    <PreferencesScreen
      theme={theme}
      onThemeChange={setTheme}
      studentStyle={style}
      onStudentStyleChange={setStyle}
      onSave={() => toast("Preferences updated for this preview")}
      onBack={usePreviewBack()}
    />
  );
}

function Language() {
  const [lang, setLang] = useState<AppLanguage>("English");
  return <LanguageScreen value={lang} onChange={setLang} onBack={noop} />;
}

function Profile({ role = "parent" }: { role?: keyof typeof profiles }) {
  const toast = useToast();
  const label = role[0]!.toUpperCase() + role.slice(1);
  const [ctx, setCtx] = useState("school");
  const t = profileDrawerTitles(label);
  return (
    <DrawerPage title={t.title} subtitle={t.subtitle}>
      {() => (
        <ProfileDrawer
          profile={profiles[role]}
          roleLabel={label}
          onChangePhoto={() => toast("Photo updated")}
          onEdit={noop}
          contexts={role === "student" ? studentContexts : undefined}
          contextId={ctx}
          onSelectContext={setCtx}
        />
      )}
    </DrawerPage>
  );
}

function ProfileEdit() {
  const toast = useToast();
  return (
    <DrawerPage title="Edit profile" subtitle="Email can’t be changed">
      {() => (
        <ProfileEditDrawer
          profile={profiles.parent}
          onChangePhoto={() => toast("Photo updated")}
          onSave={() => toast("Profile saved")}
          onToast={toast}
        />
      )}
    </DrawerPage>
  );
}

function Roles() {
  const toast = useToast();
  const [role, setRole] = useState("parent");
  return (
    <DrawerPage title={roleSwitcherLabels.title} subtitle={roleSwitcherLabels.sub}>
      {(close) => (
        <RoleSwitcherDrawer
          current={role}
          onSelect={(id) => {
            setRole(id);
            close();
            toast(`Switched to ${id[0]!.toUpperCase() + id.slice(1)} view`);
          }}
        />
      )}
    </DrawerPage>
  );
}

function Delete() {
  const toast = useToast();
  return (
    <DrawerPage title={deleteAccountLabels.title} subtitle={deleteAccountLabels.sub}>
      {(close) => (
        <DeleteAccountDrawer
          onToast={toast}
          onConfirm={() => {
            close();
            toast("Account deletion requested (preview)");
          }}
        />
      )}
    </DrawerPage>
  );
}

function DocsDrawer() {
  const { docs, onUpload } = useDocs("teacher");
  return (
    <DrawerPage title="My documents" subtitle={docsDrawerSubtitle(docs)}>
      {() => <DocumentsList docs={docs} onUpload={onUpload} />}
    </DrawerPage>
  );
}

function Upload() {
  const toast = useToast();
  const [file, setFile] = useState<string | null>(null);
  return (
    <DrawerPage title={uploadFormLabels.title} subtitle={uploadFormLabels.sub}>
      {(close) => (
        <UploadForm
          fileName={file}
          onPickFile={() => setFile("reading-pages-24-28.pdf")}
          onDownload={() => toast("Worksheet downloaded")}
          onSubmit={() => {
            close();
            toast("Homework submitted");
          }}
        />
      )}
    </DrawerPage>
  );
}

function AppStates() {
  const toast = useToast();
  return (
    <DrawerPage title={appStatesLabels.title} subtitle={appStatesLabels.sub}>
      {() => <AppStatesForm onRetry={() => toast("Retrying connection…")} onRetryUpload={() => toast("Upload queued for retry")} />}
    </DrawerPage>
  );
}

function Classroom({ live }: { live: boolean }) {
  return (
    <DrawerPage title={classroomLabels.title} subtitle={classroomLabels.sub}>
      {() => (
        <ClassroomStateForm
          session={live ? { name: "Quran Level 4", teacher: "Ust. Mariam", time: "17:00", elapsed: 754, remaining: 2846 } : null}
        />
      )}
    </DrawerPage>
  );
}

function Message() {
  const toast = useToast();
  return (
    <DrawerPage title={messageFormLabels.title} subtitle={messageFormLabels.sub}>
      {(close) => (
        <MessageForm
          onSend={() => {
            close();
            toast("Message sent");
          }}
        />
      )}
    </DrawerPage>
  );
}

const page = (render: () => React.ReactElement): PreviewPage => ({
  tab: "more",
  render: () => <ToastProvider>{render()}</ToastProvider>,
});

/** Mock-data preview pages for the shared screens / drawers. Key = ?page= value. */
export const pages: Record<string, PreviewPage> = {
  toast: { tab: "more", render: () => <Toast message="Preferences updated for this preview" visible /> },
  more: page(() => <More />),
  "more-teacher": page(() => <More role="teacher" />),
  "more-tutor": page(() => <More role="tutor" />),
  documents: page(() => <Documents />),
  recordings: page(() => <RecordingsPreview />),
  messages: page(() => <MessagesPreview />),
  notifications: page(() => <Notifications />),
  appearance: page(() => <Appearance />),
  "appearance-adult": page(() => <Appearance student={false} />),
  preferences: page(() => <Preferences />),
  language: page(() => <Language />),
  profile: page(() => <Profile />),
  "profile-student": page(() => <Profile role="student" />),
  "profile-edit": page(() => <ProfileEdit />),
  account: page(() => (
    <DrawerPage title="Parent account" subtitle="Account, preferences and security">
      {() => <AccountDrawer />}
    </DrawerPage>
  )),
  roles: page(() => <Roles />),
  delete: page(() => <Delete />),
  docs: page(() => <DocsDrawer />),
  "drawer-notifications": page(() => <Notifications drawer />),
  upload: page(() => <Upload />),
  "app-states": page(() => <AppStates />),
  classroom: page(() => <Classroom live />),
  "classroom-off": page(() => <Classroom live={false} />),
  message: page(() => <Message />),
};

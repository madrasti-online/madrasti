import React, { useEffect, useRef, useState } from "react";
import { Animated, Text, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { TutorBankForm, TutorBankPage } from "../../screens/tutor/TutorBank";
import { TutorCalendar } from "../../screens/tutor/TutorCalendar";
import { TutorCashout } from "../../screens/tutor/TutorCashout";
import { Button } from "../../components/ui";
import { TutorClasses } from "../../screens/tutor/TutorClasses";
import {
  TutorCancelSessionDrawer,
  TutorCreateClassDrawer,
  tutorCancelDrawerTitle,
  tutorCreateDrawerTitle,
} from "../../screens/tutor/TutorDrawers";
import { TutorHome } from "../../screens/tutor/TutorHome";
import { TutorMarket } from "../../screens/tutor/TutorMarket";
import { TutorMore } from "../../screens/tutor/TutorMore";
import { useI18n } from "../../i18n";
import { MenuLink } from "../../screens/shared/menu";
import { usePreviewGo, usePreviewNav } from "../previewNav";
import { TutorProfit } from "../../screens/tutor/TutorProfit";
import { tutorBalance, type TutorBank, type TutorClass, type TutorPayout, type TutorSale, type TutorSession } from "../../screens/tutor/model";
import { useTheme } from "../../theme/ThemeContext";
import type { PreviewPage } from "./types";

const noop = () => undefined;

/* ---- zip mock data (madrasti.js `tutorData`, `staffProfiles.tutor`, `staffDocs.tutor`) ---- */

const tutorClasses: TutorClass[] = [
  { id: "t1", name: "GCSE Arabic Booster", level: "Intermediate", mode: "Online", day: 1, time: "18:00", mins: 60, price: 15, seats: 8, booked: 6, listed: true },
  { id: "t2", name: "Tajweed for Beginners", level: "Beginner", mode: "Online", day: 2, time: "17:00", mins: 45, price: 12, seats: 10, booked: 9, listed: true },
  { id: "t3", name: "1:1 Quran Hifz Coaching", level: "All levels", mode: "In person", day: 4, time: "16:30", mins: 30, price: 25, seats: 1, booked: 1, listed: false },
];

const sales: TutorSale[] = [
  { id: "sale-1", classId: "t1", name: "GCSE Arabic Booster", date: "2026-12-02", seats: 6, gross: 90, fee: 9 },
  { id: "sale-2", classId: "t2", name: "Tajweed for Beginners", date: "2026-12-01", seats: 9, gross: 108, fee: 10.8 },
  { id: "sale-3", classId: "t3", name: "1:1 Quran Hifz Coaching", date: "2026-11-30", seats: 1, gross: 25, fee: 2.5 },
];

const weekly: [string, number][] = [
  ["2 Nov", 142.2],
  ["9 Nov", 168.3],
  ["16 Nov", 151.2],
  ["23 Nov", 189],
  ["30 Nov", 176.4],
];

const tutorProfile = { name: "Karim Haddad", country: "United Kingdom", city: "London" };

/** staffDocs.tutor: dbs pending, id approved, addr missing, cert missing → 2 need action. */
const docsToDo = 2;

/** Not in the zip's initial data (it starts with no bank): what `saveTutorBank()` stores for a sample bank account. */
const sampleBank: TutorBank = { method: "bank", holder: "Karim Haddad", bankName: "Barclays", last4: "4321", sortLast2: "56" };

/** zip `sessionList()` for the tutor: t1 live since 8 min ago, t2 starts in 10 min, others on their weekday. */
const demoLiveStart = Date.now() - 8 * 60 * 1000;
const demoUpcomingStart = Date.now() + 10 * 60 * 1000;
function sessionList(classes: TutorClass[], cancellations: Record<string, string> = {}): (TutorSession & { teacher: string })[] {
  return classes.map((c) => {
    const start = new Date();
    const [h = 0, m = 0] = c.time.split(":").map(Number);
    start.setDate(start.getDate() + ((c.day - start.getDay() + 7) % 7));
    start.setHours(h, m, 0, 0);
    const startedAt = c.id === "t1" ? demoLiveStart : c.id === "t2" ? demoUpcomingStart : start.getTime();
    const now = Date.now();
    const cancelMessage = cancellations[c.id + ":" + startedAt];
    return {
      ...c,
      teacher: tutorProfile.name,
      startedAt,
      day: new Date(startedAt).getDay(),
      time: new Date(startedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      status: cancelMessage ? "cancelled" : now < startedAt ? "scheduled" : now < startedAt + c.mins * 60000 ? "live" : "ended",
      cancelMessage,
    };
  });
}

/* ---- preview chrome: `.toast` and an inline `.drawer` ---- */

function useToast() {
  const [msg, setMsg] = useState("");
  const op = useRef(new Animated.Value(0)).current;
  const show = (m: string) => {
    setMsg(m);
    Animated.sequence([
      Animated.timing(op, { toValue: 1, duration: 250, useNativeDriver: false }),
      Animated.delay(1800),
      Animated.timing(op, { toValue: 0, duration: 250, useNativeDriver: false }),
    ]).start();
  };
  const node = <ToastView msg={msg} opacity={op} />;
  return { show, node };
}

function ToastView({ msg, opacity }: { msg: string; opacity: Animated.Value }) {
  const { colors } = useTheme();
  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: "absolute", left: 0, right: 0, top: 8, alignItems: "center", opacity, zIndex: 40 }}
    >
      <View style={{ backgroundColor: colors.solid, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16, flexDirection: "row", gap: 8, alignItems: "center", maxWidth: "88%" }}>
        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: colors.saffron, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 11, color: colors.ink }}>✓</Text>
        </View>
        <Text style={{ color: colors.onSolid, fontSize: 12, fontWeight: "600" }}>{msg}</Text>
      </View>
    </Animated.View>
  );
}

function DrawerPreview({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    // `.drawer` spans the shell edge to edge (left/right 0), so cancel the page's 16px padding.
    <View style={{ marginHorizontal: -16, backgroundColor: colors.bg, borderRadius: 32, borderWidth: 1, borderColor: colors.line, overflow: "hidden" }}>
      <View style={{ alignItems: "center", paddingTop: 9 }}>
        <View style={{ width: 42, height: 5, borderRadius: 9, backgroundColor: colors.line }} />
      </View>
      <View style={{ paddingTop: 22 - 14, paddingHorizontal: 18, paddingBottom: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <View style={{ flexShrink: 1 }}>
          <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink }}>{title}</Text>
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 3 }}>{sub}</Text>
        </View>
        <View style={{ width: 40, height: 40, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, alignItems: "center", justifyContent: "center" }}>
          <Icon name="close" size={18} color={colors.ink} strokeWidth={1.9} />
        </View>
      </View>
      <View style={{ paddingTop: 4, paddingHorizontal: 18, paddingBottom: 28 }}>{children}</View>
    </View>
  );
}

/* ---- stateful demos (behave like the zip: toggles, day picker, cancellation, cash-out) ---- */

function HomeDemo() {
  const toast = useToast();
  const [cancellations, setCancellations] = useState<Record<string, string>>({});
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const today = sessionList(tutorClasses, cancellations).filter((c) => c.day === new Date().getDay() && c.mode === "Online");
  const [cancelId, setCancelId] = useState<string | null>(null);
  const cancelling = today.find((c) => c.id === cancelId);
  return (
    <View>
      {toast.node}
      <TutorHome
        tutorName={tutorProfile.name}
        classes={tutorClasses}
        todaySessions={today}
        onCreateClass={noop}
        onProfit={noop}
        onCalendar={noop}
        onClasses={noop}
        onMarket={noop}
        onJoin={noop}
        onCancelSession={setCancelId}
      />
      {cancelling ? (
        <View style={{ marginTop: 22 }}>
          <DrawerPreview {...tutorCancelDrawerTitle(cancelling)}>
            <TutorCancelSessionDrawer
              onKeep={() => setCancelId(null)}
              onConfirm={(m) => {
                setCancellations((x) => ({ ...x, [cancelling.id + ":" + cancelling.startedAt]: m }));
                setCancelId(null);
                toast.show("Demo class cancelled — message not sent");
              }}
            />
          </DrawerPreview>
        </View>
      ) : null}
    </View>
  );
}

function ClassesDemo() {
  const toast = useToast();
  const [classes, setClasses] = useState(tutorClasses);
  return (
    <View>
      {toast.node}
      <Button label="Test classroom" variant="secondary" onPress={noop} />
      <TutorClasses
        classes={classes}
        onCreateClass={noop}
        onToggleListing={(id) => {
          const c = classes.find((x) => x.id === id);
          if (!c) return;
          setClasses(classes.map((x) => (x.id === id ? { ...x, listed: !x.listed } : x)));
          toast.show(!c.listed ? "Listed in market" : "Removed from market");
        }}
      />
    </View>
  );
}

function CalendarDemo() {
  const [day, setDay] = useState(new Date().getDay());
  return (
    <TutorCalendar sessions={sessionList(tutorClasses)} day={day} onSelectDay={setDay} onBack={noop} onJoin={noop} onCancelSession={noop} />
  );
}

function CashoutDemo() {
  const toast = useToast();
  const [payouts, setPayouts] = useState<TutorPayout[]>([]);
  return (
    <View>
      {toast.node}
      <TutorCashout
        balance={tutorBalance(sales, payouts)}
        bank={null}
        payouts={payouts}
        onBack={noop}
        onBankDetails={noop}
        onRequest={(amount) => {
          setPayouts((p) => [{ id: "DEMO-" + (p.length + 1), amount, date: new Date().toISOString().slice(0, 10) }, ...p]);
          toast.show("Demo cash-out request recorded — no transfer");
        }}
        onInvalid={toast.show}
      />
    </View>
  );
}

function BankDemo({ initial, edit }: { initial: TutorBank | null; edit?: boolean }) {
  const toast = useToast();
  const [bank, setBank] = useState<TutorBank | null>(initial);
  const [editing, setEditing] = useState(Boolean(edit) || !initial);
  return (
    <View>
      {toast.node}
      {bank && !editing ? (
        <TutorBankPage bank={bank} onBack={noop} onEdit={() => setEditing(true)} />
      ) : (
        <TutorBankForm
          bank={bank}
          profile={tutorProfile}
          onBack={noop}
          onSave={(next) => {
            setBank(next);
            setEditing(false);
            toast.show("Demo payout details saved — nothing connected");
          }}
        />
      )}
    </View>
  );
}

function CreateDrawerDemo() {
  const toast = useToast();
  return (
    <View>
      {toast.node}
      <DrawerPreview {...tutorCreateDrawerTitle()}>
        <TutorCreateClassDrawer onCreate={() => toast.show("Class created")} onInvalid={toast.show} />
      </DrawerPreview>
    </View>
  );
}

function CancelDrawerDemo() {
  const toast = useToast();
  const s = sessionList(tutorClasses).find((c) => c.id === "t1")!;
  return (
    <View>
      {toast.node}
      <DrawerPreview {...tutorCancelDrawerTitle(s)}>
        <TutorCancelSessionDrawer onKeep={noop} onConfirm={() => toast.show("Demo class cancelled — message not sent")} />
      </DrawerPreview>
    </View>
  );
}

function CancelledCardDemo() {
  const t1 = sessionList(tutorClasses).find((c) => c.id === "t1")!;
  const cancellations = { [t1.id + ":" + t1.startedAt]: "Sorry, I am unwell today. We will catch up next week." };
  const today = sessionList(tutorClasses, cancellations).filter((c) => c.day === new Date().getDay() && c.mode === "Online");
  return (
    <TutorHome
      tutorName={tutorProfile.name}
      classes={tutorClasses}
      todaySessions={today}
      onCreateClass={noop}
      onProfit={noop}
      onCalendar={noop}
      onClasses={noop}
      onMarket={noop}
      onJoin={noop}
      onCancelSession={noop}
    />
  );
}

function TutorMorePreview() {
  const { t } = useI18n();
  const go = usePreviewGo();
  const nav = usePreviewNav();
  return (
    <View>
      <TutorMore name={tutorProfile.name} docsToDo={docsToDo} onNavigate={go} />
      <MenuLink icon="file" title={t("nav.tasks")} subtitle={t("more.hint.homework_student")} onPress={() => go("homework")} />
      <MenuLink icon="shield" title={t("more.safety")} subtitle={t("more.safety_sub")} onPress={() => go("safety")} />
      <View style={{ marginTop: 18 }}>
        <Button label={t("auth.logout")} variant="secondary" onPress={() => nav?.logout()} />
      </View>
    </View>
  );
}

/** Mock-data preview pages for the "tutor" role (private teacher). Key = ?page= value. */
export const pages: Record<string, PreviewPage> = {
  home: { tab: "home", render: () => <HomeDemo /> },
  "home-cancelled": { tab: "home", render: () => <CancelledCardDemo /> },
  classes: { tab: "classes", render: () => <ClassesDemo /> },
  calendar: { tab: "availability", render: () => <CalendarDemo /> },
  market: { tab: "market", render: () => <TutorMarket classes={tutorClasses} onCreateClass={noop} /> },
  profit: {
    tab: "",
    render: () => <TutorProfit classes={tutorClasses} sales={sales} payouts={[]} weekly={weekly} onBack={noop} onCashout={noop} />,
  },
  cashout: { tab: "", render: () => <CashoutDemo /> },
  bank: { tab: "", render: () => <BankDemo initial={null} /> },
  "bank-saved": { tab: "", render: () => <BankDemo initial={sampleBank} /> },
  bankedit: { tab: "", render: () => <BankDemo initial={sampleBank} edit /> },
  more: {
    tab: "more",
    render: () => <TutorMorePreview />,
  },
  "drawer-create": { tab: "home", render: () => <CreateDrawerDemo /> },
  "drawer-cancel": { tab: "home", render: () => <CancelDrawerDemo /> },
};
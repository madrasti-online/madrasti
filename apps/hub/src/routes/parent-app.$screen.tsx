import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  Home, Users, MessageCircle, CreditCard, UserRound, Bell, Globe, ChevronLeft, ChevronRight,
  CalendarCheck, BookOpen, MoreHorizontal, Megaphone, Sparkles, PencilLine, BarChart3, Video,
  CalendarDays, ShoppingBag, FileText, Settings, ExternalLink, LogOut, Send, Upload, Check, Plus,
} from "lucide-react";
import logo from "@/assets/madrasti-logo.png.asset.json";
import { isSignedIn, signOut } from "@/lib/parent-session";

export const Route = createFileRoute("/parent-app/$screen")({ head: ({ params }) => ({ meta: [
  { title: `${params.screen.replace(/-/g, " ")} — Madrasti parent app` }, { name: "description", content: `Your children's ${params.screen.replace(/-/g, " ")} in the Madrasti parent app.` },
  { property: "og:title", content: `${params.screen.replace(/-/g, " ")} — Madrasti parent app` }, { property: "og:description", content: "School life and learning updates for your family." },
  { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
] }), component: Screen });

type S = string;
const go = (screen: S) => ({ to: "/parent-app/$screen" as const, params: { screen } });

function Screen() {
  const { screen } = Route.useParams();
  const nav = useNavigate();
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!isSignedIn()) nav({ to: "/parent-app", replace: true });
    else setOk(true);
  }, [nav]);
  if (!ok) return null;
  const view = (screens[screen] ?? screens["home"])!;
  const tab = ["home", "children", "messages", "fees", "account"].includes(screen) ? screen : "";
  return (
    <>
      <div key={screen} className="flex-1 overflow-y-auto pb-28 animate-in fade-in slide-in-from-right-4 duration-300">{view()}</div>
      <TabBar active={tab} />
    </>
  );
}

function TabBar({ active }: { active: S }) {
  const tabs: [S, typeof Home, string][] = [["home", Home, "Home"], ["children", Users, "Children"], ["messages", MessageCircle, "Messages"], ["fees", CreditCard, "Fees"], ["account", UserRound, "Account"]];
  return (
    <nav className="absolute inset-x-3 bottom-3 flex justify-around rounded-3xl border bg-card/95 px-2 py-2 shadow-xl backdrop-blur">
      {tabs.map(([s, I, l]) => (
        <Link key={s} {...go(s)} className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-semibold transition-colors ${active === s ? "bg-secondary text-primary" : "text-muted-foreground"}`}>
          <I className="h-5 w-5" />{l}
        </Link>
      ))}
    </nav>
  );
}

function Header({ title, sub, back = "home" }: { title: string; sub?: string; back?: S }) {
  return (
    <div className="px-5 pt-10">
      <Link {...go(back)} className="inline-flex items-center gap-1 text-sm font-semibold text-primary"><ChevronLeft className="h-4 w-4" />Back</Link>
      <h1 className="mt-3 text-[28px] font-extrabold leading-tight">{title}</h1>
      {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
    </div>
  );
}
const TabHeader = ({ title, sub }: { title: string; sub: string }) => (
  <div className="px-5 pt-12"><h1 className="text-[28px] font-extrabold">{title}</h1><p className="text-sm text-muted-foreground">{sub}</p></div>
);
const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div className={`rounded-3xl border bg-card p-5 ${className}`}>{children}</div>;
const Body = ({ children }: { children: ReactNode }) => <div className="mt-5 space-y-3 px-5">{children}</div>;
const Pill = ({ children, tone = "ok" }: { children: ReactNode; tone?: "ok" | "warn" | "bad" }) => (
  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tone === "ok" ? "bg-secondary text-primary" : tone === "warn" ? "bg-accent/30 text-accent-foreground" : "bg-destructive/15 text-destructive"}`}>{children}</span>
);
const Btn = ({ children, to }: { children: ReactNode; to?: S }) =>
  to ? <Link {...go(to)} className="mt-4 block rounded-2xl bg-primary py-3.5 text-center font-bold text-primary-foreground">{children}</Link>
     : <button className="mt-4 w-full rounded-2xl bg-primary py-3.5 font-bold text-primary-foreground active:scale-[0.98]">{children}</button>;
function Row({ icon: I, label, to, right }: { icon: typeof Home; label: string; to?: S; right?: ReactNode }) {
  const inner = (<><span className="grid h-10 w-10 place-items-center rounded-2xl bg-secondary text-primary"><I className="h-5 w-5" /></span><span className="flex-1 font-semibold">{label}</span>{right ?? <ChevronRight className="h-5 w-5 text-muted-foreground" />}</>);
  return to ? <Link {...go(to)} className="flex items-center gap-3 py-3">{inner}</Link> : <div className="flex items-center gap-3 py-3">{inner}</div>;
}
const Avatar = ({ t, tone = "bg-primary" }: { t: string; tone?: string }) => <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl font-bold text-primary-foreground ${tone}`}>{t}</div>;
const Bar = ({ p }: { p: number }) => <div className="mt-2 h-2.5 rounded-full bg-secondary"><div className="bar-grow h-full rounded-full bg-gradient-to-r from-primary to-glow" style={{ width: `${p}%` }} /></div>;

function Toggle({ on: init }: { on: boolean }) {
  const [on, set] = useState(init);
  return <button aria-label="toggle" onClick={() => set(!on)} className={`h-7 w-12 rounded-full p-1 transition-colors ${on ? "bg-primary" : "bg-border"}`}><span className={`block h-5 w-5 rounded-full bg-card shadow transition-transform ${on ? "translate-x-5" : ""}`} /></button>;
}

function Chat() {
  const [msgs, setMsgs] = useState([{ me: false, t: "Yousef did very well today. Please revise ayah 12–18 before next week.", at: "11:06" }, { me: true, t: "Thank you. We will revise tonight.", at: "11:18" }]);
  const [v, setV] = useState("");
  return (
    <div className="flex min-h-full flex-col">
      <Header title="Ust. Mariam" sub="Quran Level 4" back="messages" />
      <div className="flex-1 space-y-3 px-5 pt-6">
        {msgs.map((m, i) => (
          <div key={i} className={`max-w-[80%] rounded-3xl px-4 py-3 text-[15px] animate-in fade-in slide-in-from-bottom-2 ${m.me ? "ml-auto rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-card border"}`}>
            {m.t}<div className="mt-1 text-[10px] opacity-60">{m.at}</div>
          </div>
        ))}
      </div>
      <form className="mx-5 mt-6 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!v.trim()) return; setMsgs([...msgs, { me: true, t: v, at: "now" }]); setV(""); }}>
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="Write a message…" className="flex-1 rounded-2xl border bg-card px-4 py-3 outline-none focus:border-primary" />
        <button aria-label="Send" className="grid h-12 w-12 place-items-center rounded-2xl bg-primary text-primary-foreground"><Send className="h-5 w-5" /></button>
      </form>
    </div>
  );
}

function SignOutRow() {
  const nav = useNavigate();
  return <button onClick={() => { signOut(); nav({ to: "/parent-app", replace: true }); }} className="flex w-full items-center gap-3 py-3 text-destructive"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-destructive/10"><LogOut className="h-5 w-5" /></span><span className="flex-1 text-left font-semibold">Sign out</span></button>;
}

const screens: Record<S, () => ReactNode> = {
  home: () => (
    <>
      <div className="relative overflow-hidden rounded-b-[2.5rem] bg-gradient-to-br from-primary to-deep px-5 pb-8 pt-10 text-primary-foreground">
        <div className="absolute -right-10 top-0 h-40 w-40 rounded-full bg-glow/40 blur-3xl animate-blob" />
        <div className="relative flex items-center justify-between">
          <div className="rounded-2xl bg-card px-3 py-1.5"><img src={logo.url} alt="Madrasti" className="h-8" /></div>
          <div className="flex gap-2">
            <Link {...go("settings")} aria-label="Language" className="grid h-10 w-10 place-items-center rounded-2xl bg-primary-foreground/15"><Globe className="h-5 w-5" /></Link>
            <Link {...go("messages")} aria-label="Notifications" className="relative grid h-10 w-10 place-items-center rounded-2xl bg-primary-foreground/15"><Bell className="h-5 w-5" /><span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent" /></Link>
          </div>
        </div>
        <h1 className="relative mt-6 text-2xl font-extrabold">Assalamu alaikum, Omar 👋</h1>
        <p className="relative text-sm opacity-80">Saturday · Al Noor Weekend School</p>
        <Link {...go("quran")} className="relative mt-5 flex items-center gap-3 rounded-3xl bg-card p-4 text-card-foreground shadow-xl">
          <Avatar t="YS" />
          <div className="flex-1"><b>Yousef Saleh</b><div className="text-xs text-muted-foreground">Quran Level 4 · Arabic A2</div></div>
          <div className="text-right text-xs"><div className="text-muted-foreground">Attendance</div><b className="text-lg text-primary">96%</b></div>
        </Link>
      </div>
      <div className="grid grid-cols-4 gap-3 px-5 pt-6">
        {([["attendance", CalendarCheck, "Attendance"], ["quran", BookOpen, "Quran"], ["fees", CreditCard, "Fees"], ["more", MoreHorizontal, "More"]] as const).map(([s, I, l]) => (
          <Link key={s} {...go(s)} className="flex flex-col items-center gap-2 text-xs font-semibold"><span className="grid h-14 w-14 place-items-center rounded-3xl bg-secondary text-primary transition-transform active:scale-90"><I className="h-6 w-6" /></span>{l}</Link>
        ))}
      </div>
      <Body>
        <h2 className="pt-2 text-lg font-bold">Today</h2>
        <Card className="flex items-center justify-between"><div><b>Quran Level 4</b><div className="text-xs text-muted-foreground">09:30 · Room 2 · Ust. Mariam</div></div><Pill>Present</Pill></Card>
        <Card className="flex items-center justify-between"><div><b>Arabic A2</b><div className="text-xs text-muted-foreground">10:30 · Room 5 · Mr Khalid</div></div><Pill tone="warn">10:30</Pill></Card>
        <h2 className="pt-2 text-lg font-bold">Latest updates</h2>
        <Card><div className="flex gap-3"><Megaphone className="h-5 w-5 shrink-0 text-primary" /><div><b>School starts at 10:30 next Sunday</b><div className="text-xs text-muted-foreground">Translated automatically from English · 2h ago</div></div></div></Card>
        <Card className="bg-secondary"><div className="flex gap-3"><Sparkles className="h-5 w-5 shrink-0 text-primary" /><div><b>Great work!</b><div className="text-sm text-muted-foreground">Yousef completed Al-Mulk ayah 1–18. Next: ayah 19–24</div></div></div></Card>
      </Body>
    </>
  ),
  children: () => (
    <>
      <TabHeader title="My children" sub="Learning, attendance, reports and school life." />
      <Body>
        {[["YS", "Yousef Saleh", "Age 10 · Quran L4", ["quran", "attendance", "homework", "reports"]], ["LS", "Layla Saleh", "Age 7 · Arabic A1", ["homework", "attendance"]]].map(([a, n, s, links], i) => (
          <Card key={n as string}>
            <div className="flex items-center gap-3"><Avatar t={a as string} tone={i ? "bg-accent" : "bg-primary"} /><div className="flex-1"><b>{n}</b><div className="text-xs text-muted-foreground">{s}</div></div><Pill>Active</Pill></div>
            <div className="mt-4 grid grid-cols-2 gap-2">{(links as string[]).map((l) => <Link key={l} {...go(l)} className="rounded-2xl bg-secondary py-2.5 text-center text-sm font-semibold capitalize text-secondary-foreground">{l === "quran" ? "Quran progress" : l}</Link>)}</div>
          </Card>
        ))}
      </Body>
    </>
  ),
  messages: () => (
    <>
      <TabHeader title="Messages" sub="School and teacher conversations." />
      <Body>
        {[["MH", "Ust. Mariam", "Yousef did very well today…", "2"] as string[], ["AN", "Al Noor Office", "Museum trip permission", "11:42"], ["KN", "Mr Khalid", "Arabic homework feedback", "Yesterday"]].map(([a, n, m, r]) => (
          <Link key={n} {...go("chat")} className="flex items-center gap-3 rounded-3xl border bg-card p-4">
            <Avatar t={a!} /><div className="min-w-0 flex-1"><b>{n}</b><div className="truncate text-sm text-muted-foreground">{m}</div></div>
            {r === "2" ? <span className="grid h-6 w-6 place-items-center rounded-full bg-accent text-xs font-bold text-accent-foreground">2</span> : <span className="text-xs text-muted-foreground">{r}</span>}
          </Link>
        ))}
        <Link {...go("chat")} className="flex items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 font-bold text-primary-foreground"><Plus className="h-5 w-5" />New message</Link>
      </Body>
    </>
  ),
  chat: () => <Chat />,
  account: () => (
    <>
      <TabHeader title="Account" sub="Profile, settings, payments and preferences." />
      <Body>
        <Card className="flex items-center gap-3"><Avatar t="OS" /><div><b>Omar Saleh</b><div className="text-sm text-muted-foreground">omar@example.com</div></div></Card>
        <Card className="divide-y py-1">
          <Row icon={CreditCard} label="Fees & payments" to="fees" />
          <Row icon={ShoppingBag} label="School shop" to="shop" />
          <Row icon={CalendarDays} label="Events & trips" to="events" />
          <Row icon={FileText} label="Documents & consent" to="documents" />
          <Row icon={Settings} label="Language & notifications" to="settings" />
          <Link to="/" className="flex items-center gap-3 py-3"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-secondary text-primary"><ExternalLink className="h-5 w-5" /></span><span className="flex-1 font-semibold">Madrasti website</span><ChevronRight className="h-5 w-5 text-muted-foreground" /></Link>
          <SignOutRow />
        </Card>
      </Body>
    </>
  ),
  attendance: () => (
    <>
      <Header title="Attendance" sub="Yousef · this term" />
      <Body>
        <Card className="bg-gradient-to-br from-primary to-deep text-primary-foreground"><div className="text-sm opacity-80">Attendance rate</div><div className="font-display text-5xl font-extrabold">96%</div><div className="text-sm opacity-80">46 present · 1 late · 2 absent</div></Card>
        {[["21 Oct", "Quran + Arabic", "Present"], ["14 Oct", "Quran + Arabic", "Present"], ["7 Oct", "Illness", "Absent"]].map(([d, w, s]) => (
          <Card key={d} className="flex items-center justify-between"><div><b>{d}</b><div className="text-xs text-muted-foreground">{w}</div></div><Pill tone={s === "Absent" ? "bad" : "ok"}>{s}</Pill></Card>
        ))}
      </Body>
    </>
  ),
  quran: () => (
    <>
      <Header title="Quran progress" sub="Yousef · Quran Level 4" />
      <Body>
        <Card className="relative overflow-hidden bg-deep text-deep-foreground">
          <div className="absolute -left-4 -top-6 font-arabic text-8xl opacity-10">الملك</div>
          <div className="relative text-sm opacity-80">Current memorisation</div><div className="relative text-2xl font-extrabold">Surah Al-Mulk</div><div className="relative text-sm opacity-80">Ayah 1–18 complete</div><div className="relative"><Bar p={60} /></div>
        </Card>
        <Card>
          <b>This week</b>
          {[["Memorisation", "1–18 ✓", 100], ["Revision", "Al-Qalam", 80], ["Tajweed", "Very good", 90], ["Next target", "19–24", 0]].map(([k, v, p]) => (
            <div key={k as string} className="mt-3"><div className="flex justify-between text-sm"><span className="text-muted-foreground">{k}</span><b>{v}</b></div>{(p as number) > 0 && <Bar p={p as number} />}</div>
          ))}
        </Card>
        <Card className="bg-accent/20"><b>Teacher note</b><p className="mt-1 text-sm">Excellent focus today. Please revise ayah 12–18 twice before next lesson.</p></Card>
        <Btn to="chat">Message teacher</Btn>
      </Body>
    </>
  ),
  homework: () => (
    <>
      <Header title="Homework" sub="Assignments and Interactive Learning." back="more" />
      <Body>
        <Card>
          <Pill tone="warn">Interactive Learning</Pill>
          <div className="mt-3 font-bold">الواجبات التفاعلية</div>
          <p className="text-sm text-muted-foreground">افتح واجب ابنك/ابنتك وابدأ الدرس من هنا.</p>
          <a
            href="/study/homework"
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 font-bold text-primary-foreground"
          >
            فتح الواجبات التفاعلية
          </a>
        </Card>
        <Card>
          <Pill>Other homework</Pill>
          <div className="mt-3 font-bold">Arabic reading · pages 24–28</div>
          <p className="text-sm text-muted-foreground">Read aloud and complete vocabulary sheet.</p>
          <button type="button" className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-secondary py-3.5 font-bold">
            <Upload className="h-5 w-5" />
            Upload homework
          </button>
        </Card>
      </Body>
    </>
  ),
  reports: () => (
    <>
      <Header title="Reports" sub="Term and learning reports." back="more" />
      <Body>{[["Autumn term report", "Published 18 Oct"], ["Quran progress report", "Published 30 Sep"]].map(([t, d]) => <Card key={t} className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-secondary text-primary"><BarChart3 className="h-5 w-5" /></span><div className="flex-1"><b>{t}</b><div className="text-xs text-muted-foreground">{d}</div></div><button className="text-sm font-bold text-primary">View</button></Card>)}</Body>
    </>
  ),
  fees: () => (
    <>
      <TabHeader title="Fees & payments" sub="Invoices, instalments and receipts." />
      <Body>
        <Card className="bg-gradient-to-br from-accent to-accent/70 text-accent-foreground"><div className="text-sm">Outstanding</div><div className="font-display text-5xl font-extrabold">£45.00</div><div className="text-sm">Term 1 instalment · due 28 Oct</div><button className="mt-4 w-full rounded-2xl bg-deep py-3.5 font-bold text-deep-foreground">Pay now</button></Card>
        <Card><div className="flex justify-between"><b>Term 1 tuition</b><Pill tone="warn">£45 due</Pill></div><div className="mt-1 text-sm text-muted-foreground">£135 paid of £180</div><Bar p={75} /></Card>
        <Card className="flex items-center justify-between"><div><b>Museum trip</b><div className="text-xs text-muted-foreground">Receipt #R1842</div></div><Pill>£18 paid</Pill></Card>
      </Body>
    </>
  ),
  shop: () => (
    <>
      <Header title="School shop" sub="Books, uniforms and gifts." back="more" />
      <div className="mt-5 grid grid-cols-2 gap-3 px-5">
        {[["📘", "Arabic Reader Set", "£16", "Add"], ["📗", "Qaida Book", "£5.50", "Add"], ["👕", "School Hoodie", "£24", "Choose size"], ["🎁", "Achievement Gift", "£8", "Add"]].map(([e, n, p, a]) => (
          <div key={n} className="rounded-3xl border bg-card p-3"><div className="grid h-24 place-items-center rounded-2xl bg-secondary text-5xl">{e}</div><b className="mt-2 block text-sm">{n}</b><div className="text-sm font-bold text-primary">{p}</div><button className="mt-2 w-full rounded-xl bg-primary py-2 text-xs font-bold text-primary-foreground">{a}</button></div>
        ))}
      </div>
    </>
  ),
  events: () => (
    <>
      <Header title="Events & trips" sub="Permissions, bookings and family events." back="more" />
      <Body>
        {[["4 Nov", "Museum trip", "£18 · Coach leaves at 09:00", "Give permission & pay"], ["18 Nov", "Parents evening", "Book a 10 minute teacher slot.", "Book time"]].map(([d, t, s, a]) => (
          <Card key={t}><div className="flex gap-3"><div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-secondary text-center text-xs font-bold leading-tight text-primary">{d}</div><div><b>{t}</b><div className="text-sm text-muted-foreground">{s}</div></div></div><Btn>{a}</Btn></Card>
        ))}
      </Body>
    </>
  ),
  documents: () => (
    <>
      <Header title="Documents" sub="School files and family consent." back="more" />
      <Body>
        <Card className="flex items-center gap-3"><FileText className="h-6 w-6 text-primary" /><div className="flex-1"><b>Photo consent</b><div className="text-xs text-muted-foreground">Yousef</div></div><Pill><Check className="inline h-3 w-3" /> Signed</Pill></Card>
        <Card className="flex items-center gap-3"><FileText className="h-6 w-6 text-primary" /><div className="flex-1"><b>Parent handbook</b><div className="text-xs text-muted-foreground">PDF · 2026</div></div><button className="text-sm font-bold text-primary">Open</button></Card>
      </Body>
    </>
  ),
  settings: () => (
    <>
      <Header title="Settings" sub="Language, currency and notifications." back="account" />
      <Body>
        <Card className="divide-y py-1">
          <Row icon={Globe} label="Language" right={<span className="text-sm text-muted-foreground">English ›</span>} />
          <Row icon={Globe} label="Translation language" right={<span className="text-sm text-muted-foreground">Arabic ›</span>} />
          <Row icon={CreditCard} label="Currency" right={<span className="text-sm text-muted-foreground">GBP £ ›</span>} />
        </Card>
        <Card className="divide-y py-1">
          <Row icon={MessageCircle} label="WhatsApp fallback" right={<Toggle on />} />
          <Row icon={Bell} label="Push notifications" right={<Toggle on />} />
          <Row icon={FileText} label="Email receipts" right={<Toggle on />} />
        </Card>
      </Body>
    </>
  ),
  more: () => (
    <>
      <Header title="More" sub="Everything else from your school." />
      <Body>
        <Card className="divide-y py-1">
          <Row icon={PencilLine} label="Homework" to="homework" />
          <Row icon={BarChart3} label="Reports" to="reports" />
          <Row icon={Video} label="Online classes" to="online" />
          <Row icon={CalendarDays} label="Events & trips" to="events" />
          <Row icon={ShoppingBag} label="Shop" to="shop" />
          <Row icon={FileText} label="Documents" to="documents" />
        </Card>
      </Body>
    </>
  ),
  online: () => (
    <>
      <Header title="Online classes" sub="Live lessons and recordings." back="more" />
      <Body>
        <Card className="bg-deep text-deep-foreground"><Pill tone="bad">● Live in 5 min</Pill><div className="mt-3 text-xl font-bold">Tajweed revision</div><div className="text-sm opacity-80">Ust. Mariam · 30 min</div><button className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-accent py-3.5 font-bold text-accent-foreground"><Video className="h-5 w-5" />Join class</button></Card>
        <Card className="flex items-center justify-between"><div><b>Arabic A2 · recording</b><div className="text-xs text-muted-foreground">Last Saturday · 45 min</div></div><button className="text-sm font-bold text-primary">Watch</button></Card>
      </Body>
    </>
  ),
};

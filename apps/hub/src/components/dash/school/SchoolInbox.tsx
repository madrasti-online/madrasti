import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCheck, Clock, Mail, Megaphone, MessageSquare, PenSquare, RefreshCw, Search, Send, Smartphone, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Chip, Empty, Field, Loading, PageHero, selectCls, useLoad } from "@/components/dash/school/kit";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { tx, useLang } from "@/lib/i18n";
import { st } from "@/lib/tutor-tools-api";

type Msg = {
  id: number;
  mine: boolean;
  author?: string | null;
  subject: string;
  body: string;
  related_child?: string | null;
  is_read: boolean;
  created_at?: string | null;
  confirmation?: { requires: boolean; confirmed: boolean; confirmed_at?: string | null; note?: string | null } | null;
};
type Thread = {
  email: string;
  name: string;
  unread: number;
  last_at?: string | null;
  last_preview: string;
  children: { id: number; name: string; class_name?: string | null }[];
  messages: Msg[];
};
type InboxData = { threads: Thread[]; unread: number; office_email?: string | null };
type Contacts = {
  parents: { email: string; name: string; on_app: boolean; children: { id: number; name: string; class_name?: string | null }[] }[];
  classes: { id: number; name: string }[];
  can_broadcast_all: boolean;
};

export function SchoolInbox() {
  const { lang } = useLang();
  const inbox = useLoad(() => st<InboxData>("/inbox"), []);
  const contacts = useLoad(() => st<Contacts>("/contacts"), []);
  const [active, setActive] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [reply, setReply] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [composing, setComposing] = useState(false);
  const [broadcasting, setBroadcasting] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const threads = inbox.data?.threads ?? [];
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return threads.filter((x) => !t || [x.name, x.email, ...x.children.map((c) => c.name)].some((v) => (v || "").toLowerCase().includes(t)));
  }, [threads, q]);
  const thread = threads.find((t) => t.email === active) ?? null;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [active, thread?.messages.length]);

  const open = async (t: Thread) => {
    setActive(t.email);
    if (t.unread) {
      await st("/inbox/read", { method: "POST", body: JSON.stringify({ email: t.email }) }).catch(() => undefined);
      inbox.setData((d) => (d ? { ...d, unread: Math.max(0, d.unread - t.unread), threads: d.threads.map((x) => (x.email === t.email ? { ...x, unread: 0 } : x)) } : d));
    }
  };

  const send = async (to: string, body: string, opts: { subject?: string; child?: string | null; confirm: boolean }) => {
    setBusy(true);
    try {
      await st("/inbox/send", {
        method: "POST",
        body: JSON.stringify({ to_email: to, body, subject: opts.subject || null, related_child: opts.child || null, require_confirmation: opts.confirm }),
      });
      toast.success(tx("Message sent", "تم إرسال الرسالة"));
      await inbox.reload();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const fmt = (d?: string | null) =>
    d ? new Date(d).toLocaleString(lang === "ar" ? "ar" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

  return (
    <div className="space-y-5">
      <PageHero
        icon={MessageSquare}
        tone="blue"
        title={tx("School messages", "رسائل المدرسة")}
        subtitle={
          inbox.data?.office_email
            ? tx(`Shared inbox for all staff · parents can write to ${inbox.data.office_email}`, `صندوق مشترك لكل الطاقم · يمكن للأهل المراسلة على ${inbox.data.office_email}`)
            : tx("Shared inbox for all staff", "صندوق مشترك لكل الطاقم")
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void inbox.reload()}>
              <RefreshCw className={cn("h-4 w-4", inbox.loading && "animate-spin")} />
            </Button>
            <Button variant="outline" size="sm" onClick={() => setBroadcasting(true)}>
              <Megaphone className="h-4 w-4" /> {tx("Message a class", "رسالة لصف")}
            </Button>
            <Link
              to="/dashboard/$page"
              params={{ page: "reportSafety" }}
              className="inline-flex h-8 items-center rounded-md px-3 text-sm font-semibold text-primary hover:underline"
            >
              {tx("Report a safety concern", "الإبلاغ عن مخاوف تتعلق بالسلامة")}
            </Link>
            <Button size="sm" onClick={() => setComposing(true)}>
              <PenSquare className="h-4 w-4" /> {tx("New message", "رسالة جديدة")}
            </Button>
          </>
        }
      />

      <div className="grid min-h-[560px] overflow-hidden rounded-2xl border bg-card shadow-sm md:grid-cols-[320px_1fr]">
        <aside className={cn("flex min-h-0 flex-col border-e", thread && "hidden md:flex")}>
          <div className="border-b p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("Search parent or child…", "ابحث عن وليّ أمر أو طفل…")} className="ps-8" />
            </div>
            {inbox.data?.unread ? <div className="mt-2 text-xs font-medium text-primary">{tx(`${inbox.data.unread} unread`, `${inbox.data.unread} غير مقروءة`)}</div> : null}
          </div>
          <div className="min-h-0 flex-1 divide-y overflow-y-auto">
            {inbox.loading && !inbox.data ? (
              <Loading />
            ) : !shown.length ? (
              <div className="p-6 text-center text-sm text-muted-foreground">{tx("No conversations yet", "لا توجد محادثات بعد")}</div>
            ) : (
              shown.map((t) => (
                <button
                  key={t.email}
                  type="button"
                  onClick={() => void open(t)}
                  className={cn("flex w-full gap-3 px-3 py-3 text-start transition hover:bg-muted/50", active === t.email && "bg-primary/5")}
                >
                  <div className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-400 to-indigo-600 text-xs font-bold text-white">
                    {(t.name || t.email).slice(0, 2).toUpperCase()}
                    {t.unread ? <span className="absolute -end-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] text-white">{t.unread}</span> : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className={cn("truncate text-sm", t.unread ? "font-bold" : "font-medium")}>{t.name}</span>
                      <span className="shrink-0 text-[10px] text-muted-foreground">{fmt(t.last_at)}</span>
                    </div>
                    {t.children.length ? <div className="truncate text-[11px] text-primary">{t.children.map((c) => c.name).join(" · ")}</div> : null}
                    <div className="truncate text-xs text-muted-foreground">{t.last_preview}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>

        <section className={cn("flex min-h-0 flex-col", !thread && "hidden md:flex")}>
          {!thread ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <Empty icon={MessageSquare} title={tx("Choose a conversation", "اختر محادثة")} hint={tx("Or start a new message to a parent or a whole class.", "أو ابدأ رسالة جديدة لوليّ أمر أو لصف كامل.")} />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b px-4 py-3">
                <Button size="sm" variant="ghost" className="md:hidden" onClick={() => setActive(null)}>
                  <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                </Button>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{thread.name}</div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3 w-3" /> {thread.email}
                    </span>
                    {thread.children.map((c) => (
                      <Chip key={c.id} tone="emerald">
                        {c.name}
                        {c.class_name ? ` · ${c.class_name}` : ""}
                      </Chip>
                    ))}
                  </div>
                </div>
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-muted/20 p-4">
                {thread.messages.map((m) => (
                  <div key={m.id} className={cn("flex", m.mine ? "justify-end" : "justify-start")}>
                    <div className={cn("max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm", m.mine ? "rounded-ee-sm bg-primary text-primary-foreground" : "rounded-es-sm border bg-card")}>
                      {m.subject && !/^re:/i.test(m.subject) ? <div className={cn("mb-0.5 text-xs font-semibold", m.mine ? "text-primary-foreground/80" : "text-muted-foreground")}>{m.subject}</div> : null}
                      <div className="whitespace-pre-wrap break-words">{m.body}</div>
                      <div className={cn("mt-1 flex flex-wrap items-center gap-2 text-[10px]", m.mine ? "text-primary-foreground/70" : "text-muted-foreground")}>
                        {m.mine && m.author ? <span>{m.author}</span> : null}
                        <span>{fmt(m.created_at)}</span>
                        {m.related_child ? <span>· {m.related_child}</span> : null}
                        {m.confirmation ? (
                          m.confirmation.confirmed ? (
                            <span className="inline-flex items-center gap-0.5 font-semibold">
                              <CheckCheck className="h-3 w-3" /> {tx("Confirmed", "تم التأكيد")}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5">
                              <Clock className="h-3 w-3" /> {tx("Awaiting confirmation", "بانتظار التأكيد")}
                            </span>
                          )
                        ) : null}
                      </div>
                      {m.confirmation?.note ? <div className="mt-1 rounded bg-black/10 px-2 py-1 text-xs">{m.confirmation.note}</div> : null}
                    </div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
              <div className="border-t p-3">
                <Textarea
                  rows={2}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder={tx("Write a reply…", "اكتب ردًا…")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && reply.trim()) {
                      void send(thread.email, reply.trim(), { confirm, subject: `Re: ${thread.messages[thread.messages.length - 1]?.subject || ""}` }).then((ok) => ok && setReply(""));
                    }
                  }}
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs">
                    <Switch checked={confirm} onCheckedChange={setConfirm} /> {tx("Ask the parent to confirm", "اطلب من وليّ الأمر التأكيد")}
                  </label>
                  <Button
                    size="sm"
                    disabled={busy || !reply.trim()}
                    onClick={() =>
                      void send(thread.email, reply.trim(), { confirm, subject: `Re: ${thread.messages[thread.messages.length - 1]?.subject || ""}`, child: thread.children.map((c) => c.name).join(", ") }).then(
                        (ok) => ok && setReply(""),
                      )
                    }
                  >
                    <Send className="h-4 w-4 rtl:rotate-180" /> {tx("Send", "إرسال")}
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      <ComposeDialog
        open={composing}
        contacts={contacts.data}
        onClose={() => setComposing(false)}
        onSend={async (to, subject, body, child, conf) => {
          const ok = await send(to, body, { subject, child, confirm: conf });
          if (ok) {
            setComposing(false);
            setActive(to);
          }
        }}
        busy={busy}
      />
      <BroadcastDialog open={broadcasting} contacts={contacts.data} onClose={() => setBroadcasting(false)} onSent={() => void inbox.reload()} />
    </div>
  );
}

function ComposeDialog({
  open,
  contacts,
  onClose,
  onSend,
  busy,
}: {
  open: boolean;
  contacts: Contacts | null;
  onClose: () => void;
  onSend: (to: string, subject: string, body: string, child: string | null, confirm: boolean) => Promise<void>;
  busy: boolean;
}) {
  useLang();
  const [term, setTerm] = useState("");
  const [to, setTo] = useState<Contacts["parents"][number] | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [conf, setConf] = useState(false);
  const list = (contacts?.parents ?? []).filter((p) => !term || [p.name, p.email, ...p.children.map((c) => c.name)].some((v) => v.toLowerCase().includes(term.toLowerCase())));
  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("New message", "رسالة جديدة")}</DialogTitle>
          <DialogDescription>{tx("Find a parent by their name or their child's name.", "ابحث عن وليّ الأمر باسمه أو باسم طفله.")}</DialogDescription>
        </DialogHeader>
        {to ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border bg-muted/30 p-2.5">
            <div className="min-w-0">
              <div className="font-medium">{to.name}</div>
              <div className="truncate text-xs text-muted-foreground">
                {to.email} · {to.children.map((c) => c.name).join(", ")}
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setTo(null)}>
              {tx("Change", "تغيير")}
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border">
            <div className="border-b p-2">
              <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={tx("Search…", "ابحث…")} autoFocus />
            </div>
            <div className="max-h-60 divide-y overflow-y-auto">
              {list.map((p) => (
                <button key={p.email} type="button" onClick={() => setTo(p)} className="flex w-full items-center gap-3 px-3 py-2 text-start text-sm hover:bg-muted/50">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{p.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{p.children.map((c) => `${c.name}${c.class_name ? ` (${c.class_name})` : ""}`).join(", ")}</div>
                  </div>
                  {p.on_app ? <Smartphone className="h-4 w-4 text-emerald-600" /> : <Mail className="h-4 w-4 text-muted-foreground" />}
                </button>
              ))}
              {!list.length ? <div className="p-4 text-center text-sm text-muted-foreground">{tx("No parents found", "لا يوجد أولياء أمور")}</div> : null}
            </div>
          </div>
        )}
        <Field label={tx("Subject", "الموضوع")}>
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label={tx("Message", "الرسالة")}>
          <Textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={conf} onCheckedChange={setConf} /> {tx("Ask the parent to confirm they read it", "اطلب من وليّ الأمر تأكيد القراءة")}
        </label>
        <DialogFooter>
          <Button
            disabled={busy || !to || !body.trim()}
            onClick={() => {
              if (!to) return;
              void onSend(to.email, subject.trim(), body.trim(), to.children.map((c) => c.name).join(", "), conf).then(() => {
                setBody("");
                setSubject("");
                setTo(null);
              });
            }}
          >
            <Send className="h-4 w-4 rtl:rotate-180" /> {tx("Send", "إرسال")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BroadcastDialog({ open, contacts, onClose, onSent }: { open: boolean; contacts: Contacts | null; onClose: () => void; onSent: () => void }) {
  useLang();
  const [target, setTarget] = useState<"class" | "all">("class");
  const [classId, setClassId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [conf, setConf] = useState(true);
  const [busy, setBusy] = useState(false);
  const recipients = useMemo(() => {
    const ps = contacts?.parents ?? [];
    if (target === "all") return ps.length;
    const cname = contacts?.classes.find((c) => String(c.id) === classId)?.name;
    return ps.filter((p) => p.children.some((c) => c.class_name && c.class_name === cname)).length;
  }, [contacts, target, classId]);
  const send = async () => {
    setBusy(true);
    try {
      const r = await st<{ sent: number; in_app: number }>("/messages/broadcast", {
        method: "POST",
        body: JSON.stringify({ target, class_id: classId ? Number(classId) : null, subject, body, require_confirmation: conf }),
      });
      toast.success(tx(`Sent to ${r.sent} families (${r.in_app} on the app)`, `أُرسلت إلى ${r.sent} عائلة (${r.in_app} على التطبيق)`));
      setSubject("");
      setBody("");
      onSent();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("Message a class", "رسالة لصف")}</DialogTitle>
          <DialogDescription>{tx("Each family gets a private message they can reply to.", "تصل كل عائلة رسالة خاصة يمكنها الرد عليها.")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="flex gap-2">
            <select className={cn(selectCls, "flex-1")} value={target === "all" ? "all" : classId} onChange={(e) => (e.target.value === "all" ? setTarget("all") : (setTarget("class"), setClassId(e.target.value)))}>
              <option value="">{tx("Choose a class…", "اختر صفًا…")}</option>
              {contacts?.can_broadcast_all ? <option value="all">{tx("All families in the school", "كل عائلات المدرسة")}</option> : null}
              {(contacts?.classes ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <Chip tone="blue" className="self-center">
              <Users className="h-3 w-3" /> {recipients}
            </Chip>
          </div>
          <Field label={tx("Subject", "الموضوع")}>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={tx("e.g. School trip on Friday", "مثال: رحلة مدرسية يوم الجمعة")} />
          </Field>
          <Field label={tx("Message", "الرسالة")}>
            <Textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={conf} onCheckedChange={setConf} /> {tx("Ask parents to confirm (see who has read it)", "اطلب من الأهل التأكيد (لتعرف من قرأها)")}
          </label>
        </div>
        <DialogFooter>
          <Button disabled={busy || !subject.trim() || !body.trim() || (target === "class" && !classId)} onClick={() => void send()}>
            <Megaphone className="h-4 w-4" /> {tx(`Send to ${recipients} families`, `أرسل إلى ${recipients} عائلة`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

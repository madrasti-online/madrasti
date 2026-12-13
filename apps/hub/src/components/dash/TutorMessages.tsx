import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, Inbox, Mail, Plus, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { tx, useLang } from "@/lib/i18n";
import { sendDirectMessage, tt } from "@/lib/tutor-tools-api";
import { Link } from "@tanstack/react-router";

type Confirmation = { requires: boolean; confirmed: boolean; confirmed_at?: string | null; note?: string | null };
type Msg = {
  id: number;
  mine: boolean;
  subject: string;
  body: string;
  related_child?: string | null;
  is_read: boolean;
  created_at?: string | null;
  confirmation?: Confirmation | null;
};
type Thread = {
  email: string;
  name?: string | null;
  unread: number;
  last_at?: string | null;
  last_preview: string;
  child?: string | null;
  messages: Msg[];
};

const needsMyConfirm = (m: Msg) => !m.mine && !!m.confirmation?.requires && !m.confirmation.confirmed;

/** Conversation inbox for tutors and parents: read, reply, and confirm messages that ask for it. */
export function MessagesInbox({ audience }: { audience: "tutor" | "parent" }) {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [replyConfirm, setReplyConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [composeOpen, setComposeOpen] = useState(false);
  const [compose, setCompose] = useState({ to: "", child: "", subject: "", body: "", confirm: false });

  const load = async () => {
    setLoading(true);
    try {
      const out = await tt<{ threads: Thread[] }>("/inbox");
      setThreads(out.threads);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Load failed", "تعذّر التحميل"));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const current = useMemo(() => threads.find((t) => t.email === active) ?? null, [threads, active]);

  const open = async (email: string) => {
    setActive(email);
    setReply("");
    setReplyConfirm(false);
    setComposeOpen(false);
    const t = threads.find((x) => x.email === email);
    if (t && t.unread > 0) {
      try {
        await tt("/inbox/read", { method: "POST", body: JSON.stringify({ email }) });
        setThreads((all) =>
          all.map((x) => (x.email === email ? { ...x, unread: 0, messages: x.messages.map((m) => ({ ...m, is_read: true })) } : x)),
        );
      } catch {
        /* non-blocking */
      }
    }
  };

  const send = async () => {
    if (!current || !reply.trim()) return;
    const last = current.messages[current.messages.length - 1];
    const subject = last?.subject?.startsWith("Re:") ? last.subject : `Re: ${last?.subject || tx("Your message", "رسالتك")}`;
    setSending(true);
    try {
      await sendDirectMessage(
        {
          recipient_email: current.email,
          subject: subject.slice(0, 250),
          body: reply.trim(),
          related_child: current.child ?? null,
        },
        { requireConfirmation: replyConfirm },
      );
      toast.success(tx("Reply sent", "تم إرسال الرد"));
      setReply("");
      setReplyConfirm(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Send failed", "تعذّر الإرسال"));
    } finally {
      setSending(false);
    }
  };

  const confirmMsg = async (m: Msg) => {
    try {
      await tt(`/messages/${m.id}/confirm`, { method: "POST", body: JSON.stringify({ note: notes[m.id] || null }) });
      toast.success(tx("Confirmed — the sender has been told", "تم التأكيد — تم إخبار المرسل"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not confirm", "تعذّر التأكيد"));
    }
  };

  const sendNew = async () => {
    setSending(true);
    try {
      await sendDirectMessage(
        {
          recipient_email: compose.to.trim(),
          subject: compose.subject.trim(),
          body: compose.body.trim(),
          related_child: compose.child.trim() || null,
        },
        { requireConfirmation: compose.confirm },
      );
      toast.success(tx("Message sent", "تم إرسال الرسالة"));
      setCompose({ to: "", child: "", subject: "", body: "", confirm: false });
      setComposeOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Send failed", "تعذّر الإرسال"));
    } finally {
      setSending(false);
    }
  };

  const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString(isAr ? "ar" : undefined) : "");
  const unreadTotal = threads.reduce((s, t) => s + t.unread, 0);
  const confirmTotal = threads.reduce((s, t) => s + t.messages.filter(needsMyConfirm).length, 0);

  const intro =
    audience === "parent"
      ? tx(
          "Messages from your children’s school and tutors arrive here. Read them and reply in the same conversation. Some messages ask you to confirm (for example a form, a trip or a schedule change) — press “Confirm” and the sender is told.",
          "تصلك هنا رسائل مدرسة أطفالك ومعلميهم. اقرأها وردّ في نفس المحادثة. بعض الرسائل تطلب منك التأكيد (مثل نموذج أو رحلة أو تغيير في الجدول) — اضغط «تأكيد» ويُخبَر المرسل.",
        )
      : tx(
          "This is your inbox. When you message a parent or student (from the Students list), their replies arrive here — read them and answer in the same conversation. To start a new message, open Students and press “Message” next to a student.",
          "هذا صندوق رسائلك. عندما ترسل رسالة لولي أمر أو طالب (من قائمة الطلاب) تصلك ردودهم هنا — اقرأها وردّ في نفس المحادثة. لبدء رسالة جديدة افتح «الطلاب» واضغط «رسالة» بجانب الطالب.",
        );

  return (
    <div className="mx-auto max-w-5xl space-y-4" dir={isAr ? "rtl" : "ltr"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{tx("Messages", "الرسائل")}</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">{intro}</p>
          <p className="mt-2 text-sm">
            <Link to="/dashboard/$page" params={{ page: "reportSafety" }} className="font-semibold text-primary hover:underline">
              {tx("Report a safety concern", "الإبلاغ عن مخاوف تتعلق بالسلامة")}
            </Link>
          </p>
        </div>
        {audience === "parent" ? (
          <Button
            onClick={() => {
              setComposeOpen((v) => !v);
              setActive(null);
            }}
          >
            <Plus className="h-4 w-4" /> {tx("New message", "رسالة جديدة")}
          </Button>
        ) : null}
      </div>

      {confirmTotal ? (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <Clock className="h-4 w-4 shrink-0" />
          {tx(
            `${confirmTotal} message(s) are waiting for your confirmation.`,
            `${confirmTotal} رسالة بانتظار تأكيدك.`,
          )}
        </div>
      ) : null}

      <div className="grid min-h-[420px] gap-4 md:grid-cols-[300px_1fr]">
        <div className="overflow-hidden rounded-2xl border bg-card">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <span className="text-sm font-semibold">
              {tx("Conversations", "المحادثات")}
              {unreadTotal ? <span className="ms-2 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">{unreadTotal}</span> : null}
            </span>
            <Button size="sm" variant="ghost" onClick={() => void load()} aria-label={tx("Refresh", "تحديث")}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
          <ul className="max-h-[520px] divide-y overflow-y-auto">
            {threads.map((t) => {
              const waiting = t.messages.filter(needsMyConfirm).length;
              return (
                <li key={t.email}>
                  <button
                    type="button"
                    onClick={() => void open(t.email)}
                    className={`w-full px-3 py-2.5 text-start hover:bg-muted/50 ${active === t.email ? "bg-primary/5" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{t.name || t.email}</span>
                      <span className="flex items-center gap-1">
                        {waiting ? (
                          <span className="rounded-full bg-amber-200 px-1.5 text-[10px] font-semibold text-amber-950">
                            {tx("Confirm", "تأكيد")}
                          </span>
                        ) : null}
                        {t.unread ? <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{t.unread}</span> : null}
                      </span>
                    </div>
                    {t.child ? <div className="truncate text-xs text-primary">{t.child}</div> : null}
                    <div className="truncate text-xs text-muted-foreground">{t.last_preview}</div>
                  </button>
                </li>
              );
            })}
            {!threads.length ? (
              <li className="px-3 py-10 text-center text-sm text-muted-foreground">
                <Inbox className="mx-auto mb-2 h-6 w-6" />
                {loading ? tx("Loading…", "جارٍ التحميل…") : tx("No messages yet.", "لا توجد رسائل بعد.")}
              </li>
            ) : null}
          </ul>
        </div>

        <div className="flex flex-col rounded-2xl border bg-card">
          {composeOpen ? (
            <div className="space-y-2 p-4">
              <h2 className="font-semibold">{tx("New message", "رسالة جديدة")}</h2>
              <input
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                type="email"
                dir="ltr"
                placeholder={tx("To (email of the school or tutor)", "إلى (بريد المدرسة أو المعلم)")}
                value={compose.to}
                onChange={(e) => setCompose({ ...compose, to: e.target.value })}
              />
              <input
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                placeholder={tx("About which child (optional)", "بخصوص أي طفل (اختياري)")}
                value={compose.child}
                onChange={(e) => setCompose({ ...compose, child: e.target.value })}
              />
              <input
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                placeholder={tx("Subject", "الموضوع")}
                value={compose.subject}
                onChange={(e) => setCompose({ ...compose, subject: e.target.value })}
              />
              <textarea
                className="min-h-[110px] w-full rounded-md border bg-background px-3 py-2 text-sm"
                placeholder={tx("Message", "الرسالة")}
                value={compose.body}
                onChange={(e) => setCompose({ ...compose, body: e.target.value })}
              />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={compose.confirm} onChange={(e) => setCompose({ ...compose, confirm: e.target.checked })} />
                {tx("Ask the recipient to confirm they read it", "اطلب من المستلم تأكيد الاستلام")}
              </label>
              <Button disabled={sending || !compose.to.includes("@") || !compose.subject.trim() || !compose.body.trim()} onClick={() => void sendNew()}>
                <Send className="h-4 w-4" /> {sending ? tx("Sending…", "جارٍ الإرسال…") : tx("Send", "إرسال")}
              </Button>
            </div>
          ) : current ? (
            <>
              <div className="border-b px-4 py-3">
                <div className="flex items-center gap-2 font-semibold">
                  <Mail className="h-4 w-4 text-primary" />
                  {current.name || current.email}
                </div>
                <div className="text-xs text-muted-foreground" dir="ltr">
                  {current.email}
                  {current.child ? ` · ${current.child}` : ""}
                </div>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-4" style={{ maxHeight: 440 }}>
                {current.messages.map((m) => (
                  <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm ${m.mine ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                      {m.subject ? <div className="mb-0.5 text-xs font-semibold opacity-80">{m.subject}</div> : null}
                      <div className="whitespace-pre-wrap" dir="auto">{m.body}</div>
                      <div className="mt-1 text-[10px] opacity-70">
                        {m.mine ? tx("You", "أنت") : current.name || current.email} · {fmt(m.created_at)}
                      </div>

                      {m.confirmation?.requires ? (
                        m.mine ? (
                          <div className={`mt-2 flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs ${m.confirmation.confirmed ? "bg-emerald-100 text-emerald-900" : "bg-white/20"}`}>
                            {m.confirmation.confirmed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                            {m.confirmation.confirmed
                              ? `${tx("Confirmed", "تم التأكيد")} ${fmt(m.confirmation.confirmed_at)}${m.confirmation.note ? ` — ${m.confirmation.note}` : ""}`
                              : tx("Waiting for the recipient to confirm", "بانتظار تأكيد المستلم")}
                          </div>
                        ) : m.confirmation.confirmed ? (
                          <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-emerald-100 px-2 py-1 text-xs text-emerald-900">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {tx("You confirmed this", "لقد أكدت هذه الرسالة")} {fmt(m.confirmation.confirmed_at)}
                          </div>
                        ) : (
                          <div className="mt-2 space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-amber-950">
                            <div className="text-xs font-semibold">{tx("This message asks for your confirmation", "تطلب هذه الرسالة تأكيدك")}</div>
                            <input
                              className="w-full rounded-md border bg-white px-2 py-1 text-xs"
                              placeholder={tx("Optional note (e.g. “Form signed”)", "ملاحظة اختيارية (مثال: «تم توقيع النموذج»)")}
                              value={notes[m.id] || ""}
                              onChange={(e) => setNotes((n) => ({ ...n, [m.id]: e.target.value }))}
                            />
                            <Button size="sm" onClick={() => void confirmMsg(m)}>
                              <CheckCircle2 className="h-3.5 w-3.5" /> {tx("Confirm", "تأكيد")}
                            </Button>
                          </div>
                        )
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-2 border-t p-3">
                <textarea
                  className="min-h-[72px] w-full rounded-md border bg-background px-3 py-2 text-sm"
                  placeholder={tx("Write a reply…", "اكتب ردك…")}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                />
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={replyConfirm} onChange={(e) => setReplyConfirm(e.target.checked)} />
                  {tx("Ask them to confirm this message", "اطلب منهم تأكيد هذه الرسالة")}
                </label>
                <Button disabled={sending || !reply.trim()} onClick={() => void send()}>
                  <Send className="h-4 w-4" /> {sending ? tx("Sending…", "جارٍ الإرسال…") : tx("Send reply", "إرسال الرد")}
                </Button>
              </div>
            </>
          ) : (
            <div className="grid flex-1 place-items-center p-8 text-center text-sm text-muted-foreground">
              {tx("Choose a conversation on the left to read it and reply.", "اختر محادثة من القائمة لقراءتها والرد عليها.")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function TutorMessages() {
  return <MessagesInbox audience="tutor" />;
}

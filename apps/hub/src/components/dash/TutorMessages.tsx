import { useEffect, useMemo, useState } from "react";
import { Inbox, Mail, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { tx, useLang } from "@/lib/i18n";
import { sendDirectMessage, tt } from "@/lib/tutor-tools-api";

type Msg = {
  id: number;
  mine: boolean;
  subject: string;
  body: string;
  related_child?: string | null;
  is_read: boolean;
  created_at?: string | null;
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

export function TutorMessages() {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);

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
      await sendDirectMessage({
        recipient_email: current.email,
        subject: subject.slice(0, 250),
        body: reply.trim(),
        related_child: current.child ?? null,
      });
      toast.success(tx("Reply sent", "تم إرسال الرد"));
      setReply("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Send failed", "تعذّر الإرسال"));
    } finally {
      setSending(false);
    }
  };

  const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString() : "");
  const unreadTotal = threads.reduce((s, t) => s + t.unread, 0);

  return (
    <div className="mx-auto max-w-5xl space-y-4" dir={isAr ? "rtl" : "ltr"}>
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">{tx("Tutors", "المعلمون")}</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{tx("Messages", "الرسائل")}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          {tx(
            "This is your inbox. When you message a parent or student (from the Students list), their replies arrive here — read them and answer in the same conversation. To start a new message, open Students and press “Message” next to a student.",
            "هذا صندوق رسائلك. عندما ترسل رسالة لولي أمر أو طالب (من قائمة الطلاب) تصلك ردودهم هنا — اقرأها وردّ في نفس المحادثة. لبدء رسالة جديدة افتح «الطلاب» واضغط «رسالة» بجانب الطالب.",
          )}
        </p>
      </div>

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
            {threads.map((t) => (
              <li key={t.email}>
                <button
                  type="button"
                  onClick={() => void open(t.email)}
                  className={`w-full px-3 py-2.5 text-start hover:bg-muted/50 ${active === t.email ? "bg-primary/5" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{t.name || t.email}</span>
                    {t.unread ? <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{t.unread}</span> : null}
                  </div>
                  {t.child ? <div className="truncate text-xs text-primary">{t.child}</div> : null}
                  <div className="truncate text-xs text-muted-foreground">{t.last_preview}</div>
                </button>
              </li>
            ))}
            {!threads.length ? (
              <li className="px-3 py-10 text-center text-sm text-muted-foreground">
                <Inbox className="mx-auto mb-2 h-6 w-6" />
                {loading ? tx("Loading…", "جارٍ التحميل…") : tx("No messages yet.", "لا توجد رسائل بعد.")}
              </li>
            ) : null}
          </ul>
        </div>

        <div className="flex flex-col rounded-2xl border bg-card">
          {current ? (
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
              <div className="flex-1 space-y-3 overflow-y-auto p-4" style={{ maxHeight: 420 }}>
                {current.messages.map((m) => (
                  <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.mine ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                      {m.subject ? <div className="mb-0.5 text-xs font-semibold opacity-80">{m.subject}</div> : null}
                      <div className="whitespace-pre-wrap" dir="auto">{m.body}</div>
                      <div className="mt-1 text-[10px] opacity-70">
                        {m.mine ? tx("You", "أنت") : current.name || current.email} · {fmt(m.created_at)}
                      </div>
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

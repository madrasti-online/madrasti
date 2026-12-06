import { useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { tx, useLang } from "@/lib/i18n";
import { sendDirectMessage } from "@/lib/tutor-tools-api";

/** “Message” button for a student/parent row — opens a small compose dialog. */
export function TutorMessageButton({
  email,
  studentName,
  size = "sm",
}: {
  email?: string | null;
  studentName?: string | null;
  size?: "sm" | "default";
}) {
  useLang();
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  if (!email) return null;

  const send = async () => {
    setBusy(true);
    try {
      await sendDirectMessage({
        recipient_email: email,
        subject: subject.trim() || tx("Message from your tutor", "رسالة من معلمك"),
        body: body.trim(),
        related_child: studentName || null,
      });
      toast.success(tx("Message sent — replies will appear in Messages", "تم الإرسال — ستظهر الردود في الرسائل"));
      setOpen(false);
      setSubject("");
      setBody("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Send failed", "تعذّر الإرسال"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        size={size}
        variant="outline"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <MessageSquare className="h-3.5 w-3.5" /> {tx("Message", "رسالة")}
      </Button>
      {open ? (
        <div
          className="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
        >
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-card p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div>
              <h3 className="font-semibold">
                {tx("Message the family of", "رسالة إلى أسرة")} {studentName || email}
              </h3>
              <p className="text-xs text-muted-foreground" dir="ltr">{email}</p>
            </div>
            <input
              className="w-full rounded-md border px-3 py-2 text-sm"
              placeholder={tx("Subject", "الموضوع")}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
            <textarea
              className="min-h-[110px] w-full rounded-md border px-3 py-2 text-sm"
              placeholder={tx("Write your message…", "اكتب رسالتك…")}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>
                {tx("Cancel", "إلغاء")}
              </Button>
              <Button disabled={busy || !body.trim()} onClick={() => void send()}>
                <Send className="h-4 w-4" /> {busy ? tx("Sending…", "جارٍ الإرسال…") : tx("Send", "إرسال")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

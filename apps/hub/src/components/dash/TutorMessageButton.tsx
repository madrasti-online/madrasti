import { useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { tx, useLang } from "@/lib/i18n";
import { sendDirectMessage } from "@/lib/tutor-tools-api";

/** “Message” button for a student/parent row — opens a small compose dialog. */
export function TutorMessageButton({
  email,
  studentName,
  size = "sm",
  label,
  heading,
  defaultSubject,
}: {
  email?: string | null;
  studentName?: string | null;
  size?: "sm" | "default";
  /** Button text (default “Message”). */
  label?: string;
  /** Dialog title (default “Message the family of …”). */
  heading?: string;
  defaultSubject?: string;
}) {
  useLang();
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [needConfirm, setNeedConfirm] = useState(false);

  if (!email) return null;

  const send = async () => {
    setBusy(true);
    try {
      await sendDirectMessage(
        {
          recipient_email: email,
          subject: subject.trim() || defaultSubject || tx("Message from your tutor", "رسالة من معلمك"),
          body: body.trim(),
          related_child: studentName || null,
        },
        { requireConfirmation: needConfirm },
      );
      toast.success(tx("Message sent — replies will appear in Messages", "تم الإرسال — ستظهر الردود في الرسائل"));
      setOpen(false);
      setSubject("");
      setBody("");
      setNeedConfirm(false);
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
        <MessageSquare className="h-3.5 w-3.5" /> {label || tx("Message", "رسالة")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>
              {heading || `${tx("Message the family of", "رسالة إلى أسرة")} ${studentName || email}`}
            </DialogTitle>
            <DialogDescription dir="ltr">{email}</DialogDescription>
          </DialogHeader>
          <input
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            placeholder={tx("Subject", "الموضوع")}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <textarea
            className="min-h-[110px] w-full rounded-md border bg-background px-3 py-2 text-sm"
            placeholder={tx("Write your message…", "اكتب رسالتك…")}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={needConfirm} onChange={(e) => setNeedConfirm(e.target.checked)} />
            {tx("Ask for a confirmation that it was received", "اطلب تأكيدًا باستلام الرسالة")}
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {tx("Cancel", "إلغاء")}
            </Button>
            <Button disabled={busy || !body.trim()} onClick={() => void send()}>
              <Send className="h-4 w-4" /> {busy ? tx("Sending…", "جارٍ الإرسال…") : tx("Send", "إرسال")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

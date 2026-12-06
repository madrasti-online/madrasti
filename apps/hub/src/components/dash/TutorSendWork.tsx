import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { tx, useLang } from "@/lib/i18n";
import { tt } from "@/lib/tutor-tools-api";

export type SentWork = {
  id: number;
  kind: string;
  kind_label: string;
  title: string;
  due_on: string | null;
  created_at: string | null;
};

const inputCls = "mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm";

type InviteResult = { url: string; qr_image_url: string; emailed: boolean };

/** Invite the student to their own login by email, with a QR code that opens the join page. */
function StudentInvite({ bookingId, studentName }: { bookingId: number; studentName: string }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<InviteResult | null>(null);

  const invite = async () => {
    setBusy(true);
    try {
      const r = await tt<InviteResult>(`/tutor-bookings/${bookingId}/invite`, {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      setResult(r);
      toast.success(
        r.emailed
          ? tx("Invite emailed", "تم إرسال الدعوة بالبريد")
          : tx("Invite created. Share the link or QR code.", "تم إنشاء الدعوة. شارك الرابط أو رمز QR."),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not invite", "تعذّر إرسال الدعوة"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 border-t pt-3">
      <h4 className="font-semibold">{tx("Give", "أعطِ")} {studentName} {tx("their own login", "حسابه الخاص")}</h4>
      <p className="text-xs text-muted-foreground">
        {tx("They open the link or scan the QR, then sign in with this email.", "يفتح الرابط أو يمسح الـ QR، ثم يسجّل الدخول بهذا البريد.")}
      </p>
      <div className="flex gap-2">
        <input className={inputCls} type="email" dir="ltr" placeholder="student@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Button disabled={busy || !email.includes("@")} onClick={() => void invite()}>
          {busy ? tx("Sending…", "جارٍ…") : tx("Invite", "دعوة")}
        </Button>
      </div>
      {result ? (
        <div className="flex items-start gap-3 rounded-xl border bg-muted/30 p-3">
          <img src={result.qr_image_url} alt="QR" width={120} height={120} className="rounded-lg bg-white" />
          <div className="min-w-0 space-y-1 text-xs">
            <p className="break-all font-mono" dir="ltr">{result.url}</p>
            <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(result.url).then(() => toast.success(tx("Link copied", "تم نسخ الرابط")))}>
              {tx("Copy link", "نسخ الرابط")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Freelance tutor sends homework, Quran work or one test lesson to a paid student (confirmed booking). */
export function TutorSendWorkButton({ bookingId, studentName }: { bookingId: number; studentName: string }) {
  useLang();
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<SentWork[]>([]);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ kind: "homework", title: "", instructions: "", link_url: "", due_on: "" });
  const testUsed = history.some((h) => h.kind === "test");

  const load = async () => {
    try {
      setHistory(await tt<SentWork[]>(`/tutor-assignments?booking_id=${bookingId}`));
    } catch {
      setHistory([]);
    }
  };

  useEffect(() => {
    if (open) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bookingId]);

  const kind = f.kind === "test" && testUsed ? "homework" : f.kind;

  const send = async () => {
    setBusy(true);
    try {
      await tt("/tutor-assignments", {
        method: "POST",
        body: JSON.stringify({
          booking_id: bookingId,
          kind,
          title: f.title.trim(),
          instructions: f.instructions.trim() || null,
          link_url: f.link_url.trim() || null,
          due_on: f.due_on || null,
        }),
      });
      toast.success(tx("Sent to the family", "تم الإرسال لولي الأمر"));
      setF({ kind, title: "", instructions: "", link_url: "", due_on: "" });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not send", "تعذّر الإرسال"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Send className="h-3.5 w-3.5" /> {tx("Send work", "إرسال عمل")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {tx("Send to", "إرسال إلى")} {studentName}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <label className="block">
              {tx("Type", "النوع")}
              <select className={inputCls} value={kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
                <option value="homework">{tx("Homework (exercises)", "واجب (تمارين)")}</option>
                <option value="quran">{tx("Quran work", "عمل قرآني")}</option>
                <option value="test" disabled={testUsed}>
                  {testUsed
                    ? tx("Test lesson (already sent)", "درس تجريبي (تم إرساله)")
                    : tx("Test lesson (one per student)", "درس تجريبي (مرة واحدة للطالب)")}
                </option>
              </select>
            </label>
            <label className="block">
              {tx("Title", "العنوان")}
              <input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            </label>
            <label className="block">
              {tx("Instructions", "التعليمات")}
              <textarea className={inputCls} rows={4} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} />
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block">
                {tx("Link (optional)", "رابط (اختياري)")}
                <input className={inputCls} dir="ltr" value={f.link_url} onChange={(e) => setF({ ...f, link_url: e.target.value })} />
              </label>
              <label className="block">
                {tx("Due date (optional)", "تاريخ التسليم (اختياري)")}
                <input className={inputCls} type="date" value={f.due_on} onChange={(e) => setF({ ...f, due_on: e.target.value })} />
              </label>
            </div>
            <Button disabled={busy || f.title.trim().length < 2} onClick={() => void send()}>
              <Send className="h-4 w-4" /> {busy ? tx("Sending…", "جارٍ الإرسال…") : tx("Send", "إرسال")}
            </Button>

            <StudentInvite bookingId={bookingId} studentName={studentName} />

            <div className="border-t pt-3">
              <h4 className="mb-2 font-semibold">{tx("Sent to this student", "ما تم إرساله لهذا الطالب")}</h4>
              {history.length ? (
                <ul className="space-y-1.5">
                  {history.map((h) => (
                    <li key={h.id} className="rounded-lg border px-2.5 py-1.5">
                      <span className="text-xs font-semibold text-muted-foreground">{h.kind_label}</span> · {h.title}
                      {h.due_on ? <span className="text-xs text-muted-foreground"> · {h.due_on}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">{tx("Nothing sent yet.", "لم يتم إرسال شيء بعد.")}</p>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

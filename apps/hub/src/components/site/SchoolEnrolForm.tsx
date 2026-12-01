import { useState } from "react";
import { BadgeCheck, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { submitSchoolEnrol, type EnrolPreferredContact } from "@/lib/api";

const CONTACTS: { id: EnrolPreferredContact; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "email", label: "Email" },
  { id: "call", label: "Call" },
];

type Props = {
  schoolSlug: string;
  schoolName: string;
};

export function SchoolEnrolForm({ schoolSlug, schoolName }: Props) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [preferred, setPreferred] = useState<EnrolPreferredContact>("whatsapp");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const reset = () => {
    setName("");
    setEmail("");
    setMobile("");
    setPreferred("whatsapp");
    setError("");
    setDone(false);
  };

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) reset();
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) {
      setError("Enter your name");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email");
      return;
    }
    if (mobile.trim().length < 6) {
      setError("Enter a mobile number");
      return;
    }
    setBusy(true);
    try {
      const result = await submitSchoolEnrol(schoolSlug, {
        requester_name: name.trim(),
        requester_email: email.trim(),
        requester_mobile: mobile.trim(),
        preferred_contact: preferred,
      });
      setDone(true);
      toast.success(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send request");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-5 w-full rounded-full bg-primary py-3 text-center font-semibold text-primary-foreground transition hover:-translate-y-0.5"
      >
        Enrol
      </button>

      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="text-start">
            <SheetTitle>Enrol at {schoolName}</SheetTitle>
          </SheetHeader>

          {done ? (
            <div className="space-y-3 rounded-2xl border bg-card p-4">
              <div className="flex items-center gap-2 font-semibold text-primary">
                <BadgeCheck className="h-5 w-5" />
                Message sent
              </div>
              <p className="text-sm text-muted-foreground">
                Thanks — your request was sent. The school will contact you soon.
              </p>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </div>
          ) : (
            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <label className="block text-sm font-medium">
                Name
                <input
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  required
                />
              </label>
              <label className="block text-sm font-medium">
                Email
                <input
                  type="email"
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </label>
              <label className="block text-sm font-medium">
                Mobile
                <input
                  type="tel"
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  autoComplete="tel"
                  required
                />
              </label>
              <div>
                <div className="text-sm font-medium">Preferred contact</div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {CONTACTS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setPreferred(c.id)}
                      className={`rounded-full border px-3 py-2 text-sm font-semibold transition ${
                        preferred === c.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "hover:border-primary"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
              <Button type="submit" className="w-full" disabled={busy}>
                <Send className="h-4 w-4" />
                {busy ? "Sending…" : "Send request"}
              </Button>
            </form>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

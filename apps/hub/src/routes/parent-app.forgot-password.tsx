import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Mail, KeyRound, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { AuthField } from "./parent-app.index";

export const Route = createFileRoute("/parent-app/forgot-password")({ head: () => ({ meta: [
  { title: "Parent app password help — Madrasti" }, { name: "description", content: "Password help for your Madrasti parent app account." },
  { property: "og:title", content: "Parent app password help — Madrasti" }, { property: "og:description", content: "Get back to your children's Madrasti school updates." },
  { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
] }), component: Forgot });

function Forgot() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes("@")) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { detail?: string }).detail || "Could not send the link");
      setSent(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the link");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col px-6 pt-12">
      <Link to="/parent-app" aria-label="Back" className="grid h-11 w-11 place-items-center rounded-2xl border bg-card"><ArrowLeft className="h-5 w-5" /></Link>
      {sent ? (
        <div className="reveal in mt-16 text-center">
          <div className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-secondary animate-float"><MailCheck className="h-11 w-11 text-primary" /></div>
          <h1 className="mt-8 text-3xl font-extrabold">Check your email</h1>
          <p className="mt-3 text-muted-foreground">If an account exists for <b className="text-foreground">{email}</b>, we've sent a link to reset your password. It works for 60 minutes.</p>
          <Link to="/parent-app" className="mt-10 block rounded-2xl bg-primary py-4 font-bold text-primary-foreground">Back to sign in</Link>
          <button onClick={() => setSent(false)} className="mt-4 text-sm font-semibold text-primary">Use a different email</button>
        </div>
      ) : (
        <form className="mt-10 flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
          <div className="grid h-16 w-16 place-items-center rounded-3xl bg-secondary"><KeyRound className="h-8 w-8 text-primary" /></div>
          <h1 className="mt-4 text-3xl font-extrabold">Forgot password?</h1>
          <p className="text-muted-foreground">Enter the email your school has on file and we'll send you a reset link.</p>
          <div className="mt-4"><AuthField icon={Mail} type="email" required placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <button disabled={busy} className="mt-2 rounded-2xl bg-primary py-4 font-bold text-primary-foreground shadow-[var(--shadow-soft)] disabled:opacity-60">{busy ? "Sending…" : "Send reset link"}</button>
        </form>
      )}
    </div>
  );
}

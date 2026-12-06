import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/BrandLogo";
import { API_BASE } from "@/lib/api";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (s: Record<string, unknown>): { token?: string | undefined } => ({
    token: typeof s["token"] === "string" ? s["token"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Choose a new password — Madrasti" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPasswordPage,
});

type Phase = "checking" | "invalid" | "form" | "done";

async function post(path: string, body: unknown) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { detail?: unknown; email_hint?: string; name?: string };
  if (!res.ok) {
    const msg = typeof data.detail === "string" ? data.detail : "This link is not valid any more";
    throw new Error(msg);
  }
  return data;
}

function ResetPasswordPage() {
  const { token } = Route.useSearch();
  const [phase, setPhase] = useState<Phase>("checking");
  const [problem, setProblem] = useState("");
  const [who, setWho] = useState<{ name?: string | undefined; email_hint?: string | undefined }>({});
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setProblem("The link is missing its code. Open the newest email we sent you, or ask for a new link.");
      setPhase("invalid");
      return;
    }
    void post("/auth/reset-password/check", { token })
      .then((d) => {
        setWho({ name: d.name, email_hint: d.email_hint });
        setPhase("form");
      })
      .catch((e: unknown) => {
        setProblem(e instanceof Error ? e.message : "This link is not valid any more");
        setPhase("invalid");
      });
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setErr("Use at least 8 characters");
      return;
    }
    if (password !== confirm) {
      setErr("The two passwords do not match");
      return;
    }
    setErr("");
    setBusy(true);
    try {
      await post("/auth/reset-password", { token, password });
      setPhase("done");
      toast.success("Password changed");
    } catch (e2) {
      const msg = e2 instanceof Error ? e2.message : "Could not change the password";
      setErr(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary/10 via-background to-accent/10 px-6 py-12">
      <div className="w-full max-w-md rounded-3xl border bg-card p-8 shadow-xl">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary">
            <ArrowLeft className="h-4 w-4" /> Home
          </Link>
          <BrandLogo className="h-9 w-auto object-contain" />
        </div>

        {phase === "checking" ? <p className="py-10 text-center text-muted-foreground">Checking your link…</p> : null}

        {phase === "invalid" ? (
          <div className="text-center">
            <XCircle className="mx-auto h-14 w-14 text-red-500" />
            <h1 className="mt-4 text-2xl font-extrabold">This link can't be used</h1>
            <p className="mt-2 text-muted-foreground">{problem}</p>
            <p className="mt-1 text-sm text-muted-foreground" dir="rtl">
              الرابط غير صالح أو انتهت صلاحيته أو استُخدم من قبل. اطلب رابطاً جديداً.
            </p>
            <Link to="/auth" search={{ mode: "forgot" }} className="mt-6 inline-block font-semibold text-primary">
              Send me a new link
            </Link>
          </div>
        ) : null}

        {phase === "form" ? (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <h1 className="text-2xl font-extrabold">Choose a new password</h1>
              <p className="mt-1 text-muted-foreground">
                {who.name ? `Hi ${who.name}` : "Hi"}
                {who.email_hint ? ` — account ${who.email_hint}` : ""}
              </p>
              <p className="mt-0.5 text-sm text-muted-foreground" dir="rtl">
                اختر كلمة مرور جديدة لحسابك.
              </p>
            </div>
            <label className="block space-y-1">
              <span className="text-sm font-medium">New password</span>
              <div className="flex items-center gap-2 rounded-xl border bg-background px-3">
                <Lock className="h-4 w-4 text-muted-foreground" />
                <input
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  className="w-full bg-transparent py-2.5 outline-none"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoFocus
                />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">Type it again</span>
              <div className="flex items-center gap-2 rounded-xl border bg-background px-3">
                <Lock className="h-4 w-4 text-muted-foreground" />
                <input
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  className="w-full bg-transparent py-2.5 outline-none"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </div>
            </label>
            {err ? <p className="text-sm text-red-600">{err}</p> : null}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Saving…" : "Save new password"}
            </Button>
          </form>
        ) : null}

        {phase === "done" ? (
          <div className="text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-primary" />
            <h1 className="mt-4 text-2xl font-extrabold">Password changed</h1>
            <p className="mt-2 text-muted-foreground">You can sign in with your new password now.</p>
            <p className="mt-1 text-sm text-muted-foreground" dir="rtl">
              تم تغيير كلمة المرور. يمكنك تسجيل الدخول الآن.
            </p>
            <Link to="/auth" className="mt-6 inline-block">
              <Button>Sign in</Button>
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}

import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { clearDemoUser } from "@/lib/demo-accounts";
import { supabase } from "@/integrations/supabase/client";
import { getDashboardUser } from "@/lib/dashboard-session";
import { apiLogin, apiRegister, clearTokens, getAccessToken, setTokens } from "@/lib/api-auth";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Eye, EyeOff, Mail, Lock, User, ArrowLeft, CheckCircle2 } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { API_BASE } from "@/lib/api";
import { SocialLogo } from "@/components/auth/SocialLogos";
import { selfStudyApi } from "@/lib/self-study-api";

type Mode = "signin" | "register" | "forgot";

export const Route = createFileRoute("/auth")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { mode?: Mode | undefined; claim?: string | undefined; ref?: string | undefined; engagement?: string | undefined } => ({
    mode: s["mode"] === "register" || s["mode"] === "forgot" ? (s["mode"] as Mode) : undefined,
    claim: typeof s["claim"] === "string" ? s["claim"] : undefined,
    ref: typeof s["ref"] === "string" ? s["ref"] : undefined,
    engagement: typeof s["engagement"] === "string" ? s["engagement"] : undefined,
  }),
  beforeLoad: async ({ location }) => {
    const { redirectLegacyPublic } = await import("@/lib/legacy-public-redirect");
    const q = location.searchStr || "";
    await redirectLegacyPublic(`/auth${q}`);
  },
});

const roles = ["Parent", "Student", "Tutor", "School"] as const;
async function claimEngagementIfPresent(token?: string) {
  const t =
    token ||
    (typeof window !== "undefined" ? window.sessionStorage.getItem("madrasti_engagement_verify") : null);
  if (!t || !getAccessToken()) return;
  try {
    const res = await fetch(`${API_BASE}/modules/engagement/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAccessToken()}` },
      body: JSON.stringify({ token: t }),
    });
    if (res.ok) {
      window.sessionStorage.removeItem("madrasti_engagement_verify");
      toast.success("Support chat verified");
    }
  } catch {
    /* optional */
  }
}

async function claimAssessmentIfPresent(claim?: string, ref?: string) {
  const storedClaim =
    claim ||
    (typeof window !== "undefined"
      ? window.sessionStorage.getItem("madrasti_self_study_claim_token") ||
        window.localStorage.getItem("madrasti_self_study_claim_token")
      : null);
  const storedRef =
    ref ||
    (typeof window !== "undefined"
      ? window.sessionStorage.getItem("madrasti_self_study_reference_code") ||
        window.localStorage.getItem("madrasti_self_study_reference_code")
      : null);
  if (!storedClaim && !storedRef) return;
  try {
    await selfStudyApi.claim({
      ...(storedClaim ? { claim_token: storedClaim } : {}),
      ...(storedRef ? { reference_code: storedRef } : {}),
      create_adult_learner: true,
    });
    toast.success("Assessment result saved to your account");
  } catch {
    /* claim optional — user can retry with reference later */
  }
}

export function AuthPage() {
  // Shared by `/auth` (legacy redirect) and `/$locale/auth` — do not bind to one Route id.
  const search = useSearch({ strict: false }) as {
    mode?: Mode | undefined;
    claim?: string | undefined;
    ref?: string | undefined;
    engagement?: string | undefined;
  };
  const [mode, setMode] = useState<Mode>(search.mode ?? "signin");
  const [show, setShow] = useState(false);
  const [role, setRole] = useState<(typeof roles)[number]>("Parent");
  const [form, setForm] = useState({ name: "", email: "", password: "", terms: false, reference: search.ref || "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [oauth, setOauth] = useState<{ id: string; label: string; configured: boolean }[]>([]);
  const navigate = useNavigate();
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (search.engagement && typeof window !== "undefined") {
      window.sessionStorage.setItem("madrasti_engagement_verify", search.engagement);
    }
    void fetch(`${API_BASE}/auth/oauth/providers`)
      .then((r) => r.json())
      .then((d) => setOauth((d.providers || []) as typeof oauth))
      .catch(() =>
        setOauth([
          { id: "google", label: "Google", configured: false },
          { id: "facebook", label: "Facebook", configured: false },
          { id: "apple", label: "Apple", configured: false },
        ]),
      );
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const schema = z.object({
      name: mode === "register" ? z.string().trim().min(2, "Enter your name").max(100) : z.string(),
      email:
        mode === "signin"
          ? z.string().trim().min(3, "Enter your email or username").max(255)
          : z.string().trim().email("Enter a valid email").max(255),
      password: mode === "forgot" ? z.string() : z.string().min(8, "At least 8 characters").max(128),
      terms: mode === "register" ? z.literal(true, { message: "Please accept the terms" }) : z.boolean(),
    });
    const r = schema.safeParse(form);
    if (!r.success) {
      setErr(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErr({});
    if (mode === "forgot") {
      setBusy(true);
      try {
        const res = await fetch(`${API_BASE}/auth/forgot-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: form.email.trim() }),
        });
        if (!res.ok) throw new Error((await res.json()).detail || "Reset failed");
        setSent(true);
        toast.success("Check your email for a link to choose a new password");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Reset failed");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === "signin") {
      setBusy(true);
      try {
        // Real API JWT first (accounts live in the database, not in the client bundle).
        try {
          clearDemoUser();
          const tokens = await apiLogin(form.email.trim(), form.password);
          setTokens(tokens);
          try {
            await supabase.auth.signOut();
          } catch {
            /* optional */
          }
          await getDashboardUser();
          await claimAssessmentIfPresent(search.claim, form.reference.trim() || search.ref);
          await claimEngagementIfPresent(search.engagement);
          toast.success("Welcome back");
          void navigate({ to: "/dashboard" });
          return;
        } catch (apiErr) {
          // Legacy Supabase fallback
          const { error } = await supabase.auth.signInWithPassword({
            email: form.email.trim(),
            password: form.password,
          });
          if (error) {
            setErr({
              password:
                apiErr instanceof Error
                  ? apiErr.message
                  : "Unable to sign in. Check your email and password.",
            });
            return;
          }
          clearDemoUser();
          try {
            await getDashboardUser();
          } catch (error) {
            await supabase.auth.signOut();
            setErr({ password: error instanceof Error ? error.message : "Account permissions unavailable" });
            return;
          }
          toast.success("Welcome back");
          void navigate({ to: "/dashboard" });
        }
      } finally {
        setBusy(false);
      }
      return;
    }
    // Register → MariaDB API
    setBusy(true);
    try {
      clearDemoUser();
      const tokens = await apiRegister({
        email: form.email.trim(),
        password: form.password,
        full_name: form.name.trim(),
        preferred_language: "en",
      });
      setTokens(tokens);
      await claimAssessmentIfPresent(search.claim, form.reference.trim() || search.ref);
      await claimEngagementIfPresent(search.engagement);
      toast.success(`Welcome! Your ${role} account is ready.`);
      void navigate({ to: "/dashboard" });
    } catch (error) {
      setErr({ email: error instanceof Error ? error.message : "Could not register" });
    } finally {
      setBusy(false);
    }
  };

  const social = (id: string, configured: boolean, label: string) => {
    if (!configured) {
      toast.error(`${label} login is not configured yet — ask a platform admin to add keys in Settings.`);
      return;
    }
    window.location.href = `${API_BASE}/auth/oauth/${id}/start`;
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-deep p-12 text-deep-foreground lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -start-20 -top-20 h-80 w-80 animate-blob rounded-full bg-glow/40 blur-3xl" />
        <div className="absolute -bottom-20 end-0 h-96 w-96 animate-blob rounded-full bg-accent/30 blur-3xl" style={{ animationDelay: "3s" }} />
        <Link to="/" className="relative">
          <BrandLogo onDark className="h-14 w-auto object-contain" />
        </Link>
        <div className="relative">
          <h2 className="text-5xl font-extrabold leading-tight">One home for schools, teachers and families.</h2>
          <p className="mt-4 text-lg opacity-80">Classes, homework, messages and payments — all in one place.</p>
        </div>
        <div className="relative text-sm opacity-70">© Madrasti.online</div>
      </div>

      <div className="flex items-center justify-center px-6 py-12">
        <div key={mode} className="w-full max-w-md animate-in fade-in slide-in-from-bottom-4 duration-500">
          <Link to="/" className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="h-4 w-4" /> Back to home</Link>
          {sent ? (
            <div className="text-center">
              <CheckCircle2 className="mx-auto h-16 w-16 animate-bounce text-primary" />
              <h1 className="mt-4 text-3xl font-extrabold">Check your email</h1>
              <p className="mt-2 text-muted-foreground">If an account exists for {form.email}, we've sent a reset link.</p>
              <button onClick={() => { setSent(false); setMode("signin"); }} className="mt-6 font-semibold text-primary">Back to sign in</button>
            </div>
          ) : (
            <>
              <h1 className="text-3xl font-extrabold">{mode === "signin" ? "Welcome back" : mode === "register" ? "Create your account" : "Reset your password"}</h1>
              <p className="mt-1 text-muted-foreground">{mode === "forgot" ? "Enter your email and we'll send a reset link." : "Use a social account or your email."}</p>

              {mode !== "forgot" && (
                <>
                  <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {(oauth.length
                      ? oauth
                      : [
                          { id: "google", label: "Google", configured: false },
                          { id: "facebook", label: "Facebook", configured: false },
                          { id: "apple", label: "Apple", configured: false },
                        ]
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => social(p.id, p.configured, p.label)}
                        className="flex items-center justify-center gap-2 rounded-xl border bg-card py-3 font-semibold transition hover:-translate-y-0.5 hover:border-primary disabled:opacity-60"
                        aria-label={`Continue with ${p.label}`}
                      >
                        <SocialLogo id={p.id} className="h-5 w-5" />
                        <span>{p.label}</span>
                        {!p.configured ? <span className="text-[10px] font-normal text-muted-foreground">off</span> : null}
                      </button>
                    ))}
                  </div>
                  <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground"><div className="h-px flex-1 bg-border" />or with email<div className="h-px flex-1 bg-border" /></div>
                </>
              )}

              {mode === "register" && (
                <div className="mb-4 grid grid-cols-4 gap-2">
                  {roles.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setRole(r);
                        if (r === "School") void navigate({ to: "/register/school" });
                        if (r === "Tutor") void navigate({ to: "/register/tutor" });
                      }}
                      className={`rounded-xl border py-2 text-sm font-semibold transition ${role === r ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary"}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              )}
              {mode === "register" && role === "Student" ? (
                <div className="mb-4 rounded-xl border bg-card p-3 text-sm text-muted-foreground">
                  Student accounts are created from a <b>school or parent invite</b> — not this form. Ask your school for a login link, or ask a parent to mint one from My children.
                </div>
              ) : null}
              {mode === "register" && (role === "School" || role === "Tutor") ? (
                <Link
                  to={role === "School" ? "/register/school" : "/register/tutor"}
                  className="mb-4 block rounded-xl bg-secondary p-3 text-sm font-semibold text-secondary-foreground"
                >
                  Continue {role.toLowerCase()} registration →
                </Link>
              ) : null}

              {mode === "register" && (role === "School" || role === "Tutor" || role === "Student") ? null : (
              <form onSubmit={submit} className="space-y-4" noValidate>
                {mode === "register" && <Input icon={User} placeholder="Full name" value={form.name} onChange={(v) => set("name", v)} error={err["name"]} />}
                <Input icon={Mail} type={mode === "signin" ? "text" : "email"} placeholder={mode === "signin" ? "Email or username" : "Email address"} value={form.email} onChange={(v) => set("email", v)} error={err["email"]} />
                {mode !== "forgot" && (
                  <div className="relative">
                    <Input icon={Lock} type={show ? "text" : "password"} placeholder="Password" value={form.password} onChange={(v) => set("password", v)} error={err["password"]} />
                    <button type="button" aria-label="Show password" onClick={() => setShow((s) => !s)} className="absolute end-3 top-3 text-muted-foreground">{show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button>
                  </div>
                )}
                {mode !== "forgot" ? (
                  <Input
                    icon={CheckCircle2}
                    placeholder="Assessment reference (optional, e.g. MS-7K2P)"
                    value={form.reference}
                    onChange={(v) => set("reference", v.toUpperCase())}
                  />
                ) : null}
                {mode === "signin" && <div className="text-end"><button type="button" onClick={() => setMode("forgot")} className="text-sm font-semibold text-primary">Forgot password?</button></div>}
                {mode === "register" && (
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" checked={form.terms} onChange={(e) => set("terms", e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--primary)]" />
                    <span>I agree to the <Link className="font-semibold text-primary" to="/terms">Terms & Conditions</Link> and <Link className="font-semibold text-primary" to="/privacy">Privacy Policy</Link>.</span>
                  </label>
                )}
                {err["terms"] && <p className="text-sm text-destructive">{err["terms"]}</p>}
                <Button type="submit" disabled={busy} className="h-12 w-full rounded-full font-semibold transition hover:-translate-y-0.5">
                  {busy ? "Signing in…" : mode === "signin" ? "Sign in" : mode === "register" ? "Create account" : "Send reset link"}
                </Button>
              </form>
              )}
              <p className="mt-6 text-center text-sm text-muted-foreground">
                {mode === "signin" ? <>New to Madrasti? <button onClick={() => setMode("register")} className="font-semibold text-primary">Register</button></> : <>Already have an account? <button onClick={() => setMode("signin")} className="font-semibold text-primary">Sign in</button></>}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Input({ icon: Icon, error, onChange, ...p }: { icon: typeof Mail; error?: string | undefined; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange">) {
  return (
    <div>
      <div className={`flex items-center gap-2 rounded-xl border bg-card px-3 focus-within:border-primary ${error ? "border-destructive" : ""}`}>
        <Icon className="h-5 w-5 text-muted-foreground" />
        <input {...p} onChange={(e) => onChange(e.target.value)} className="w-full bg-transparent py-3 outline-none" />
      </div>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </div>
  );
}

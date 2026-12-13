import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, Building2, CheckCircle2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import logo from "@/assets/madrasti-logo.png.asset.json";
import { API_BASE } from "@/lib/api";
import { clearTokens, setTokens } from "@/lib/api-auth";
import { clearDemoUser } from "@/lib/demo-accounts";

type InviteInfo = {
  email: string;
  short_code?: string | null;
  purpose?: string;
  school_name_hint?: string | null;
  contact_name?: string | null;
  status: string;
  account_exists?: boolean;
  listing?: { id: number; name: string; slug: string; city?: string | null } | null;
};

export const Route = createFileRoute("/invite/school")({
  validateSearch: (s: Record<string, unknown>) => ({
    token: typeof s["token"] === "string" ? s["token"] : "",
    code: typeof s["code"] === "string" ? s["code"] : "",
  }),
  head: () => ({
    meta: [
      { title: "School invite — Madrasti" },
      { name: "description", content: "Accept your Madrasti school invite." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: InviteSchoolPage,
});

function InviteSchoolPage() {
  const { token, code } = Route.useSearch();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [currencies, setCurrencies] = useState<{ code: string; label: string }[]>([]);
  const [form, setForm] = useState({
    full_name: "",
    password: "",
    confirm: "",
    school_name: "",
    city: "",
    country_code: "GB",
    currency: "gbp",
    dsl_full_name: "",
    dsl_position: "",
    dsl_email: "",
    dsl_phone: "",
    dsl_confirmed: false,
    deputy_full_name: "",
    deputy_position: "",
    deputy_email: "",
    deputy_phone: "",
  });
  const [err, setErr] = useState<Record<string, string>>({});

  useEffect(() => {
    void fetch(`${API_BASE}/modules/onboarding/currencies`)
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as {
          enabled?: { code: string; label: string }[];
          default?: string;
        };
        const enabled = data.enabled || [];
        setCurrencies(enabled);
        if (data.default) {
          setForm((f) => ({ ...f, currency: data.default || f.currency }));
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!token && !code) {
      setLoadError("Missing invite link. Open the email invite or use your short code.");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const sp = new URLSearchParams();
        if (code) sp.set("code", code);
        if (token) sp.set("token", token);
        const res = await fetch(`${API_BASE}/modules/onboarding/school-invites/lookup?${sp}`);
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { detail?: string };
          throw new Error(data.detail || `Invite unavailable (${res.status})`);
        }
        const data = (await res.json()) as InviteInfo;
        if (cancelled) return;
        setInvite(data);
        setForm((f) => ({
          ...f,
          full_name: data.contact_name || "",
          school_name: data.school_name_hint || data.listing?.name || "",
          city: data.listing?.city || "",
        }));
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "Invite not found");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, code]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite || (!token && !code)) return;
    const existing = Boolean(invite.account_exists);
    const schema = z
      .object({
        full_name: z.string().trim().min(2, "Enter your name"),
        password: existing ? z.string().optional() : z.string().min(8, "At least 8 characters"),
        confirm: existing ? z.string().optional() : z.string(),
        school_name: z.string().trim().min(2, "Enter school name"),
        city: z.string().trim().max(120).optional(),
        country_code: z.string().trim().length(2, "Use 2-letter country code"),
        currency: z.string().trim().min(3, "Select currency"),
        dsl_full_name: z.string().trim().min(2, "Enter the safeguarding lead’s name"),
        dsl_position: z.string().trim().min(2, "Enter their position"),
        dsl_email: z.string().trim().email("Enter a valid email"),
        dsl_phone: z.string().trim().min(6, "Enter a telephone number"),
        dsl_confirmed: z.literal(true, { errorMap: () => ({ message: "Confirm safeguarding responsibilities" }) }),
        deputy_full_name: z.string().trim().optional(),
        deputy_position: z.string().trim().optional(),
        deputy_email: z.string().trim().optional(),
        deputy_phone: z.string().trim().optional(),
      })
      .refine((v) => existing || v.password === v.confirm, { message: "Passwords must match", path: ["confirm"] });
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      setErr(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErr({});
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/onboarding/school-invites/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: token || undefined,
          code: code || invite.short_code || undefined,
          full_name: parsed.data.full_name,
          password: existing ? undefined : parsed.data.password,
          school_name: parsed.data.school_name,
          city: parsed.data.city || undefined,
          country_code: parsed.data.country_code.toUpperCase(),
          currency: parsed.data.currency.toLowerCase(),
          dsl_full_name: parsed.data.dsl_full_name,
          dsl_position: parsed.data.dsl_position,
          dsl_email: parsed.data.dsl_email,
          dsl_phone: parsed.data.dsl_phone,
          dsl_confirmed: true,
          deputy_full_name: parsed.data.deputy_full_name || undefined,
          deputy_position: parsed.data.deputy_position || undefined,
          deputy_email: parsed.data.deputy_email || undefined,
          deputy_phone: parsed.data.deputy_phone || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Could not complete invite (${res.status})`);
      clearDemoUser();
      clearTokens();
      setTokens({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        token_type: data.token_type || "bearer",
      });
      toast.success(
        data.purpose === "claim"
          ? `${data.organisation?.name || "Listing"} claimed`
          : `${data.organisation?.name || "School"} registered`,
      );
      void navigate({ to: "/dashboard" });
    } catch (e) {
      setErr({ form: e instanceof Error ? e.message : "Registration failed" });
    } finally {
      setBusy(false);
    }
  };

  const isClaim = invite?.purpose === "claim";

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="mx-auto max-w-lg px-6 py-10">
        <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary">
          <ArrowLeft className="h-4 w-4" /> Back to home
        </Link>
        <div className="mb-6 flex items-center gap-3">
          <img src={logo.url} alt="مدرستي" className="h-12 w-auto object-contain" />
          <div>
            <h1 className="text-2xl font-extrabold">{isClaim ? "Claim your listing" : "Register your school"}</h1>
            <p className="text-sm text-muted-foreground">Accept your Madrasti invite</p>
          </div>
        </div>

        {loadError ? (
          <div className="rounded-3xl border bg-card p-8 text-center">
            <p className="text-destructive">{loadError}</p>
            <Button asChild className="mt-6">
              <Link to="/auth">Sign in instead</Link>
            </Button>
          </div>
        ) : !invite ? (
          <div className="rounded-3xl border bg-card p-8 text-muted-foreground">Checking invite…</div>
        ) : (
          <form onSubmit={submit} className="space-y-4 rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)] md:p-8">
            <div className="flex items-start gap-3 rounded-2xl bg-secondary/50 p-4 text-sm">
              <Mail className="mt-0.5 h-5 w-5 text-primary" />
              <div>
                <div className="font-semibold">Invite for</div>
                <div>{invite.email}</div>
                {invite.short_code ? (
                  <div className="mt-1 font-mono text-xs text-muted-foreground">Code {invite.short_code}</div>
                ) : null}
                {(invite.school_name_hint || invite.listing?.name) && (
                  <div className="mt-1 flex items-center gap-1 text-muted-foreground">
                    <Building2 className="h-4 w-4" />
                    {invite.school_name_hint || invite.listing?.name}
                  </div>
                )}
              </div>
            </div>

            {(
              [
                ["full_name", "Your name", "text"],
                ["school_name", "School name", "text"],
                ["city", "City", "text"],
                ["country_code", "Country code (e.g. GB, DE, FR)", "text"],
                ...(invite.account_exists
                  ? []
                  : ([
                      ["password", "Password", "password"],
                      ["confirm", "Confirm password", "password"],
                    ] as const)),
              ] as const
            ).map(([key, label, type]) => (
              <label key={key} className="block space-y-1 text-sm font-medium">
                {label}
                <input
                  type={type}
                  className="w-full rounded-md border bg-background px-3 py-2"
                  value={form[key]}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                  autoComplete={key.includes("password") ? "new-password" : "on"}
                />
                {err[key] ? <span className="text-destructive">{err[key]}</span> : null}
              </label>
            ))}
            {invite.account_exists ? (
              <p className="text-xs text-muted-foreground">
                An account already uses this email. Accepting links that login as school admin. Sign in later with your existing password.
              </p>
            ) : null}

            <label className="block space-y-1 text-sm font-medium">
              School currency
              <select
                className="w-full rounded-md border bg-background px-3 py-2"
                value={form.currency}
                onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
              >
                {(currencies.length
                  ? currencies
                  : [
                      { code: "usd", label: "US Dollar" },
                      { code: "cad", label: "Canadian Dollar" },
                      { code: "eur", label: "Euro" },
                      { code: "gbp", label: "British Pound" },
                      { code: "sek", label: "Swedish Krona" },
                      { code: "nok", label: "Norwegian Krone" },
                    ]
                ).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code.toUpperCase()} — {c.label}
                  </option>
                ))}
              </select>
              <span className="block text-xs font-normal text-muted-foreground">
                Fees and parent payments use this currency. Changing later does not convert old invoices.
              </span>
              {err.currency ? <span className="text-destructive">{err.currency}</span> : null}
            </label>

            <div className="rounded-2xl border bg-secondary/40 p-4 space-y-3">
              <p className="text-sm font-semibold">Designated Safeguarding Lead (required)</p>
              <p className="text-xs text-muted-foreground">
                Every school must appoint a DSL before it is fully active. Safeguarding reporting stays available.
              </p>
              {(
                [
                  ["dsl_full_name", "DSL full name"],
                  ["dsl_position", "Position in the school"],
                  ["dsl_email", "DSL email"],
                  ["dsl_phone", "DSL telephone"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block space-y-1 text-sm font-medium">
                  {label}
                  <input
                    className="w-full rounded-md border bg-background px-3 py-2"
                    value={form[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                  />
                  {err[key] ? <span className="text-destructive">{err[key]}</span> : null}
                </label>
              ))}
              <label className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2 text-sm">
                <span>I confirm this person is responsible for school safeguarding</span>
                <Switch
                  checked={form.dsl_confirmed}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, dsl_confirmed: v }))}
                />
              </label>
              {err.dsl_confirmed ? <span className="text-sm text-destructive">{err.dsl_confirmed}</span> : null}
              <p className="pt-2 text-sm font-semibold">Deputy (optional)</p>
              {(
                [
                  ["deputy_full_name", "Deputy name"],
                  ["deputy_position", "Deputy position"],
                  ["deputy_email", "Deputy email"],
                  ["deputy_phone", "Deputy telephone"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block space-y-1 text-sm font-medium">
                  {label}
                  <input
                    className="w-full rounded-md border bg-background px-3 py-2"
                    value={form[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                  />
                </label>
              ))}
            </div>

            {err.form ? (
              <p role="alert" className="text-sm text-destructive">
                {err.form}
              </p>
            ) : null}

            <Button type="submit" disabled={busy} className="h-12 w-full rounded-full font-semibold">
              {busy
                ? "Saving…"
                : invite.account_exists
                  ? isClaim
                    ? "Claim listing & link account"
                    : "Register school & link account"
                  : isClaim
                    ? "Claim listing & create account"
                    : "Create school account"}
            </Button>
            <p className="flex items-center justify-center gap-1 text-center text-xs text-muted-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
              {isClaim ? "Takes ownership of the free directory listing" : "Creates your login + school profile"}
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

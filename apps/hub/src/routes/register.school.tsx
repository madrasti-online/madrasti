import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SocialLoginButtons } from "@/components/auth/SocialLoginButtons";
import logo from "@/assets/madrasti-logo.png.asset.json";
import { API_BASE } from "@/lib/api";
import { clearTokens, setTokens } from "@/lib/api-auth";
import { clearDemoUser } from "@/lib/demo-accounts";
import { useLocalePath } from "@/lib/locale-link";

export const Route = createFileRoute("/register/school")({
  beforeLoad: async () => redirectLegacyPublic("/register/school"),
});

const accountSchema = z
  .object({
    full_name: z.string().trim().min(2, "Enter your name"),
    email: z.string().trim().email("Enter a valid email"),
    password: z.string().min(8, "At least 8 characters"),
    confirm: z.string(),
    terms: z.literal(true, { errorMap: () => ({ message: "Please accept the terms" }) }),
  })
  .refine((v) => v.password === v.confirm, { message: "Passwords must match", path: ["confirm"] });

const schoolSchema = z.object({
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
});

function RegisterSchoolPage() {
  const navigate = useNavigate();
  const lp = useLocalePath();
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [currencies, setCurrencies] = useState<{ code: string; label: string }[]>([]);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
    confirm: "",
    terms: false,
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
    company_registered_name: "",
    company_number: "",
    ico_number: "",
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
        setCurrencies(data.enabled || []);
        if (data.default) setForm((f) => ({ ...f, currency: data.default || f.currency }));
      })
      .catch(() => undefined);
  }, []);

  const set = (key: keyof typeof form, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }));

  const goSchoolStep = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = accountSchema.safeParse(form);
    if (!parsed.success) {
      setErr(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErr({});
    setStep(2);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const account = accountSchema.safeParse(form);
    const school = schoolSchema.safeParse(form);
    if (!account.success || !school.success) {
      const issues = [...(account.success ? [] : account.error.issues), ...(school.success ? [] : school.error.issues)];
      setErr(Object.fromEntries(issues.map((i) => [String(i.path[0]), i.message])));
      if (!account.success) setStep(1);
      return;
    }
    setErr({});
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/onboarding/schools/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: account.data.email,
          full_name: account.data.full_name,
          password: account.data.password,
          school_name: school.data.school_name,
          city: school.data.city || undefined,
          country_code: school.data.country_code.toUpperCase(),
          currency: school.data.currency.toLowerCase(),
          dsl_full_name: school.data.dsl_full_name,
          dsl_position: school.data.dsl_position,
          dsl_email: school.data.dsl_email,
          dsl_phone: school.data.dsl_phone,
          dsl_confirmed: true,
          deputy_full_name: school.data.deputy_full_name || undefined,
          deputy_position: school.data.deputy_position || undefined,
          deputy_email: school.data.deputy_email || undefined,
          deputy_phone: school.data.deputy_phone || undefined,
          company_registered_name: form.company_registered_name.trim() || undefined,
          company_number: form.company_number.trim() || undefined,
          ico_number: form.ico_number.trim() || undefined,
          terms_accepted: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Could not register school (${res.status})`);
      clearDemoUser();
      clearTokens();
      setTokens({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        token_type: data.token_type || "bearer",
      });
      toast.success(`${data.organisation?.name || "School"} registered`);
      void navigate({ to: "/dashboard/$page", params: { page: "settings" }, search: {} });
    } catch (error) {
      setErr({ form: error instanceof Error ? error.message : "Registration failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="mx-auto max-w-3xl px-6 py-10">
        <img src={logo.url} alt="مدرستي" className="mb-6 h-12 w-auto object-contain" />
        <h1 className="text-3xl font-extrabold">Register your school</h1>
        <p className="mt-2 text-sm text-muted-foreground">Create your school account and school profile.</p>
        <p className="mt-3 text-sm">
          <a href={lp("/register")} className="font-semibold text-primary">
            Back
          </a>
        </p>

        {step === 1 ? (
          <div className="mx-auto mt-6 max-w-lg">
            <SocialLoginButtons divider="or with your school account" />
          <form onSubmit={goSchoolStep} className="space-y-4 rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)]">
            <p className="text-sm font-semibold">Step 1 of 2 · Your account</p>
            {(
              [
                ["full_name", "Your name", "text"],
                ["email", "Work email", "email"],
                ["password", "Password", "password"],
                ["confirm", "Confirm password", "password"],
              ] as const
            ).map(([key, label, type]) => (
              <label key={key} className="block space-y-1 text-sm font-medium">
                {label}
                <input
                  type={type}
                  className="w-full rounded-md border bg-background px-3 py-2"
                  value={form[key]}
                  onChange={(e) => set(key, e.target.value)}
                  autoComplete={key.includes("password") ? "new-password" : key === "email" ? "email" : "name"}
                />
                {err[key] ? <span className="text-destructive">{err[key]}</span> : null}
              </label>
            ))}
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.terms}
                onChange={(e) => set("terms", e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
              />
              <span>
                I agree to the{" "}
                <a href={lp("/terms")} className="font-semibold text-primary" target="_blank" rel="noreferrer">
                  Terms & Conditions
                </a>{" "}
                and{" "}
                <a href={lp("/privacy")} className="font-semibold text-primary" target="_blank" rel="noreferrer">
                  Privacy Policy
                </a>
                .
              </span>
            </label>
            {err.terms ? <p className="text-sm text-destructive">{err.terms}</p> : null}
            <Button type="submit" className="h-12 w-full rounded-full font-semibold">
              Continue to school details
            </Button>
          </form>
          </div>
        ) : (
          <form onSubmit={submit} className="mx-auto mt-6 max-w-lg space-y-4">
            <p className="text-sm font-semibold">Step 2 of 2 · School profile</p>
            <div className="space-y-3 rounded-3xl border border-[#d7ebe3] bg-[#f4faf7] p-5">
            <p className="text-sm font-semibold">School name and address</p>
            {(
              [
                ["school_name", "School name", "text"],
                ["city", "City", "text"],
                ["country_code", "Country code (e.g. GB, DE, FR)", "text"],
              ] as const
            ).map(([key, label, type]) => (
              <label key={key} className="block space-y-1 text-sm font-medium">
                {label}
                <input
                  type={type}
                  className="w-full rounded-md border bg-white px-3 py-2"
                  value={form[key]}
                  onChange={(e) => set(key, e.target.value)}
                />
                {err[key] ? <span className="text-destructive">{err[key]}</span> : null}
              </label>
            ))}
            <label className="block space-y-1 text-sm font-medium">
              School currency
              <select
                className="w-full rounded-md border bg-white px-3 py-2"
                value={form.currency}
                onChange={(e) => set("currency", e.target.value)}
              >
                {(currencies.length
                  ? currencies
                  : [
                      { code: "usd", label: "US Dollar" },
                      { code: "cad", label: "Canadian Dollar" },
                      { code: "eur", label: "Euro" },
                      { code: "gbp", label: "British Pound" },
                    ]
                ).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code.toUpperCase()} — {c.label}
                  </option>
                ))}
              </select>
              {err.currency ? <span className="text-destructive">{err.currency}</span> : null}
            </label>
            </div>

            <div className="space-y-3 rounded-3xl border border-[#d9e3f2] bg-[#f4f7fc] p-5">
              <p className="text-sm font-semibold">Registered company</p>
              <label className="block space-y-1 text-sm font-medium">
                Company registered name
                <input className="w-full rounded-md border bg-white px-3 py-2" value={form.company_registered_name} onChange={(e) => set("company_registered_name", e.target.value)} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                Company number
                <input className="w-full rounded-md border bg-white px-3 py-2" value={form.company_number} onChange={(e) => set("company_number", e.target.value)} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                ICO number
                <input className="w-full rounded-md border bg-white px-3 py-2" value={form.ico_number} onChange={(e) => set("ico_number", e.target.value)} />
              </label>
            </div>

            <div className="space-y-3 rounded-3xl border border-[#efe4d2] bg-[#fbf8f2] p-5">
              <p className="text-sm font-semibold">Designated Safeguarding Lead (required)</p>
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
                    onChange={(e) => set(key, e.target.value)}
                  />
                  {err[key] ? <span className="text-destructive">{err[key]}</span> : null}
                </label>
              ))}
              <label className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2 text-sm">
                <span>I confirm this person is responsible for school safeguarding</span>
                <Switch checked={form.dsl_confirmed} onCheckedChange={(v) => set("dsl_confirmed", v)} />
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
                    onChange={(e) => set(key, e.target.value)}
                  />
                </label>
              ))}
            </div>

            {err.form ? (
              <p role="alert" className="text-sm text-destructive">
                {err.form}
              </p>
            ) : null}

            <div className="flex gap-2">
              <Button type="button" variant="outline" className="h-12 flex-1 rounded-full" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button type="submit" disabled={busy} className="h-12 flex-1 rounded-full font-semibold">
                {busy ? "Saving…" : "Create school account"}
              </Button>
            </div>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <a href={lp("/auth")} className="font-semibold text-primary">
            Sign in
          </a>
        </p>
      </div>
    </div>
  );
}

export { RegisterSchoolPage };

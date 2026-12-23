import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Plus, PlugZap, RefreshCw, Save, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type MailboxRow = {
  id: string;
  label: string;
  address: string;
  username?: string;
  /** Draft only — leave blank to keep saved password */
  password?: string;
  has_password?: boolean;
  configured?: boolean;
};

type SettingRow = {
  key: string;
  label: string;
  group: string;
  secret: boolean;
  configured: boolean;
  value: string | null;
  masked_value: string | null;
  has_db_override: boolean;
};

type Readiness = {
  ready_for_soft_launch: boolean;
  environment: string;
  checks: { id: string; ok: boolean; detail: string }[];
};

type TestResult = { ok: boolean; detail: string } | null;

type SocialProvider = {
  id: "google" | "facebook" | "apple";
  title: string;
  blurb: string;
  redirectHint: string;
  fields: { key: string; hint: string; multiline?: boolean }[];
  enabledKey: string;
};

const SOCIAL: SocialProvider[] = [
  {
    id: "google",
    title: "Google",
    blurb: "Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID (Web).",
    redirectHint: "Authorized redirect URI",
    fields: [
      { key: "google_client_id", hint: "Client ID" },
      { key: "google_client_secret", hint: "Client secret" },
    ],
    enabledKey: "google_oauth_enabled",
  },
  {
    id: "facebook",
    title: "Facebook",
    blurb: "Meta Developers → Facebook Login → Settings.",
    redirectHint: "Valid OAuth Redirect URI",
    fields: [
      { key: "facebook_app_id", hint: "App ID" },
      { key: "facebook_app_secret", hint: "App Secret" },
    ],
    enabledKey: "facebook_oauth_enabled",
  },
  {
    id: "apple",
    title: "Apple",
    blurb: "Apple Developer → Services ID + Sign in with Apple key.",
    redirectHint: "Return URL",
    fields: [
      { key: "apple_client_id", hint: "Services ID" },
      { key: "apple_team_id", hint: "Team ID" },
      { key: "apple_key_id", hint: "Key ID" },
      { key: "apple_private_key", hint: "Full .p8 private key", multiline: true },
    ],
    enabledKey: "apple_oauth_enabled",
  },
];

const SMTP_KEYS = ["smtp_host", "smtp_port", "smtp_user", "smtp_password", "smtp_starttls", "smtp_ssl"] as const;

function oauthRedirect(provider: string) {
  return `${API_BASE.replace(/\/$/, "")}/auth/oauth/${provider}/callback`;
}

function Status({ ok }: { ok: boolean }) {
  return ok ? (
    <span className="text-xs font-medium text-emerald-600">configured</span>
  ) : (
    <span className="text-xs font-medium text-amber-600">not set</span>
  );
}

function ResultBanner({ result }: { result: TestResult }) {
  if (!result) return null;
  return (
    <div
      className={`rounded-xl border px-3 py-2.5 text-sm ${
        result.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"
      }`}
    >
      <p className="font-semibold">{result.ok ? "Passed" : "Failed"}</p>
      <p className="mt-0.5">{result.detail}</p>
    </div>
  );
}

export function AdminPlatformSettings() {
  const [rows, setRows] = useState<SettingRow[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestResult>>({});
  const [tab, setTab] = useState("email");
  const [mailboxes, setMailboxes] = useState<MailboxRow[]>([]);
  const [mailboxTab, setMailboxTab] = useState<string>("noreply");
  const [testTo, setTestTo] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const [openPayment, setOpenPayment] = useState<string | null>(null);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const rowByKey = useMemo(() => {
    const map: Record<string, SettingRow> = {};
    for (const r of rows) map[r.key] = r;
    return map;
  }, [rows]);

  const loadReadiness = async () => {
    const res = await fetch(`${API_BASE}/admin/settings/readiness`, { headers: headers() });
    if (!res.ok) return;
    setReadiness((await res.json()) as Readiness);
  };

  const loadMailboxes = async () => {
    const res = await fetch(`${API_BASE}/admin/settings/mailboxes`, { headers: headers() });
    if (!res.ok) throw new Error(`Mailboxes load failed (${res.status})`);
    const data = (await res.json()) as { mailboxes: MailboxRow[] };
    const boxes = (data.mailboxes || []).map((b) => ({ ...b, password: "" }));
    setMailboxes(boxes);
    if (boxes.length && !boxes.some((b) => b.id === mailboxTab)) {
      setMailboxTab(boxes[0]!.id);
    }
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/admin/settings`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status}) — sign in as platform admin`);
    const data = (await res.json()) as { settings: SettingRow[] };
    setRows(data.settings);
    const next: Record<string, string> = {};
    for (const s of data.settings) {
      next[s.key] = s.secret ? "" : s.value || "";
    }
    setDraft(next);
    await loadMailboxes();
    await loadReadiness();
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const saveKeys = async (keys: string[], overrides?: Record<string, string>) => {
    const payload: Record<string, string | null> = {};
    for (const key of keys) {
      const r = rowByKey[key];
      if (!r) continue;
      const v = overrides && key in overrides ? overrides[key] : draft[key];
      if (r.secret && !v) continue;
      payload[key] = v ?? "";
    }
    const res = await fetch(`${API_BASE}/admin/settings`, {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify({ settings: payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || `Save failed (${res.status})`);
    setRows(data.settings as SettingRow[]);
    const next: Record<string, string> = { ...draft };
    for (const s of data.settings as SettingRow[]) {
      if (!s.secret) next[s.key] = s.value || "";
      else if (!draft[s.key]) next[s.key] = "";
    }
    setDraft(next);
    return data.settings as SettingRow[];
  };

  const saveTab = async (keys: string[], label: string) => {
    setBusy(true);
    try {
      await saveKeys(keys);
      toast.success(`${label} saved`);
      await loadReadiness();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const runTest = async (provider: string) => {
    const res = await fetch(`${API_BASE}/admin/settings/test/${provider}`, {
      method: "POST",
      headers: headers(),
    });
    const data = (await res.json()) as { ok?: boolean; detail?: string };
    if (!res.ok) throw new Error(data.detail || `Test failed (${res.status})`);
    const result: TestResult = { ok: Boolean(data.ok), detail: data.detail || (data.ok ? "OK" : "Failed") };
    setTestResults((prev) => ({ ...prev, [provider]: result }));
    return result;
  };

  const testSmtp = async () => {
    setTesting("smtp");
    try {
      await saveKeys([...SMTP_KEYS]);
      const result = await runTest("smtp");
      if (result.ok) toast.success(result.detail);
      else toast.error(result.detail);
    } catch (e) {
      const detail = e instanceof Error ? e.message : "SMTP test failed";
      setTestResults((prev) => ({ ...prev, smtp: { ok: false, detail } }));
      toast.error(detail);
    } finally {
      setTesting(null);
    }
  };

  const saveMailboxes = async (next: MailboxRow[], toastLabel = "From emails") => {
    setBusy(true);
    try {
      await saveKeys([...SMTP_KEYS]);
      const res = await fetch(`${API_BASE}/admin/settings/mailboxes`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({
          mailboxes: next.map((m) => ({
            id: m.id,
            label: m.label.trim(),
            address: m.address.trim(),
            username: (m.username || "").trim(),
            // Blank password = keep existing secret on server
            password: (m.password || "").trim() || null,
          })),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string; mailboxes?: MailboxRow[] };
      if (!res.ok) throw new Error(data.detail || `Save failed (${res.status})`);
      const boxes = (data.mailboxes || next).map((b) => ({ ...b, password: "" }));
      setMailboxes(boxes);
      if (boxes.length && !boxes.some((b) => b.id === mailboxTab)) {
        setMailboxTab(boxes[0]!.id);
      }
      toast.success(`${toastLabel} saved — available in Email templates`);
    } finally {
      setBusy(false);
    }
  };

  const updateMailboxField = (id: string, patch: Partial<MailboxRow>) => {
    setMailboxes((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const addMailbox = () => {
    const used = new Set(mailboxes.map((m) => m.id));
    let base = "custom";
    let id = base;
    let n = 2;
    while (used.has(id)) {
      id = `${base}_${n++}`;
    }
    const row: MailboxRow = {
      id,
      label: "New mailbox",
      address: "Madrasti <new@madrasti.online>",
      username: "",
      password: "",
      has_password: false,
    };
    setMailboxes((prev) => [...prev, row]);
    setMailboxTab(id);
  };

  const removeMailbox = async (id: string) => {
    if (id === "noreply") {
      toast.error("Keep at least the noreply mailbox for system mail");
      return;
    }
    if (mailboxes.length <= 1) {
      toast.error("At least one from-email is required");
      return;
    }
    const next = mailboxes.filter((m) => m.id !== id);
    try {
      await saveMailboxes(next, "From emails");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Remove failed");
    }
  };

  const testMailbox = async (mailboxId: string) => {
    const to = testTo.trim();
    if (!to.includes("@")) {
      toast.error("Enter a recipient email to receive the test");
      return;
    }
    setTesting(`mail-${mailboxId}`);
    try {
      await saveMailboxes(mailboxes, "From emails");
      const res = await fetch(`${API_BASE}/admin/settings/test-email`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ mailbox: mailboxId, to_email: to }),
      });
      const data = (await res.json()) as { ok?: boolean; detail?: string; from?: string };
      if (!res.ok) throw new Error(data.detail || `Test failed (${res.status})`);
      const result: TestResult = { ok: Boolean(data.ok), detail: data.detail || "Sent" };
      setTestResults((prev) => ({ ...prev, [`mail-${mailboxId}`]: result }));
      if (result.ok) toast.success(result.detail);
      else toast.error(result.detail);
    } catch (e) {
      const detail = e instanceof Error ? e.message : "Test send failed";
      setTestResults((prev) => ({ ...prev, [`mail-${mailboxId}`]: { ok: false, detail } }));
      toast.error(detail);
    } finally {
      setTesting(null);
    }
  };

  const saveAndTestSocial = async (provider: SocialProvider) => {
    setTesting(provider.id);
    try {
      await saveKeys([provider.enabledKey, ...provider.fields.map((f) => f.key)]);
      const result = await runTest(provider.id);
      if (result.ok) toast.success(`${provider.title}: ${result.detail}`);
      else toast.error(`${provider.title}: ${result.detail}`);
      await loadReadiness();
    } catch (e) {
      const detail = e instanceof Error ? e.message : "Save & test failed";
      setTestResults((prev) => ({ ...prev, [provider.id]: { ok: false, detail } }));
      toast.error(detail);
    } finally {
      setTesting(null);
    }
  };

  const field = (key: string, hint?: string, multiline?: boolean) => {
    const s = rowByKey[key];
    if (!s) return null;
    return (
      <label className="block space-y-1.5 text-sm">
        <span className="flex items-center gap-2 font-medium">
          {s.label}
          <Status ok={s.configured} />
        </span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
        {multiline ? (
          <textarea
            className="min-h-[110px] w-full rounded-xl border bg-background px-3 py-2 font-mono text-xs"
            placeholder={s.secret ? s.masked_value || "••••••••" : ""}
            value={draft[key] || ""}
            onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
            autoComplete="off"
            spellCheck={false}
          />
        ) : key.endsWith("_enabled") ? (
          <div className="flex items-center gap-3 pt-1">
            <Switch
              checked={(draft[key] || "false") === "true"}
              onCheckedChange={(on) => setDraft((d) => ({ ...d, [key]: on ? "true" : "false" }))}
            />
            <span className="text-sm">{(draft[key] || "false") === "true" ? "On" : "Off"}</span>
          </div>
        ) : key === "paypal_mode" ? (
          <select
            className="w-full rounded-xl border bg-background px-3 py-2"
            value={draft[key] || "sandbox"}
            onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
          >
            <option value="sandbox">sandbox (test)</option>
            <option value="live">live</option>
          </select>
        ) : (
          <input
            className="w-full rounded-xl border bg-background px-3 py-2"
            type={s.secret ? "password" : "text"}
            name={key.startsWith("bank_") ? `madrasti-${key}` : undefined}
            placeholder={s.secret ? s.masked_value || "••••••••" : ""}
            value={draft[key] || ""}
            onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            data-lpignore={key.startsWith("bank_") ? "true" : undefined}
            data-1p-ignore={key.startsWith("bank_") ? "true" : undefined}
          />
        )}
      </label>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Platform settings</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title="Platform settings guide"
        description="Email, social login, and payments."
      >
        {tab === "email" || tab === "status" ? (
          <div className="space-y-3">
            <p className="font-medium text-foreground">Email setup</p>
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Create mailboxes on your host (cPanel / Google / Microsoft) — e.g.{" "}
                <code className="rounded bg-muted px-1 text-xs">noreply@…</code>,{" "}
                <code className="rounded bg-muted px-1 text-xs">support@…</code>
              </li>
              <li>
                <strong className="text-foreground">Mail server</strong> — save SMTP host + port. No POP/IMAP —
                Madrasti only sends mail.
              </li>
              <li>
                <strong className="text-foreground">From emails</strong> — for each address set name, From, username,
                password → Save → Test.
              </li>
              <li>
                Leave a password field empty to keep the saved password. Type a new value only when changing it.
              </li>
              <li>Optional default SMTP login is used only if a from-email has no username of its own.</li>
            </ol>
          </div>
        ) : null}
        {tab === "social" ? (
          <div className="space-y-3">
            <p className="font-medium text-foreground">Social login</p>
            <p>Enable each provider, paste credentials, then Save &amp; test. Redirect URIs must match exactly.</p>
          </div>
        ) : null}
        {tab === "payments" ? (
          <div className="space-y-3">
            <p className="font-medium text-foreground">Payments</p>
            <p>Open a payment card to set details. Each method stays off until you switch it on and save.</p>
          </div>
        ) : null}
        {tab === "status" ? (
          <div className="space-y-3">
            <p className="font-medium text-foreground">Status</p>
            <p>Soft-launch checklist — green means that piece is configured for production.</p>
          </div>
        ) : null}
      </GuideDrawer>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="email">Email</TabsTrigger>
          <TabsTrigger value="social">Social login</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="status">Status</TabsTrigger>
        </TabsList>

        {/* EMAIL */}
        <TabsContent value="email" className="mt-5 space-y-5">
          <section className="rounded-2xl border bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Mail server (SMTP)</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={busy || testing === "smtp"} onClick={() => void testSmtp()}>
                  <PlugZap className="h-4 w-4" /> {testing === "smtp" ? "Testing…" : "Test server"}
                </Button>
                <Button disabled={busy} onClick={() => void saveTab([...SMTP_KEYS], "SMTP")}>
                  <Save className="h-4 w-4" /> Save server
                </Button>
              </div>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {field("smtp_host", "e.g. mail.yourdomain.com")}
              {field("smtp_port", "587 or 465")}
              {field("smtp_starttls")}
              {field("smtp_ssl")}
            </div>
            <details className="mt-4 rounded-xl border bg-muted/20 px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium">Optional default login</summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                {field("smtp_user")}
                {field("smtp_password")}
              </div>
            </details>
            <div className="mt-4">
              <ResultBanner result={testResults.smtp || null} />
            </div>
          </section>

          <section className="rounded-2xl border bg-card p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">From emails</h2>
              </div>
              <Button type="button" variant="outline" onClick={addMailbox}>
                <Plus className="h-4 w-4" /> Add from email
              </Button>
            </div>

            {mailboxes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No from emails yet.</p>
            ) : (
              <Tabs value={mailboxTab} onValueChange={setMailboxTab}>
                <TabsList className="mb-4 flex h-auto flex-wrap gap-1">
                  {mailboxes.map((m) => (
                    <TabsTrigger key={m.id} value={m.id}>
                      {m.label || m.id}
                    </TabsTrigger>
                  ))}
                </TabsList>

                {mailboxes.map((m) => {
                  const pwDraft = (m.password || "").trim();
                  const pwSaved = Boolean(m.has_password);
                  return (
                    <TabsContent key={m.id} value={m.id} className="space-y-4">
                      <div className="grid max-w-xl gap-3 rounded-xl border bg-muted/20 p-4">
                        <label className="block space-y-1.5 text-sm">
                          <span className="font-medium">Display name</span>
                          <input
                            className="w-full rounded-xl border bg-background px-3 py-2"
                            value={m.label}
                            onChange={(e) => updateMailboxField(m.id, { label: e.target.value })}
                            placeholder="Support"
                          />
                        </label>
                        <label className="block space-y-1.5 text-sm">
                          <span className="font-medium">From</span>
                          <input
                            className="w-full rounded-xl border bg-background px-3 py-2"
                            value={m.address}
                            onChange={(e) => updateMailboxField(m.id, { address: e.target.value })}
                            placeholder="Madrasti Support <support@madrasti.online>"
                          />
                        </label>
                        <label className="block space-y-1.5 text-sm">
                          <span className="flex items-center gap-2 font-medium">
                            Username
                            <Status ok={Boolean((m.username || "").trim())} />
                          </span>
                          <input
                            className="w-full rounded-xl border bg-background px-3 py-2"
                            value={m.username || ""}
                            onChange={(e) => updateMailboxField(m.id, { username: e.target.value })}
                            placeholder="support@madrasti.online"
                            autoComplete="off"
                          />
                        </label>
                        <label className="block space-y-1.5 text-sm">
                          <span className="flex items-center gap-2 font-medium">
                            Password
                            <Status ok={pwSaved || Boolean(pwDraft)} />
                          </span>
                          <input
                            className="w-full rounded-xl border bg-background px-3 py-2"
                            type="password"
                            value={m.password || ""}
                            onChange={(e) => updateMailboxField(m.id, { password: e.target.value })}
                            placeholder={pwSaved ? "••••••••" : "Enter password"}
                            autoComplete="new-password"
                          />
                        </label>
                        <p className="text-xs text-muted-foreground">
                          Id: <code className="rounded bg-muted px-1 py-0.5">{m.id}</code>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="min-w-[240px] flex-1 space-y-1.5 text-sm">
                          <span className="font-medium">Send test to</span>
                          <input
                            className="w-full rounded-xl border bg-background px-3 py-2"
                            type="email"
                            value={testTo}
                            onChange={(e) => setTestTo(e.target.value)}
                            placeholder="you@example.com"
                          />
                        </label>
                        <Button
                          disabled={busy}
                          onClick={() =>
                            void saveMailboxes(mailboxes, m.label || "From email").catch((e) =>
                              toast.error(e instanceof Error ? e.message : "Save failed"),
                            )
                          }
                        >
                          <Save className="h-4 w-4" /> Save this email
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busy || testing === `mail-${m.id}`}
                          onClick={() => void testMailbox(m.id)}
                        >
                          <PlugZap className="h-4 w-4" />
                          {testing === `mail-${m.id}` ? "Sending…" : "Save & test send"}
                        </Button>
                        {m.id !== "noreply" ? (
                          <Button
                            variant="outline"
                            disabled={busy}
                            onClick={() => void removeMailbox(m.id)}
                            className="text-rose-700"
                          >
                            <Trash2 className="h-4 w-4" /> Remove
                          </Button>
                        ) : null}
                      </div>
                      <ResultBanner result={testResults[`mail-${m.id}`] || null} />
                    </TabsContent>
                  );
                })}
              </Tabs>
            )}
          </section>
        </TabsContent>

        {/* SOCIAL */}
        <TabsContent value="social" className="mt-5 space-y-4">
          {SOCIAL.map((provider) => {
            const enabled = (draft[provider.enabledKey] || "false") === "true";
            const redirect = oauthRedirect(provider.id);
            return (
              <section key={provider.id} className="rounded-2xl border bg-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{provider.title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{provider.blurb}</p>
                  </div>
                  <div className="flex items-center gap-3 rounded-xl border px-3 py-2">
                    <span className="text-sm font-medium">Enable</span>
                    <Switch
                      checked={enabled}
                      onCheckedChange={(on) => setDraft((d) => ({ ...d, [provider.enabledKey]: on ? "true" : "false" }))}
                    />
                  </div>
                </div>
                <div className="mt-4 rounded-xl border border-dashed px-3 py-2.5 text-sm">
                  <p className="font-medium">{provider.redirectHint}</p>
                  <code className="mt-1 block break-all text-xs text-muted-foreground">{redirect}</code>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {provider.fields.map((f) => (
                    <div key={f.key} className={f.multiline ? "sm:col-span-2" : undefined}>
                      {field(f.key, f.hint, f.multiline)}
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button disabled={busy || testing === provider.id} onClick={() => void saveAndTestSocial(provider)}>
                    <PlugZap className="h-4 w-4" />
                    {testing === provider.id ? "Testing…" : "Save & test"}
                  </Button>
                </div>
                <div className="mt-3">
                  <ResultBanner result={testResults[provider.id] || null} />
                </div>
              </section>
            );
          })}
        </TabsContent>

        {/* PAYMENTS */}
        <TabsContent value="payments" className="mt-5 space-y-4">
          <section className="rounded-2xl border bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="text-lg font-semibold">Checkout</h2>
              <Button disabled={busy} onClick={() => void saveTab(["payments_currency", "payments_currencies"], "Checkout")}>
                <Save className="h-4 w-4" /> Save checkout
              </Button>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>{field("payments_currency")}</div>
            </div>
            <div className="mt-4 rounded-xl border bg-muted/20 p-4">
              <p className="text-sm font-medium">Allowed currencies for schools and tutors</p>
              <div className="mt-3 flex flex-wrap gap-3">
                {(
                  [
                    ["usd", "USD"],
                    ["cad", "CAD"],
                    ["eur", "EUR"],
                    ["gbp", "GBP"],
                    ["sek", "SEK"],
                    ["nok", "NOK"],
                  ] as const
                ).map(([code, label]) => {
                  let enabled: string[] = [];
                  try {
                    const parsed = JSON.parse(draft.payments_currencies || "[]");
                    if (Array.isArray(parsed)) enabled = parsed.map((x) => String(x).toLowerCase());
                  } catch {
                    enabled = (draft.payments_currencies || "")
                      .split(",")
                      .map((x) => x.trim().toLowerCase())
                      .filter(Boolean);
                  }
                  if (!enabled.length) enabled = ["usd", "cad", "eur", "gbp", "sek", "nok"];
                  const on = enabled.includes(code);
                  return (
                    <label key={code} className="flex items-center gap-2 text-sm">
                      <Switch
                        checked={on}
                        onCheckedChange={(checked) => {
                          const next = checked
                            ? [...new Set([...enabled, code])]
                            : enabled.filter((c) => c !== code);
                          setDraft((d) => ({
                            ...d,
                            payments_currencies: JSON.stringify(next.length ? next : [code]),
                          }));
                        }}
                      />
                      {label}
                    </label>
                  );
                })}
              </div>
            </div>
          </section>

          {(
            [
              {
                id: "stripe",
                title: "Stripe",
                blurb: "Card payments",
                enabledKey: "stripe_enabled",
                ready: Boolean(rowByKey.stripe_secret_key?.configured),
                keys: ["stripe_enabled", "stripe_secret_key", "stripe_publishable_key", "stripe_webhook_secret"],
                fields: ["stripe_publishable_key", "stripe_secret_key", "stripe_webhook_secret"],
              },
              {
                id: "paypal",
                title: "PayPal",
                blurb: "PayPal checkout",
                enabledKey: "paypal_enabled",
                ready: Boolean(rowByKey.paypal_client_id?.configured && rowByKey.paypal_client_secret?.configured),
                keys: ["paypal_enabled", "paypal_client_id", "paypal_client_secret", "paypal_mode"],
                fields: ["paypal_client_id", "paypal_client_secret", "paypal_mode"],
              },
              {
                id: "bank_wire",
                title: "Bank transfer",
                blurb: "Schools pay by transfer. Access opens after you mark it received. Use the real account name, sort code, and account number.",
                enabledKey: "bank_wire_enabled",
                ready: Boolean(
                  (draft.bank_account_name || "").trim() &&
                    (draft.bank_name || "").trim() &&
                    (((draft.bank_sort_code || "").trim() && (draft.bank_account_number || "").trim()) ||
                      (draft.bank_iban || "").trim()),
                ),
                keys: [
                  "bank_wire_enabled",
                  "bank_account_name",
                  "bank_name",
                  "bank_sort_code",
                  "bank_account_number",
                  "bank_iban",
                  "bank_bic",
                  "bank_instructions",
                ],
                fields: [
                  "bank_account_name",
                  "bank_name",
                  "bank_sort_code",
                  "bank_account_number",
                  "bank_iban",
                  "bank_bic",
                  "bank_instructions",
                ],
              },
            ] as const
          ).map((card) => {
            const raw = (draft[card.enabledKey] || "").toLowerCase();
            const on = raw === "true" || raw === "1" || (!raw && card.ready);
            const open = openPayment === card.id;
            return (
              <section key={card.id} className={`rounded-2xl border bg-card ${open ? "border-primary/40 shadow-sm" : ""}`}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-start"
                  onClick={() => setOpenPayment(open ? null : card.id)}
                >
                  <span>
                    <span className="block text-lg font-semibold">{card.title}</span>
                    <span className="mt-1 block text-sm text-muted-foreground">{card.blurb}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        on ? "bg-emerald-50 text-emerald-700" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {on ? "Enabled" : "Off"}
                    </span>
                    <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
                  </span>
                </button>
                {open ? (
                  <div className="space-y-4 border-t px-5 py-4">
                    <div className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
                      <span className="text-sm font-medium">{on ? "Enabled" : "Disabled"}</span>
                      <Switch
                        checked={on}
                        onCheckedChange={(checked) =>
                          setDraft((d) => ({ ...d, [card.enabledKey]: checked ? "true" : "false" }))
                        }
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {card.fields.map((key) => (
                        <div key={key} className={key === "bank_instructions" ? "sm:col-span-2" : undefined}>
                          {field(key, undefined, key === "bank_instructions")}
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        disabled={busy}
                        onClick={() => {
                          const flag = on ? "true" : "false";
                          setDraft((d) => ({ ...d, [card.enabledKey]: flag }));
                          void saveKeys([...card.keys], { [card.enabledKey]: flag })
                            .then(async () => {
                              toast.success(`${card.title} saved`);
                              await loadReadiness();
                            })
                            .catch((e) => toast.error(e instanceof Error ? e.message : "Save failed"));
                        }}
                      >
                        <Save className="h-4 w-4" /> Save {card.title}
                      </Button>
                      <Button
                        variant="outline"
                        disabled={testing === card.id}
                        onClick={() =>
                          void (async () => {
                            setTesting(card.id);
                            try {
                              const flag = on ? "true" : "false";
                              setDraft((d) => ({ ...d, [card.enabledKey]: flag }));
                              await saveKeys([...card.keys], { [card.enabledKey]: flag });
                              const result = await runTest(card.id);
                              if (result.ok) toast.success(result.detail);
                              else toast.error(result.detail);
                            } catch (e) {
                              toast.error(e instanceof Error ? e.message : "Test failed");
                            } finally {
                              setTesting(null);
                            }
                          })()
                        }
                      >
                        <PlugZap className="h-4 w-4" /> {testing === card.id ? "Testing…" : "Save and test"}
                      </Button>
                    </div>
                    <ResultBanner result={testResults[card.id] || null} />
                  </div>
                ) : null}
              </section>
            );
          })}
        </TabsContent>

        {/* STATUS */}
        <TabsContent value="status" className="mt-5 space-y-4">
          <section className="rounded-2xl border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Soft-launch readiness</h2>
                {readiness ? (
                  <p className={`mt-1 text-sm font-medium ${readiness.ready_for_soft_launch ? "text-emerald-600" : "text-amber-600"}`}>
                    {readiness.ready_for_soft_launch ? "Ready" : "Not ready"} · {readiness.environment}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">Load the checklist to review production gates.</p>
                )}
              </div>
              <Button variant="outline" onClick={() => void loadReadiness().catch((e) => toast.error(String(e)))}>
                <ShieldCheck className="h-4 w-4" /> Refresh checklist
              </Button>
            </div>
            {readiness ? (
              <ul className="mt-4 space-y-2 text-sm">
                {readiness.checks.map((c) => (
                  <li key={c.id} className="flex gap-2 rounded-xl border px-3 py-2">
                    <span className={c.ok ? "text-emerald-600" : "text-amber-600"}>{c.ok ? "✓" : "○"}</span>
                    <span>
                      <span className="font-medium">{c.id}</span>
                      <span className="text-muted-foreground"> — {c.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}

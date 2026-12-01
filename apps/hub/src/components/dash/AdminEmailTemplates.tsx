import { useEffect, useMemo, useState } from "react";
import { Eye, Plus, RefreshCw, Save, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Template = {
  id: number;
  key: string;
  name: string;
  purpose: string;
  from_mailbox?: string;
  subject: string;
  body: string;
  variables: string[];
  updated_at?: string | null;
};

type Mailbox = { id: string; label: string; address: string; configured: boolean };

const PURPOSE_LABEL: Record<string, string> = {
  claim: "Claim listing",
  register: "School register",
  join: "Join school",
  welcome: "Welcome",
  reminder: "Reminders",
  billing: "Payments",
  learning: "Learning",
  attendance: "Attendance",
  auth: "Auth",
  support: "Support",
  any: "General",
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

function groupByPurpose(list: Template[]) {
  const map = new Map<string, Template[]>();
  for (const t of list) {
    const key = t.purpose || "any";
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(t);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function AdminEmailTemplates() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [mailboxes, setMailboxes] = useState<Mailbox[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [draft, setDraft] = useState({
    name: "",
    purpose: "welcome",
    from_mailbox: "noreply",
    subject: "",
    body: "",
  });
  const [preview, setPreview] = useState<{ subject: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [testTo, setTestTo] = useState("");

  const selected = useMemo(
    () => templates.find((t) => t.key === selectedKey) || null,
    [templates, selectedKey],
  );
  const groups = useMemo(() => groupByPurpose(templates), [templates]);
  const fromLabel = mailboxes.find((m) => m.id === draft.from_mailbox);

  const load = async () => {
    const [tplRes, boxRes] = await Promise.all([
      fetch(`${API_BASE}/modules/onboarding/email-templates`, { headers: headers() }),
      fetch(`${API_BASE}/modules/onboarding/email-mailboxes`, { headers: headers() }),
    ]);
    if (!tplRes.ok) throw new Error(`Load failed (${tplRes.status})`);
    const list = (await tplRes.json()) as Template[];
    setTemplates(list);
    if (boxRes.ok) setMailboxes((await boxRes.json()) as Mailbox[]);
    const next = list.find((t) => t.key === selectedKey) || list[0];
    if (next) {
      setSelectedKey(next.key);
      setDraft({
        name: next.name,
        purpose: next.purpose,
        from_mailbox: next.from_mailbox || "noreply",
        subject: next.subject,
        body: next.body,
      });
    }
  };

  useEffect(() => {
    void load()
      .then(() => undefined)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selected) return;
    setDraft({
      name: selected.name,
      purpose: selected.purpose,
      from_mailbox: selected.from_mailbox || "noreply",
      subject: selected.subject,
      body: selected.body,
    });
    setPreview(null);
    setCreating(false);
  }, [selected]);

  useEffect(() => {
    if (!draft.subject && !draft.body) return;
    const timer = window.setTimeout(() => {
      void runPreview(true);
    }, 450);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.subject, draft.body, selectedKey]);

  const runPreview = async (silent = false) => {
    if (!silent) setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/onboarding/email-templates/preview`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          key: creating ? undefined : selectedKey || undefined,
          subject: draft.subject,
          body: draft.body,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Preview failed (${res.status})`);
      setPreview({ subject: data.subject, body: data.body });
    } catch (err) {
      if (!silent) toast.error(err instanceof Error ? err.message : "Preview failed");
    } finally {
      if (!silent) setBusy(false);
    }
  };

  const save = async () => {
    if (creating) {
      const key = newKey.trim().toLowerCase().replace(/\s+/g, "_");
      if (!/^[a-z0-9_]{2,64}$/.test(key)) {
        toast.error("Key must be lowercase letters, numbers, underscore");
        return;
      }
      setBusy(true);
      try {
        const res = await fetch(
          `${API_BASE}/modules/onboarding/email-templates?key=${encodeURIComponent(key)}`,
          {
            method: "POST",
            headers: headers(),
            body: JSON.stringify(draft),
          },
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || `Create failed (${res.status})`);
        toast.success(`Created ${key}`);
        setCreating(false);
        setSelectedKey(key);
        await load();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Create failed");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!selectedKey) return;
    setBusy(true);
    try {
      const res = await fetch(
        `${API_BASE}/modules/onboarding/email-templates/${encodeURIComponent(selectedKey)}`,
        {
          method: "PUT",
          headers: headers(),
          body: JSON.stringify(draft),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Save failed (${res.status})`);
      toast.success(`Saved ${selectedKey}`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    const to = testTo.trim();
    if (!to || !to.includes("@")) {
      toast.error("Enter a test recipient email");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/onboarding/email-templates/test-send`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          key: creating ? undefined : selectedKey || undefined,
          to_email: to,
          subject: draft.subject,
          body: draft.body,
          from_mailbox: draft.from_mailbox,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Send failed (${res.status})`);
      toast.success(`Test sent via ${data.channel || "smtp"} from ${data.from || draft.from_mailbox}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Test send failed");
    } finally {
      setBusy(false);
    }
  };

  const startCreate = () => {
    setCreating(true);
    setSelectedKey("");
    setNewKey("");
    setDraft({
      name: "New template",
      purpose: "welcome",
      from_mailbox: "noreply",
      subject: "{{school_name}} ({{school_code}}) — subject",
      body:
        '<div style="font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.55;color:#1f2937;max-width:560px;margin:0 auto;padding:24px">' +
        '<p style="margin:0 0 20px"><img src="https://madrasti.online/madrasti-logo.png?v=4" alt="Madrasti" width="160" style="display:block;border:0" /></p>' +
        "<h2 style=\"margin:0 0 16px;color:#0f8594\">Hello {{contact_name}}</h2>" +
        "<p style=\"margin:0 0 14px\">Message from <strong>{{school_name}}</strong> (code <strong>{{school_code}}</strong>).</p>" +
        '<p style="margin-top:28px;color:#6b7280;font-size:13px">— <strong>{{school_name}}</strong><br/><span style="font-size:12px">School code: <strong>{{school_code}}</strong> · Powered by Madrasti</span></p></div>',
    });
    setPreview(null);
  };

  const vars = selected?.variables || templates[0]?.variables || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Email templates</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Schools send through these templates. Always include {"{{school_name}}"} and {"{{school_code}}"}.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button variant="outline" disabled={busy} onClick={startCreate}>
            <Plus className="h-4 w-4" /> New
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            <Save className="h-4 w-4" /> {creating ? "Create" : "Save"}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)_minmax(320px,0.95fr)]">
        <aside className="max-h-[calc(100vh-12rem)] overflow-y-auto rounded-2xl border bg-card p-3">
          {groups.map(([purpose, rows]) => (
            <div key={purpose} className="mb-4">
              <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {PURPOSE_LABEL[purpose] || purpose}
              </p>
              <ul className="space-y-1">
                {rows.map((t) => {
                  const active = !creating && t.key === selectedKey;
                  return (
                    <li key={t.key}>
                      <button
                        type="button"
                        className={`w-full rounded-xl px-2.5 py-2 text-start transition ${
                          active ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                        }`}
                        onClick={() => {
                          setCreating(false);
                          setSelectedKey(t.key);
                        }}
                      >
                        <span className="block text-sm font-medium leading-snug">{t.name}</span>
                        <span className={`mt-0.5 block truncate text-[11px] ${active ? "opacity-80" : "text-muted-foreground"}`}>
                          {t.key} · {t.from_mailbox || "noreply"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {!templates.length && (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">No templates yet.</p>
          )}
        </aside>

        <section className="space-y-3 rounded-2xl border bg-card p-4">
          {creating && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Template key</span>
              <input
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="e.g. welcome_staff"
              />
            </label>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Title</span>
              <input
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Purpose</span>
              <select
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                value={draft.purpose}
                onChange={(e) => setDraft((d) => ({ ...d, purpose: e.target.value }))}
              >
                {Object.entries(PURPOSE_LABEL).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Send from</span>
            <select
              className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
              value={draft.from_mailbox}
              onChange={(e) => setDraft((d) => ({ ...d, from_mailbox: e.target.value }))}
            >
              {(mailboxes.length
                ? mailboxes
                : [
                    { id: "noreply", label: "No-reply", address: "noreply@madrasti.online", configured: false },
                    { id: "payment", label: "Payment", address: "payment@madrasti.online", configured: false },
                    { id: "hello", label: "Hello", address: "hello@madrasti.online", configured: false },
                    { id: "news", label: "News", address: "news@madrasti.online", configured: false },
                    { id: "support", label: "Support", address: "support@madrasti.online", configured: false },
                  ]
              ).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} — {m.address}
                </option>
              ))}
            </select>
            {fromLabel ? (
              <p className="text-[11px] text-muted-foreground">Configured in Platform settings → From emails</p>
            ) : null}
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Subject</span>
            <input
              className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
              value={draft.subject}
              onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Email body (HTML)</span>
            <textarea
              className="min-h-[320px] w-full rounded-xl border bg-background px-3 py-2 font-mono text-[12px] leading-relaxed"
              value={draft.body}
              onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
              spellCheck={false}
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {["school_name", "school_code", ...vars.filter((v) => v !== "school_name" && v !== "school_code")]
              .slice(0, 20)
              .map((v) => (
                <button
                  key={v}
                  type="button"
                  className="rounded-lg border bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-muted"
                  onClick={() => {
                    const token = `{{${v}}}`;
                    setDraft((d) => ({ ...d, body: `${d.body}${d.body.endsWith("\n") || !d.body ? "" : " "}${token}` }));
                  }}
                >
                  {`{{${v}}}`}
                </button>
              ))}
          </div>
          <div className="flex flex-wrap items-end gap-2 border-t pt-3">
            <label className="min-w-[220px] flex-1 space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Send test to</span>
              <input
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                type="email"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <Button variant="outline" disabled={busy} onClick={() => void sendTest()}>
              <Send className="h-4 w-4" /> Send test
            </Button>
          </div>
        </section>

        <section className="flex min-h-[520px] flex-col overflow-hidden rounded-2xl border bg-[#eef1f4]">
          <div className="flex items-center justify-between gap-2 border-b bg-card px-4 py-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Preview</p>
              <p className="truncate text-sm font-medium">{preview?.subject || draft.subject || "Subject"}</p>
              <p className="truncate text-[11px] text-muted-foreground">From: {fromLabel?.address || draft.from_mailbox}</p>
            </div>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void runPreview(false)}>
              <Eye className="h-4 w-4" /> Refresh
            </Button>
          </div>
          <div className="flex-1 p-3">
            <div className="mx-auto h-full max-w-[560px] overflow-hidden rounded-xl border bg-white shadow-sm">
              <iframe
                title="Email preview"
                className="h-full min-h-[460px] w-full border-0"
                sandbox=""
                srcDoc={
                  preview?.body ||
                  draft.body ||
                  "<p style='font-family:sans-serif;padding:24px;color:#6b7280'>Preview will appear here.</p>"
                }
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

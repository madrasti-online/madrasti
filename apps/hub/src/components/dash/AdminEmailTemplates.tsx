import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Inbox, Mail, RefreshCw, RotateCcw, Save, Search, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { InviteTemplatesEditor } from "@/components/dash/AdminInviteTemplates";

type Lang = "en" | "ar";
type LangMode = "both" | "en" | "ar";
type Fields = { subject: string; heading: string; body: string; button: string; note: string; html: string };
type EditMode = "fields" | "html";
type Category = { id: string; en: string; ar: string };
type Summary = {
  key: string;
  category: string;
  name: string;
  name_ar: string;
  audience: string;
  trigger: string;
  mailbox: string;
  default_mailbox: string;
  enabled: boolean;
  lang: LangMode;
  edited: boolean;
  updated_at: string | null;
  subject_en: string;
};
type Detail = Summary & {
  defaults: Record<Lang, Fields>;
  content: Record<Lang, Fields>;
  variables: string[];
  sample: Record<string, string>;
  has_button: boolean;
};
type Mailbox = { id: string; label: string; address: string };
type Status = {
  smtp_configured: boolean;
  smtp_host: string;
  mailboxes: Mailbox[];
  last_24h: { sent: number; failed: number; logged: number };
  templates: number;
  disabled_templates: number;
};
type OutboxRow = {
  id: string;
  at: string;
  status: "sent" | "failed" | "logged";
  to: string;
  from: string;
  subject: string;
  template: string | null;
  mailbox: string | null;
  error: string | null;
  html?: string;
};

const FIELD_LABELS: { key: keyof Fields; label: string; multiline?: boolean; hint?: string }[] = [
  { key: "subject", label: "Subject" },
  { key: "heading", label: "Heading" },
  {
    key: "body",
    label: "Message",
    multiline: true,
    hint: "Blank line = new paragraph · **bold** · links are clickable · {{variable}} fills in · a paragraph starting with [if variable] only shows when it has a value",
  },
  { key: "button", label: "Button text" },
  { key: "note", label: "Small note (under the button)" },
];

const EMPTY: Fields = { subject: "", heading: "", body: "", button: "", note: "", html: "" };

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}/admin/email${path}`, { ...init, headers: headers() });
  const data = (await res.json().catch(() => ({}))) as T & { detail?: string };
  if (!res.ok) throw new Error((data as { detail?: string }).detail || `Request failed (${res.status})`);
  return data;
}

function when(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

const STATUS_STYLE: Record<OutboxRow["status"], string> = {
  sent: "bg-emerald-100 text-emerald-800",
  failed: "bg-red-100 text-red-800",
  logged: "bg-amber-100 text-amber-800",
};
const STATUS_LABEL: Record<OutboxRow["status"], string> = {
  sent: "Delivered",
  failed: "Failed",
  logged: "Saved only (no SMTP)",
};

export function AdminEmailTemplates() {
  const [tab, setTab] = useState<"system" | "outbox" | "invites">("system");
  const [status, setStatus] = useState<Status | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await api<Status>("/status"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load email status");
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Email centre</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every email Madrasti sends — edit the wording in English and Arabic, preview, test, switch off, and see what was sent.
          </p>
        </div>
        <Button variant="outline" onClick={() => void loadStatus()}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {status && !status.smtp_configured ? (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold">The email server (SMTP) is not set up yet — nothing is delivered.</p>
            <p className="mt-0.5">
              Every email is still built and saved in the <b>Sent log</b> so you can check it. Add the SMTP host, port and login in
              Platform settings → SMTP server, then use “Send test”.
            </p>
          </div>
        </div>
      ) : null}
      {status && status.smtp_configured ? (
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm">
            Sending through <b>{status.smtp_host}</b>. Last 24 hours: {status.last_24h.sent} delivered
            {status.last_24h.failed ? `, ${status.last_24h.failed} failed` : ""}.
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2 border-b pb-2">
        {(
          [
            ["system", `System emails${status ? ` (${status.templates})` : ""}`, Mail],
            ["outbox", "Sent log", Inbox],
            ["invites", "School invite templates", Send],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition ${
              tab === id ? "bg-primary text-primary-foreground" : "hover:bg-muted"
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {tab === "system" ? <SystemEmails mailboxes={status?.mailboxes || []} onChanged={() => void loadStatus()} /> : null}
      {tab === "outbox" ? <Outbox /> : null}
      {tab === "invites" ? <InviteTemplatesEditor /> : null}
    </div>
  );
}

function SystemEmails({ mailboxes, onChanged }: { mailboxes: Mailbox[]; onChanged: () => void }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [list, setList] = useState<Summary[]>([]);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string>("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [draft, setDraft] = useState<Record<Lang, Fields>>({ en: EMPTY, ar: EMPTY });
  const [enabled, setEnabled] = useState(true);
  const [langMode, setLangMode] = useState<LangMode>("both");
  const [mailbox, setMailbox] = useState("");
  const [editLang, setEditLang] = useState<Lang>("en");
  const [editMode, setEditMode] = useState<EditMode>("fields");
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [testTo, setTestTo] = useState("");
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const htmlRef = useRef<HTMLTextAreaElement | null>(null);

  const loadList = useCallback(async () => {
    const data = await api<{ categories: Category[]; templates: Summary[] }>("/templates");
    setCategories(data.categories);
    setList(data.templates);
    setSelected((cur) => cur || data.templates[0]?.key || "");
  }, []);

  useEffect(() => {
    void loadList().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [loadList]);

  const applyDetail = (d: Detail) => {
    setDetail(d);
    const en = { ...EMPTY, ...d.content.en };
    const ar = { ...EMPTY, ...d.content.ar };
    setDraft({ en, ar });
    setEnabled(d.enabled);
    setLangMode(d.lang);
    setMailbox(d.mailbox);
    setEditMode((en.html || ar.html || "").trim() ? "html" : "fields");
  };

  useEffect(() => {
    if (!selected) return;
    setPreview(null);
    void api<Detail>(`/templates/${encodeURIComponent(selected)}`)
      .then(applyDetail)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [selected]);

  const dirty = useMemo(() => {
    if (!detail) return false;
    const same = (a: Fields, b: Fields) => (Object.keys(EMPTY) as (keyof Fields)[]).every((k) => (a[k] || "") === (b[k] || ""));
    return (
      !same(draft.en, detail.content.en) ||
      !same(draft.ar, detail.content.ar) ||
      enabled !== detail.enabled ||
      langMode !== detail.lang ||
      mailbox !== detail.mailbox
    );
  }, [detail, draft, enabled, langMode, mailbox]);

  useEffect(() => {
    if (!detail) return;
    const timer = window.setTimeout(() => {
      void api<{ subject: string; html: string }>(`/templates/${encodeURIComponent(detail.key)}/preview`, {
        method: "POST",
        body: JSON.stringify({ lang: langMode, content: draft }),
      })
        .then(setPreview)
        .catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [detail, draft, langMode]);

  const save = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      const content =
        editMode === "fields"
          ? {
              en: { ...draft.en, html: "" },
              ar: { ...draft.ar, html: "" },
            }
          : {
              en: { ...draft.en, html: draft.en.html || "" },
              ar: { ...draft.ar, html: draft.ar.html || "" },
            };
      const d = await api<Detail>(`/templates/${encodeURIComponent(detail.key)}`, {
        method: "PUT",
        body: JSON.stringify({
          enabled,
          lang: langMode,
          mailbox: mailbox === detail.default_mailbox ? null : mailbox,
          content,
        }),
      });
      applyDetail(d);
      await loadList();
      onChanged();
      toast.success("Saved — new emails use this version");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!detail || !window.confirm("Reset this email to the original Madrasti wording?")) return;
    setBusy(true);
    try {
      const d = await api<Detail>(`/templates/${encodeURIComponent(detail.key)}`, { method: "DELETE" });
      applyDetail(d);
      await loadList();
      onChanged();
      toast.success("Back to the original wording");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    if (!detail) return;
    if (!testTo.includes("@")) {
      toast.error("Enter an email address for the test");
      return;
    }
    setBusy(true);
    try {
      const r = await api<{ ok: boolean; channel: string; error?: string | null; smtp_configured: boolean }>(
        `/templates/${encodeURIComponent(detail.key)}/test`,
        { method: "POST", body: JSON.stringify({ to_email: testTo.trim(), lang: langMode, content: draft }) },
      );
      if (r.channel === "smtp") toast.success(`Test delivered to ${testTo.trim()}`);
      else if (r.channel === "log") toast.message("SMTP not set up — the test was saved in the Sent log only");
      else toast.error(`Sending failed: ${r.error || r.channel}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Test failed");
    } finally {
      setBusy(false);
    }
  };

  const setField = (k: keyof Fields, v: string) => setDraft((d) => ({ ...d, [editLang]: { ...d[editLang], [k]: v } }));

  /** Build branded HTML from simple fields, keeping {{shortcodes}} for copy/edit. */
  const loadHtmlWithShortcodes = async (opts?: { force?: boolean; forLang?: Lang }) => {
    if (!detail) return;
    const langs: Lang[] = opts?.forLang ? [opts.forLang] : ["en", "ar"];
    setBusy(true);
    try {
      const next = { ...draft };
      for (const lg of langs) {
        if (!opts?.force && (next[lg].html || "").trim()) continue;
        const fieldContent = {
          en: { ...draft.en, html: "" },
          ar: { ...draft.ar, html: "" },
        };
        const r = await api<{ subject: string; html: string }>(`/templates/${encodeURIComponent(detail.key)}/preview`, {
          method: "POST",
          body: JSON.stringify({
            lang: lg,
            content: fieldContent,
            placeholders: true,
          }),
        });
        next[lg] = {
          ...next[lg],
          subject: next[lg].subject || r.subject || draft[lg].subject,
          html: r.html || "",
        };
      }
      setDraft(next);
      toast.success("Loaded current email HTML with {{shortcodes}}");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load HTML");
    } finally {
      setBusy(false);
    }
  };

  const copyHtml = async () => {
    const html = draft[editLang].html || "";
    if (!html.trim()) {
      toast.error("No HTML to copy — load it first");
      return;
    }
    try {
      await navigator.clipboard.writeText(html);
      toast.success("HTML copied");
    } catch {
      toast.error("Could not copy — select the text manually");
    }
  };

  const insertVar = (name: string) => {
    const token = `{{${name}}}`;
    const fieldKey: keyof Fields = editMode === "html" ? "html" : "body";
    const el = editMode === "html" ? htmlRef.current : bodyRef.current;
    const cur = draft[editLang][fieldKey];
    if (el && document.activeElement === el) {
      const start = el.selectionStart ?? cur.length;
      const end = el.selectionEnd ?? cur.length;
      setField(fieldKey, cur.slice(0, start) + token + cur.slice(end));
    } else {
      setField(fieldKey, `${cur}${cur && !cur.endsWith(" ") ? " " : ""}${token}`);
    }
  };

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return list.filter(
      (t) =>
        !needle ||
        `${t.name} ${t.name_ar} ${t.key} ${t.audience} ${t.trigger}`.toLowerCase().includes(needle),
    );
  }, [list, q]);

  const mailboxOptions = mailboxes.length
    ? mailboxes
    : [{ id: detail?.mailbox || "noreply", label: detail?.mailbox || "noreply", address: "" }];

  return (
    <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)_minmax(340px,0.9fr)]">
      <aside className="max-h-[calc(100vh-14rem)] overflow-y-auto rounded-2xl border bg-card p-3">
        <div className="mb-3 flex items-center gap-2 rounded-xl border bg-background px-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            className="w-full bg-transparent py-2 text-sm outline-none"
            placeholder="Search emails"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {categories.map((c) => {
          const rows = filtered.filter((t) => t.category === c.id);
          if (!rows.length) return null;
          return (
            <div key={c.id} className="mb-4">
              <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {c.en} · <span dir="rtl">{c.ar}</span>
              </p>
              <ul className="space-y-1">
                {rows.map((t) => {
                  const active = t.key === selected;
                  return (
                    <li key={t.key}>
                      <button
                        type="button"
                        onClick={() => {
                          if (dirty && !window.confirm("Discard unsaved changes?")) return;
                          setSelected(t.key);
                        }}
                        className={`w-full rounded-xl px-2.5 py-2 text-start transition ${
                          active ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-sm font-medium leading-snug">
                          {t.name}
                          {!t.enabled ? (
                            <span className="rounded bg-red-100 px-1.5 text-[10px] font-bold text-red-700">OFF</span>
                          ) : null}
                          {t.edited ? (
                            <span className={`rounded px-1.5 text-[10px] font-bold ${active ? "bg-white/20" : "bg-secondary"}`}>edited</span>
                          ) : null}
                        </span>
                        <span className={`mt-0.5 block truncate text-[11px] ${active ? "opacity-80" : "text-muted-foreground"}`}>
                          To: {t.audience}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </aside>

      <section className="space-y-4 rounded-2xl border bg-card p-4">
        {detail ? (
          <>
            <div>
              <h2 className="text-xl font-bold">{detail.name}</h2>
              <p className="text-sm text-muted-foreground" dir="rtl">
                {detail.name_ar}
              </p>
              <div className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                <span>
                  <b className="text-foreground">Sent to:</b> {detail.audience}
                </span>
                <span>
                  <b className="text-foreground">When:</b> {detail.trigger}
                </span>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2">
                <span className="text-sm font-medium">{enabled ? "Email is ON" : "Email is OFF"}</span>
                <input type="checkbox" className="h-5 w-5 accent-[var(--primary)]" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Language</span>
                <select
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  value={langMode}
                  onChange={(e) => setLangMode(e.target.value as LangMode)}
                >
                  <option value="both">English + Arabic</option>
                  <option value="en">English only</option>
                  <option value="ar">Arabic only</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Send from</span>
                <select
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  value={mailbox}
                  onChange={(e) => setMailbox(e.target.value)}
                >
                  {mailboxOptions.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                      {m.address ? ` — ${m.address}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              {(["en", "ar"] as const).map((lg) => (
                <button
                  key={lg}
                  type="button"
                  onClick={() => setEditLang(lg)}
                  className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${editLang === lg ? "bg-secondary text-secondary-foreground" : "hover:bg-muted"}`}
                >
                  {lg === "en" ? "English text" : "النص العربي"}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditMode("fields");
                  setDraft((d) => ({
                    en: { ...d.en, html: "" },
                    ar: { ...d.ar, html: "" },
                  }));
                }}
                className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${
                  editMode === "fields" ? "bg-primary text-primary-foreground" : "border hover:bg-muted"
                }`}
              >
                Simple fields
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditMode("html");
                  void loadHtmlWithShortcodes();
                }}
                className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${
                  editMode === "html" ? "bg-primary text-primary-foreground" : "border hover:bg-muted"
                }`}
              >
                Full HTML (paste)
              </button>
            </div>

            {editMode === "html" ? (
              <div className="space-y-3" dir="ltr">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Subject</span>
                  <input
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                    value={draft[editLang].subject}
                    onChange={(e) => setField("subject", e.target.value)}
                    dir={editLang === "ar" ? "rtl" : "ltr"}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void loadHtmlWithShortcodes({ force: true, forLang: editLang })}
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Load current HTML + shortcodes
                  </Button>
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void copyHtml()}>
                    Copy HTML
                  </Button>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Complete HTML email (with {"{{shortcodes}}"})</span>
                  <textarea
                    ref={htmlRef}
                    className="min-h-[420px] w-full rounded-xl border bg-background px-3 py-2 font-mono text-[12px] leading-relaxed"
                    value={draft[editLang].html}
                    onChange={(e) => setField("html", e.target.value)}
                    spellCheck={false}
                    placeholder="Loading current template HTML…"
                  />
                  <span className="block text-[11px] text-muted-foreground">
                    This is the current email as HTML with {"{{variables}}"} kept so you can copy, edit, or paste your own.
                    Full documents send as-is; Save to use it.
                  </span>
                </label>
              </div>
            ) : (
              <div className="space-y-3" dir={editLang === "ar" ? "rtl" : "ltr"}>
                {FIELD_LABELS.filter((f) => f.key !== "button" || detail.has_button).map((f) => (
                  <label key={f.key} className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">{f.label}</span>
                    {f.multiline ? (
                      <textarea
                        ref={bodyRef}
                        className="min-h-[180px] w-full rounded-xl border bg-background px-3 py-2 text-sm leading-relaxed"
                        value={draft[editLang][f.key]}
                        onChange={(e) => setField(f.key, e.target.value)}
                      />
                    ) : (
                      <input
                        className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                        value={draft[editLang][f.key]}
                        onChange={(e) => setField(f.key, e.target.value)}
                      />
                    )}
                    {f.hint ? (
                      <span className="block text-[11px] text-muted-foreground" dir="ltr">
                        {f.hint}
                      </span>
                    ) : null}
                  </label>
                ))}
              </div>
            )}

            <div>
              <p className="mb-1 text-xs font-medium text-muted-foreground">
                Variables (click to insert into {editMode === "html" ? "HTML" : "message"})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {detail.variables.map((v) => (
                  <button
                    key={v}
                    type="button"
                    title={detail.sample[v] ? `Example: ${detail.sample[v]}` : v}
                    onClick={() => insertVar(v)}
                    className="rounded-lg border bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-muted"
                  >
                    {`{{${v}}}`}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 border-t pt-3">
              <Button disabled={busy || !dirty} onClick={() => void save()}>
                <Save className="h-4 w-4" /> Save
              </Button>
              <Button variant="outline" disabled={busy || (!detail.edited && detail.enabled && detail.lang === "both" && detail.mailbox === detail.default_mailbox)} onClick={() => void reset()}>
                <RotateCcw className="h-4 w-4" /> Reset to original
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[220px] flex-1 space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Send a test (uses example data)</span>
                <input
                  type="email"
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  placeholder="you@example.com"
                  value={testTo}
                  onChange={(e) => setTestTo(e.target.value)}
                />
              </label>
              <Button variant="outline" disabled={busy} onClick={() => void sendTest()}>
                <Send className="h-4 w-4" /> Send test
              </Button>
            </div>
          </>
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">Choose an email on the left.</p>
        )}
      </section>

      <section className="flex min-h-[560px] flex-col overflow-hidden rounded-2xl border bg-[#eef3f5]">
        <div className="border-b bg-card px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Preview {dirty ? "· unsaved changes" : ""}
          </p>
          <p className="truncate text-sm font-medium">{preview?.subject || "…"}</p>
        </div>
        <iframe
          title="Email preview"
          className="min-h-[520px] w-full flex-1 border-0 bg-white"
          sandbox=""
          srcDoc={preview?.html || "<p style='font-family:sans-serif;padding:24px;color:#6b7280'>Loading preview…</p>"}
        />
      </section>
    </div>
  );
}

function Outbox() {
  const [rows, setRows] = useState<OutboxRow[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<OutboxRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const sp = new URLSearchParams({ limit: "200" });
    if (q.trim()) sp.set("q", q.trim());
    if (status) sp.set("status", status);
    const data = await api<{ items: OutboxRow[] }>(`/outbox?${sp.toString()}`);
    setRows(data.items);
  }, [q, status]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
    }, 250);
    return () => window.clearTimeout(t);
  }, [load]);

  const openRow = async (r: OutboxRow) => {
    try {
      setOpen(await api<OutboxRow>(`/outbox/${encodeURIComponent(r.id)}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open");
    }
  };

  const resend = async (r: OutboxRow) => {
    setBusy(true);
    try {
      const res = await api<{ channel: string; error?: string | null }>(`/outbox/${encodeURIComponent(r.id)}/resend`, { method: "POST" });
      if (res.channel === "smtp") toast.success(`Sent again to ${r.to}`);
      else if (res.channel === "log") toast.message("SMTP not set up — saved in the log only");
      else toast.error(`Failed: ${res.error || res.channel}`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Resend failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-xl border bg-card px-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            className="w-full bg-transparent py-2 text-sm outline-none"
            placeholder="Search by email, subject or template"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select className="rounded-xl border bg-card px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option>
          <option value="sent">Delivered</option>
          <option value="failed">Failed</option>
          <option value="logged">Saved only (no SMTP)</option>
        </select>
        <Button variant="outline" onClick={() => void load()}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">To</th>
              <th className="px-3 py-2">Subject</th>
              <th className="px-3 py-2">Email</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="cursor-pointer border-t hover:bg-muted/40" onClick={() => void openRow(r)}>
                <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">{when(r.at)}</td>
                <td className="px-3 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                </td>
                <td className="px-3 py-2">{r.to}</td>
                <td className="max-w-[360px] truncate px-3 py-2">{r.subject}</td>
                <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">{r.template || "—"}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">
                  No emails yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setOpen(null)}>
          <div className="flex h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-card shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b p-4">
              <div className="min-w-0 text-sm">
                <p className="truncate font-semibold">{open.subject}</p>
                <p className="text-xs text-muted-foreground">
                  To {open.to} · from {open.from} · {when(open.at)}
                </p>
                <p className="mt-1">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[open.status]}`}>{STATUS_LABEL[open.status]}</span>
                  {open.error ? <span className="ms-2 text-xs text-red-700">{open.error}</span> : null}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void resend(open)}>
                  <Send className="h-4 w-4" /> Send again
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setOpen(null)} aria-label="Close">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <iframe title="Sent email" className="w-full flex-1 border-0 bg-white" sandbox="" srcDoc={open.html || ""} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

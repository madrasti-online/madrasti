import { useEffect, useState } from "react";
import { Copy, Eye, MailPlus, RefreshCw, Save, Upload, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type InviteRow = {
  id: number;
  email: string;
  short_code?: string | null;
  purpose: string;
  school_name_hint?: string | null;
  contact_name?: string | null;
  status: string;
  invite_url: string;
  listing_id?: number | null;
  template_key?: string | null;
};

type Template = {
  id: number;
  key: string;
  name: string;
  purpose: string;
  subject: string;
  body: string;
  variables: string[];
};

export function AdminInvites() {
  const [tab, setTab] = useState<"invites" | "templates">("invites");
  const [rows, setRows] = useState<InviteRow[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    email: "",
    contact_name: "",
    school_name_hint: "",
    contact_phone: "",
    listing_id: "",
    purpose: "claim",
    template_key: "claim_v1",
    message: "",
  });
  const [bulkResult, setBulkResult] = useState("");
  const [editKey, setEditKey] = useState("claim_v1");
  const [draft, setDraft] = useState({ name: "", purpose: "claim", subject: "", body: "" });
  const [preview, setPreview] = useState<{ subject: string; body: string } | null>(null);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = {};
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const loadInvites = async () => {
    const res = await fetch(`${API_BASE}/modules/onboarding/school-invites?limit=100`, { headers: headers() });
    if (!res.ok) throw new Error(`Load invites failed (${res.status})`);
    setRows((await res.json()) as InviteRow[]);
  };

  const loadTemplates = async () => {
    const res = await fetch(`${API_BASE}/modules/onboarding/email-templates`, { headers: headers() });
    if (!res.ok) throw new Error(`Load templates failed (${res.status})`);
    const list = (await res.json()) as Template[];
    setTemplates(list);
    const current = list.find((t) => t.key === editKey) || list[0];
    if (current) {
      setEditKey(current.key);
      setDraft({
        name: current.name,
        purpose: current.purpose,
        subject: current.subject,
        body: current.body,
      });
    }
  };

  const refresh = async () => {
    try {
      await Promise.all([loadInvites(), loadTemplates()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Load failed");
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = templates.find((x) => x.key === editKey);
    if (t) {
      setDraft({ name: t.name, purpose: t.purpose, subject: t.subject, body: t.body });
      setPreview(null);
    }
  }, [editKey, templates]);

  useEffect(() => {
    const def = form.purpose === "claim" ? "claim_v1" : "register_v1";
    const match = templates.find((t) => t.purpose === form.purpose) || templates.find((t) => t.key === def);
    if (match) setForm((f) => ({ ...f, template_key: match.key }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.purpose, templates]);

  const createOne = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        email: form.email.trim(),
        contact_name: form.contact_name.trim() || undefined,
        school_name_hint: form.school_name_hint.trim() || undefined,
        contact_phone: form.contact_phone.trim() || undefined,
        purpose: form.purpose,
        template_key: form.template_key,
        message: form.message.trim() || undefined,
        send_email: true,
      };
      if (form.listing_id.trim()) body.listing_id = Number(form.listing_id);
      const res = await fetch(`${API_BASE}/modules/onboarding/school-invites`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(`Invite ${data.short_code} · template ${form.template_key}`);
      setForm((f) => ({ ...f, email: "", contact_name: "", school_name_hint: "", contact_phone: "", listing_id: "" }));
      await loadInvites();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const onBulk = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setBulkResult("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(
        `${API_BASE}/modules/onboarding/school-invites/bulk?purpose=${encodeURIComponent(form.purpose)}&send_email=true`,
        { method: "POST", headers: headers(), body: fd },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Bulk failed (${res.status})`);
      setBulkResult(`Created ${data.created}, failed ${data.failed}`);
      toast.success(`Bulk: ${data.created} invites`);
      await loadInvites();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const saveTemplate = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/onboarding/email-templates/${encodeURIComponent(editKey)}`, {
        method: "PUT",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Save failed (${res.status})`);
      toast.success(`Saved ${editKey}`);
      await loadTemplates();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const runPreview = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/onboarding/email-templates/preview`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({
          key: editKey,
          subject: draft.subject,
          body: draft.body,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Preview failed (${res.status})`);
      setPreview({ subject: data.subject, body: data.body });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast.message("Copied");
  };

  const resendInvite = async (id: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/onboarding/school-invites/${id}/resend`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Resend failed (${res.status})`);
      toast.success(`Resent ${data.short_code || "invite"}`);
      await loadInvites();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Resend failed");
    } finally {
      setBusy(false);
    }
  };

  const revokeInvite = async (id: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/onboarding/school-invites/${id}/revoke`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Revoke failed (${res.status})`);
      toast.success("Invite revoked");
      await loadInvites();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Revoke failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">School invites</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Send invites, upload Excel, and edit email templates with {"{{variables}}"}.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant={tab === "invites" ? "default" : "outline"} onClick={() => setTab("invites")}>
            Invites
          </Button>
          <Button variant={tab === "templates" ? "default" : "outline"} onClick={() => setTab("templates")}>
            Templates
          </Button>
          <Button variant="outline" onClick={() => void refresh()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {tab === "templates" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border bg-card p-5">
            <label className="block text-sm font-medium">
              Select template
              <select
                className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                value={editKey}
                onChange={(e) => setEditKey(e.target.value)}
              >
                {templates.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name} ({t.key})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              Display name
              <input
                className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              />
            </label>
            <label className="block text-sm font-medium">
              Purpose
              <select
                className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                value={draft.purpose}
                onChange={(e) => setDraft((d) => ({ ...d, purpose: e.target.value }))}
              >
                <option value="claim">claim</option>
                <option value="register">register</option>
                <option value="any">any</option>
              </select>
            </label>
            <label className="block text-sm font-medium">
              Subject
              <input
                className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                value={draft.subject}
                onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
              />
            </label>
            <label className="block text-sm font-medium">
              Body
              <textarea
                className="mt-1 min-h-48 w-full rounded-md border bg-background px-3 py-2 font-mono text-xs"
                value={draft.body}
                onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              Variables: {"{{contact_name}} {{school_name}} {{invite_url}} {{short_code}} {{expires_days}} {{message}} {{email}}"}
            </p>
            <div className="flex gap-2">
              <Button type="button" onClick={() => void runPreview()} disabled={busy}>
                <Eye className="h-4 w-4" /> Preview
              </Button>
              <Button type="button" onClick={() => void saveTemplate()} disabled={busy}>
                <Save className="h-4 w-4" /> Save template
              </Button>
            </div>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <h2 className="font-semibold">Preview</h2>
            {preview ? (
              <div className="mt-3 space-y-3 text-sm">
                <div>
                  <div className="text-xs font-bold uppercase text-muted-foreground">Subject</div>
                  <div className="mt-1 rounded-md bg-muted/50 p-3 font-medium">{preview.subject}</div>
                </div>
                <div>
                  <div className="text-xs font-bold uppercase text-muted-foreground">Body</div>
                  <pre className="mt-1 whitespace-pre-wrap rounded-md bg-muted/50 p-3 font-sans text-sm">{preview.body}</pre>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Click Preview to render sample data.</p>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <form onSubmit={createOne} className="space-y-3 rounded-2xl border bg-card p-5">
              <h2 className="flex items-center gap-2 font-semibold">
                <MailPlus className="h-4 w-4 text-primary" /> Create invite
              </h2>
              <label className="block text-sm font-medium">
                Purpose
                <select
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                  value={form.purpose}
                  onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))}
                >
                  <option value="claim">Claim free listing</option>
                  <option value="register">Register new school</option>
                </select>
              </label>
              <label className="block text-sm font-medium">
                Email template
                <select
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                  value={form.template_key}
                  onChange={(e) => setForm((f) => ({ ...f, template_key: e.target.value }))}
                >
                  {templates
                    .filter((t) => t.purpose === form.purpose || t.purpose === "any" || t.key.includes(form.purpose))
                    .map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.name} ({t.key})
                      </option>
                    ))}
                </select>
              </label>
              {(
                [
                  ["email", "Email *"],
                  ["contact_name", "Contact name"],
                  ["school_name_hint", "School name"],
                  ["contact_phone", "Phone"],
                  ["listing_id", "Listing ID (for claim)"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="block text-sm font-medium">
                  {label}
                  <input
                    className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                    value={form[k]}
                    onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                    required={k === "email"}
                    type={k === "email" ? "email" : "text"}
                  />
                </label>
              ))}
              <label className="block text-sm font-medium">
                Message (optional)
                <textarea
                  className="mt-1 min-h-16 w-full rounded-md border bg-background px-3 py-2"
                  value={form.message}
                  onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                />
              </label>
              <Button type="submit" disabled={busy} className="w-full">
                Send invite
              </Button>
            </form>

            <div className="space-y-3 rounded-2xl border bg-card p-5">
              <h2 className="flex items-center gap-2 font-semibold">
                <Upload className="h-4 w-4 text-primary" /> Bulk Excel
              </h2>
              <p className="text-sm text-muted-foreground">
                Headers: <code>email</code>, <code>name</code>, <code>school_name</code>, <code>phone</code>, optional{" "}
                <code>listing_id</code> / <code>slug</code>
              </p>
              <input type="file" accept=".xlsx,.xlsm,.xls" disabled={busy} onChange={(e) => void onBulk(e.target.files?.[0])} />
              {bulkResult ? <p className="text-sm font-medium text-primary">{bulkResult}</p> : null}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">School</th>
                  <th className="px-3 py-2">Purpose</th>
                  <th className="px-3 py-2">Template</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="px-3 py-2 font-mono font-semibold">{r.short_code || "—"}</td>
                    <td className="px-3 py-2">{r.email}</td>
                    <td className="px-3 py-2">{r.school_name_hint || "—"}</td>
                    <td className="px-3 py-2">{r.purpose}</td>
                    <td className="px-3 py-2 font-mono text-xs">{r.template_key || "—"}</td>
                    <td className="px-3 py-2">{r.status}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        <Button type="button" size="sm" variant="ghost" onClick={() => void copy(r.invite_url)}>
                          <Copy className="h-3.5 w-3.5" /> Copy
                        </Button>
                        {r.status === "pending" ? (
                          <>
                            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void resendInvite(r.id)}>
                              <MailPlus className="h-3.5 w-3.5" /> Resend
                            </Button>
                            <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => void revokeInvite(r.id)}>
                              <Ban className="h-3.5 w-3.5" /> Revoke
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                      No invites yet
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

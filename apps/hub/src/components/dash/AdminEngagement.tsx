import { useEffect, useState } from "react";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { adminApi } from "@/lib/admin-api";
import { useLang } from "@/lib/i18n";

type PageId =
  | "ceOverview"
  | "ceInbox"
  | "ceLeads"
  | "ceTickets"
  | "ceAi"
  | "ceKnowledge"
  | "ceAutomation"
  | "ceReports"
  | "ceIntegrations"
  | "ceAudit";

const CHANNELS = ["whatsapp", "messenger", "instagram", "tiktok", "website", "api", "email"] as const;

export function AdminEngagement({ page }: { page: string }) {
  const { t } = useLang();
  const id = (page.startsWith("ce") ? page : "ceOverview") as PageId;
  const [guide, setGuide] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{t("Customer Engagement")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("خدمة العملاء والمبيعات")}</p>
        </div>
        <GuideButton onClick={() => setGuide(true)} />
      </div>
      {id === "ceOverview" ? <Overview /> : null}
      {id === "ceInbox" ? <Inbox /> : null}
      {id === "ceLeads" ? <Leads /> : null}
      {id === "ceTickets" ? <Tickets /> : null}
      {id === "ceAi" || id === "ceIntegrations" || id === "ceAutomation" ? <Settings focus={id} /> : null}
      {id === "ceKnowledge" ? <Knowledge /> : null}
      {id === "ceReports" ? <Reports /> : null}
      {id === "ceAudit" ? <Audit /> : null}
      <GuideDrawer open={guide} onOpenChange={setGuide} title="Customer Engagement">
        <p>Chatwoot account must be the Madrasti account only. Never paste menaSIM tokens here.</p>
        <p>Webhook: POST /api/v1/webhooks/chatwoot with Agent Bot HMAC.</p>
        <p>Start every channel in approval mode. Auto-reply only after a live test passes.</p>
        <p>Tickets are stored in Frappe Helpdesk. This screen is the staff interface.</p>
        <p>Public Facebook/Instagram comments are deferred until Chatwoot supports them.</p>
        <p>Owner connects WhatsApp, Messenger, Instagram and TikTok inside Chatwoot for the Madrasti account.</p>
      </GuideDrawer>
    </div>
  );
}

function Overview() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    adminApi<Record<string, unknown>>("/modules/engagement/admin/overview")
      .then(setData)
      .catch((e: Error) => setErr(e.message));
  }, []);
  if (err) return <p className="text-sm text-destructive">{err}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const cards = [
    ["Open conversations", data.open_conversations],
    ["AI-owned", data.ai_owned],
    ["Human-owned", data.human_owned],
    ["Leads", data.new_leads],
    ["Qualified", data.qualified_leads],
    ["Converted", data.converted_leads],
    ["Failed webhooks", data.failed_webhooks],
    ["AI spend USD (estimate)", data.ai_spend_usd],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map(([k, v]) => (
        <div key={String(k)} className="rounded-2xl border bg-card p-4">
          <div className="text-xs uppercase text-muted-foreground">{k}</div>
          <div className="mt-1 text-2xl font-bold">{v == null ? "—" : String(v)}</div>
        </div>
      ))}
      <p className="sm:col-span-2 text-xs text-muted-foreground">{String(data.pending_social_comments_note || "")}</p>
    </div>
  );
}

function Inbox() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [reply, setReply] = useState("");
  useEffect(() => {
    adminApi<Record<string, unknown>>("/modules/engagement/admin/conversations")
      .then(setData)
      .catch((e: Error) => setErr(e.message));
  }, []);
  const rows: Array<Record<string, unknown>> = Array.isArray(data?.conversations)
    ? (data?.conversations as Array<Record<string, unknown>>)
    : [];
  const payload = (data?.data as { data?: { payload?: unknown[] } } | undefined)?.data?.payload;
  const cw = Array.isArray(payload) ? payload : [];
  async function openConv(id: string) {
    setActive(id);
    setDetail(await adminApi(`/modules/engagement/admin/conversations/${id}`));
  }
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="rounded-2xl border bg-card p-4 lg:col-span-1">
        <h2 className="font-semibold">Conversations</h2>
        {err ? <p className="text-sm text-destructive">{err}</p> : null}
        <ul className="mt-3 space-y-2 text-sm">
          {rows.map((r) => (
            <li key={String(r.id)}>
              <button className="w-full rounded-lg border px-3 py-2 text-start" onClick={() => void openConv(String(r.id))}>
                {String(r.channel)} · {String(r.id)} {r.verified ? "· verified" : ""}
              </button>
            </li>
          ))}
          {cw.map((raw) => {
            const r = raw as { id?: number; meta?: { sender?: { name?: string } } };
            return (
              <li key={String(r.id)}>
                <button className="w-full rounded-lg border px-3 py-2 text-start" onClick={() => void openConv(String(r.id))}>
                  #{r.id} {r.meta?.sender?.name || ""}
                </button>
              </li>
            );
          })}
          {!rows.length && !cw.length ? <li className="text-muted-foreground">No conversations yet.</li> : null}
        </ul>
      </div>
      <div className="rounded-2xl border bg-card p-4 lg:col-span-2">
        {!active ? <p className="text-sm text-muted-foreground">Choose a conversation.</p> : null}
        {detail ? (
          <div className="space-y-3">
            <p className="text-sm">
              Channel {(detail.session as { channel?: string } | null)?.channel} ·{" "}
              {(detail.session as { verified?: boolean } | null)?.verified ? "Verified account" : "Unverified"}
            </p>
            <div className="max-h-80 space-y-2 overflow-y-auto text-sm">
              {((detail.local_messages as Array<{ id: number; role: string; body: string }>) || []).map((m) => (
                <div key={m.id} className="rounded-lg border px-3 py-2">
                  <span className="text-xs uppercase text-muted-foreground">{m.role}</span>
                  <p>{m.body}</p>
                </div>
              ))}
            </div>
            <textarea className="w-full rounded-md border px-3 py-2 text-sm" rows={3} value={reply} onChange={(e) => setReply(e.target.value)} />
            <div className="flex gap-2">
              <Button
                disabled={!reply.trim()}
                onClick={() =>
                  void adminApi(`/modules/engagement/admin/conversations/${active}/reply`, {
                    method: "POST",
                    body: { content: reply, private: false },
                  }).then(() => setReply(""))
                }
              >
                Send
              </Button>
              <Button
                variant="outline"
                onClick={() => void adminApi(`/modules/engagement/admin/conversations/${active}/handover`, { method: "POST", body: {} })}
              >
                Human takeover
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Leads() {
  const [leads, setLeads] = useState<Array<Record<string, string | number | null>>>([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    adminApi<{ leads: Array<Record<string, string | number | null>> }>("/modules/engagement/admin/leads")
      .then((r) => setLeads(r.leads || []))
      .catch((e: Error) => setErr(e.message));
  }, []);
  return (
    <div className="rounded-2xl border bg-card p-4">
      {err ? <p className="text-sm text-destructive">{err}</p> : null}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-start text-muted-foreground">
            <th className="p-2">Type</th>
            <th className="p-2">Status</th>
            <th className="p-2">Name</th>
            <th className="p-2">Email</th>
            <th className="p-2">Interest</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((l) => (
            <tr key={String(l.id)} className="border-t">
              <td className="p-2">{l.lead_type}</td>
              <td className="p-2">{l.status}</td>
              <td className="p-2">{l.name}</td>
              <td className="p-2">{l.email}</td>
              <td className="p-2">{l.service_interest}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!leads.length ? <p className="mt-3 text-sm text-muted-foreground">No leads yet.</p> : null}
    </div>
  );
}

function Tickets() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [comment, setComment] = useState("");
  const [active, setActive] = useState("");
  const [err, setErr] = useState("");
  const load = () =>
    adminApi<Record<string, unknown>>("/modules/engagement/admin/tickets")
      .then(setData)
      .catch((e: Error) => setErr(e.message));
  useEffect(() => {
    void load();
  }, []);
  const hd = (data?.helpdesk as { installed?: boolean; detail?: string }) || {};
  const tickets = (data?.tickets as Array<Record<string, string>>) || [];
  const links = (data?.links as Array<Record<string, string>>) || [];
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-card p-4 text-sm">
        Helpdesk installed: {hd.installed ? "yes" : "no"} {hd.detail ? `· ${hd.detail}` : ""}
      </div>
      {err ? <p className="text-sm text-destructive">{err}</p> : null}
      <div className="rounded-2xl border bg-card p-4 space-y-2">
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <textarea className="w-full rounded-md border px-3 py-2 text-sm" rows={3} placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
        <Button
          disabled={!subject.trim()}
          onClick={() =>
            void adminApi("/modules/engagement/admin/tickets", { method: "POST", body: { subject, description } })
              .then(() => load())
              .catch((e: Error) => setErr(e.message))
          }
        >
          Create ticket
        </Button>
      </div>
      {active ? (
        <div className="rounded-2xl border bg-card p-4 space-y-2">
          <p className="text-sm font-medium">Ticket {active}</p>
          <textarea className="w-full rounded-md border px-3 py-2 text-sm" rows={2} placeholder="Staff comment" value={comment} onChange={(e) => setComment(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!comment.trim()}
              onClick={() =>
                void adminApi(`/modules/engagement/admin/tickets/${encodeURIComponent(active)}/comment`, {
                  method: "POST",
                  body: { comment },
                })
                  .then(() => {
                    setComment("");
                    return load();
                  })
                  .catch((e: Error) => setErr(e.message))
              }
            >
              Add comment
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                void adminApi(`/modules/engagement/admin/tickets/${encodeURIComponent(active)}`, {
                  method: "PATCH",
                  body: { status: "Closed" },
                })
                  .then(() => load())
                  .catch((e: Error) => setErr(e.message))
              }
            >
              Close
            </Button>
          </div>
        </div>
      ) : null}
      <ul className="space-y-2 text-sm">
        {tickets.map((t) => (
          <li key={t.name}>
            <button type="button" className="w-full rounded-xl border px-3 py-2 text-start" onClick={() => setActive(t.name)}>
              {t.name} · {t.subject} · {t.status}
            </button>
          </li>
        ))}
      </ul>
      {links.length ? (
        <p className="text-xs text-muted-foreground">
          Linked conversations: {links.map((l) => `${l.frappe_ticket_name}↔${l.chatwoot_conversation_id || "—"}`).join(", ")}
        </p>
      ) : null}
    </div>
  );
}

function Settings({ focus }: { focus: PageId }) {
  const [s, setS] = useState<Record<string, unknown> | null>(null);
  const [token, setToken] = useState("");
  const [bot, setBot] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () =>
    adminApi<Record<string, unknown>>("/modules/engagement/admin/settings")
      .then(setS)
      .catch((e: Error) => setErr(e.message));
  useEffect(() => {
    void load();
  }, []);
  if (!s) return <p className="text-sm text-muted-foreground">{err || "Loading…"}</p>;
  const channels = (s.channels || {}) as Record<string, { enabled: boolean; ai_mode: string; greeting: string; inbox_id: string }>;
  async function save(patch: Record<string, unknown>) {
    setBusy(true);
    setErr("");
    try {
      const next = await adminApi<Record<string, unknown>>("/modules/engagement/admin/settings", { method: "PUT", body: patch });
      setS(next);
      setMsg("Saved.");
      setToken("");
      setBot("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      {msg ? <p className="text-sm text-emerald-700">{msg}</p> : null}
      {err ? <p className="text-sm text-destructive">{err}</p> : null}
      {focus !== "ceAutomation" ? (
        <section className="rounded-2xl border bg-card p-5 space-y-3">
          <h2 className="font-semibold">Chatwoot</h2>
          <input className="w-full rounded-md border px-3 py-2 text-sm" value={String(s.base_url || "")} onChange={(e) => setS({ ...s, base_url: e.target.value })} />
          <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="Account ID" value={String(s.account_id || "")} onChange={(e) => setS({ ...s, account_id: e.target.value })} />
          <p className="text-xs text-muted-foreground">API token: {s.api_access_token_set ? "set" : "missing"} · Bot secret: {s.agent_bot_secret_set ? "set" : "missing"}</p>
          <input className="w-full rounded-md border px-3 py-2 text-sm" type="password" placeholder="Account API token" value={token} onChange={(e) => setToken(e.target.value)} />
          <input className="w-full rounded-md border px-3 py-2 text-sm" type="password" placeholder="Agent bot secret" value={bot} onChange={(e) => setBot(e.target.value)} />
          <p className="text-xs text-muted-foreground">Webhook {String(s.webhook_path)}</p>
          <p className="text-xs text-muted-foreground">
            Last check: {String(s.last_check_at || "never")} {s.last_check_ok ? "OK" : s.last_check_error ? String(s.last_check_error) : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void save({ base_url: s.base_url, account_id: s.account_id, ...(token ? { api_access_token: token } : {}), ...(bot ? { agent_bot_secret: bot } : {}) })}>
              Save connection
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void adminApi<{ ok: boolean; error?: string }>("/modules/engagement/admin/test-connection", { method: "POST", body: {} })
                  .then((r) => {
                    setMsg(r.ok ? "Connection OK" : r.error || "Failed");
                    void load();
                  })
                  .catch((e: Error) => setErr(e.message))
              }
            >
              Test connection
            </Button>
          </div>
          <label className="flex items-center justify-between gap-3">
            <span>Integration enabled</span>
            <Switch checked={Boolean(s.integration_enabled)} onCheckedChange={(v) => void save({ integration_enabled: v })} />
          </label>
        </section>
      ) : null}
      <section className="rounded-2xl border bg-card p-5 space-y-3">
        <h2 className="font-semibold">AI</h2>
        <label className="flex items-center justify-between gap-3">
          <span>Global AI</span>
          <Switch checked={Boolean(s.ai_global_enabled)} onCheckedChange={(v) => void save({ ai_global_enabled: v })} />
        </label>
        <label className="flex items-center justify-between gap-3">
          <span>Emergency stop</span>
          <Switch checked={Boolean(s.emergency_stop)} onCheckedChange={(v) => void save({ emergency_stop: v })} />
        </label>
        <textarea
          className="w-full rounded-md border px-3 py-2 text-sm"
          rows={4}
          value={String(s.agent_instructions || "")}
          onChange={(e) => setS({ ...s, agent_instructions: e.target.value })}
        />
        <div className="grid gap-2 sm:grid-cols-3">
          <input className="rounded-md border px-3 py-2 text-sm" value={String(s.daily_spend_usd || "")} onChange={(e) => setS({ ...s, daily_spend_usd: e.target.value })} placeholder="Daily USD" />
          <input className="rounded-md border px-3 py-2 text-sm" value={String(s.monthly_spend_usd || "")} onChange={(e) => setS({ ...s, monthly_spend_usd: e.target.value })} placeholder="Monthly USD" />
          <input className="rounded-md border px-3 py-2 text-sm" value={String(s.max_response_chars || "")} onChange={(e) => setS({ ...s, max_response_chars: e.target.value })} placeholder="Max chars" />
        </div>
        <Button disabled={busy} onClick={() => void save({ agent_instructions: s.agent_instructions, daily_spend_usd: s.daily_spend_usd, monthly_spend_usd: s.monthly_spend_usd, max_response_chars: s.max_response_chars })}>
          Save AI limits
        </Button>
      </section>
      <section className="rounded-2xl border bg-card p-5 space-y-3">
        <h2 className="font-semibold">Channels</h2>
        {CHANNELS.map((key) => {
          const ch = channels[key] || { enabled: false, ai_mode: "approval", greeting: "", inbox_id: "" };
          return (
            <div key={key} className="flex flex-wrap items-center gap-3 border-b py-2 last:border-0">
              <span className="w-28 font-medium capitalize">{key}</span>
              <Switch
                checked={ch.enabled}
                onCheckedChange={(v) => void save({ channels: { [key]: { ...ch, enabled: v } } })}
              />
              <select
                className="rounded-md border px-2 py-1 text-sm"
                value={ch.ai_mode}
                onChange={(e) => void save({ channels: { [key]: { ...ch, ai_mode: e.target.value } } })}
              >
                <option value="approval">Approval</option>
                <option value="auto">Auto</option>
                <option value="human">Human only</option>
              </select>
            </div>
          );
        })}
      </section>
    </div>
  );
}

function Knowledge() {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<unknown[]>([]);
  const load = () =>
    adminApi<{ articles: Array<Record<string, unknown>> }>("/modules/engagement/admin/knowledge").then((r) => setItems(r.articles || []));
  useEffect(() => {
    void load();
  }, []);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-card p-4 space-y-2">
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="w-full rounded-md border px-3 py-2 text-sm" rows={5} placeholder="Approved article body" value={body} onChange={(e) => setBody(e.target.value)} />
        <Button
          disabled={!title.trim() || !body.trim()}
          onClick={() =>
            void adminApi("/modules/engagement/admin/knowledge", {
              method: "POST",
              body: { title, body, approved: true, enabled: true },
            }).then(() => {
              setTitle("");
              setBody("");
              return load();
            })
          }
        >
          Save approved article
        </Button>
      </div>
      <div className="flex gap-2">
        <input className="flex-1 rounded-md border px-3 py-2 text-sm" placeholder="Test question" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button onClick={() => void adminApi<{ hits: unknown[] }>("/modules/engagement/admin/knowledge/test", { method: "POST", body: { query: q } }).then((r) => setHits(r.hits || []))}>
          Test
        </Button>
      </div>
      <pre className="overflow-auto rounded-xl border bg-muted/40 p-3 text-xs">{JSON.stringify(hits, null, 2)}</pre>
      <ul className="space-y-2 text-sm">
        {items.map((a) => (
          <li key={String(a.id)} className="rounded-xl border px-3 py-2">
            {String(a.title)} · {a.approved ? "approved" : "draft"} · {a.enabled ? "on" : "off"}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Reports() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    void adminApi<Record<string, unknown>>("/modules/engagement/admin/reports").then(setData);
  }, []);
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return (
    <div className="rounded-2xl border bg-card p-4 text-sm space-y-3">
      <pre className="overflow-auto text-xs">{JSON.stringify(data.conversations_by_channel, null, 2)}</pre>
      <pre className="overflow-auto text-xs">{JSON.stringify(data.leads_by_status, null, 2)}</pre>
      <p className="text-muted-foreground">{String(data.estimates_vs_actual)}</p>
    </div>
  );
}

function Audit() {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  useEffect(() => {
    void adminApi<{ items: Array<Record<string, unknown>> }>("/modules/engagement/admin/audit").then((r) => setItems(r.items || []));
  }, []);
  return (
    <ul className="space-y-2 text-sm">
      {items.map((i) => (
        <li key={String(i.id)} className="rounded-xl border px-3 py-2">
          {String(i.created_at)} · {String(i.action)} · {String(i.detail || "")}
        </li>
      ))}
      {!items.length ? <li className="text-muted-foreground">No engagement audit rows yet.</li> : null}
    </ul>
  );
}

import { useEffect, useMemo, useState } from "react";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { adminApi } from "@/lib/admin-api";
import { useLang } from "@/lib/i18n";
import "@/styles/admin-engagement-desk.css";

type PageId =
  | "ceOverview"
  | "ceInbox"
  | "ceLeads"
  | "ceTickets"
  | "ceAi"
  | "ceKnowledge"
  | "ceUnanswered"
  | "cePlayground"
  | "ceAutomation"
  | "ceReports"
  | "ceIntegrations"
  | "ceAudit";

const CHANNELS = ["whatsapp", "messenger", "instagram", "tiktok", "website", "api", "email"] as const;

const ENGAGEMENT_TAGS = [
  "vip",
  "urgent",
  "lead",
  "parent",
  "school",
  "tutor",
  "follow-up",
  "billing",
  "technical",
] as const;

type InboxBucket = "important" | "social";
type ContactInfo = {
  id?: number | string;
  name?: string;
  email?: string;
  phone?: string;
  vip?: boolean;
  role?: string;
  school_name?: string;
  language?: string;
  country?: string;
  thumbnail?: string;
  channel?: string;
};
type ConvRow = {
  id: string | number;
  channel?: string;
  status?: string;
  labels?: string[];
  unread?: number;
  last_activity_at?: string | number;
  preview?: string;
  contact?: ContactInfo;
  verified?: boolean;
  control_mode?: string;
};
type ChatMsg = {
  id: string | number;
  role: string;
  body: string;
  created_at?: string | number | null;
  private?: boolean;
  sender_name?: string;
};

const SOCIAL_CHANNELS = new Set(["messenger", "instagram", "tiktok", "facebook"]);

function inboxBucketFor(channel: string): InboxBucket {
  const key = (channel || "").toLowerCase();
  return SOCIAL_CHANNELS.has(key) ? "social" : "important";
}

function channelLabel(ch: string) {
  const key = (ch || "").toLowerCase();
  if (key === "whatsapp") return "WhatsApp";
  if (key === "messenger" || key === "facebook") return "Messenger";
  if (key === "instagram") return "Instagram";
  if (key === "tiktok") return "TikTok";
  if (key === "website" || key === "web" || key === "web_widget") return "Website";
  if (key === "email") return "Email";
  if (key === "api") return "API";
  return ch || "Chat";
}

function fmtTime(ts: string | number | null | undefined) {
  if (ts == null || ts === "") return "";
  try {
    const d = typeof ts === "number" ? new Date(ts > 1e12 ? ts : ts * 1000) : new Date(ts);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString(undefined, { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function avatarTone(name: string) {
  const n = (name || "").charCodeAt(0) || 0;
  return ["", "purple", "orange", "pink", "blue"][n % 5] || "";
}

function CustomerAvatar({ name, url }: { name: string; url?: string }) {
  if (url) return <img className="sd-avatar sd-avatar-photo" src={url} alt="" />;
  return <div className={`sd-avatar ${avatarTone(name)}`}>{initials(name || "?")}</div>;
}

function tagClass(tag: string) {
  const key = tag.toLowerCase().replace(/\s+/g, "-");
  return `sd-tag sd-tag-${key}`;
}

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
      {id === "ceUnanswered" ? <Unanswered /> : null}
      {id === "cePlayground" ? <Playground /> : null}
      {id === "ceReports" ? <Reports /> : null}
      {id === "ceAudit" ? <Audit /> : null}
      <GuideDrawer open={guide} onOpenChange={setGuide} title="AI Assistant / Customer Engagement">
        <p>One DeepSeek agent serves Website, WhatsApp, Messenger and Instagram via Chatwoot.</p>
        <p>Publish Knowledge Base articles before expecting accurate answers. Use Playground to test.</p>
        <p>Unanswered Questions collects gaps so you can create articles from real customer queries.</p>
        <p>Chatwoot account must be the Madrasti account only. Never paste menaSIM tokens here.</p>
        <p>Unified Inbox is WhatsApp-style: Support vs Social buckets, channel badges, VIP and tags, contact sidebar.</p>
        <p>Webhook: POST /api/v1/webhooks/chatwoot with Agent Bot HMAC.</p>
        <p>Start every channel in approval mode. Auto-reply only after a live test passes.</p>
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
  const [rows, setRows] = useState<ConvRow[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [reply, setReply] = useState("");
  const [inboxBucket, setInboxBucket] = useState<InboxBucket>("important");
  const [q, setQ] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);

  async function loadList() {
    try {
      const data = await adminApi<{ conversations?: ConvRow[] }>("/modules/engagement/admin/conversations");
      setRows(Array.isArray(data.conversations) ? data.conversations : []);
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load conversations");
    }
  }

  useEffect(() => {
    void loadList();
  }, []);

  const bucketCounts = useMemo(() => {
    let important = 0;
    let social = 0;
    for (const r of rows) {
      if (inboxBucketFor(String(r.channel || r.contact?.channel || "")) === "social") social += 1;
      else important += 1;
    }
    return { important, social };
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (inboxBucketFor(String(r.channel || r.contact?.channel || "")) !== inboxBucket) return false;
      if (!needle) return true;
      const contact = r.contact || {};
      const hay = [contact.name, contact.email, contact.phone, contact.school_name, r.preview, ...(r.labels || [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [rows, inboxBucket, q]);

  const contact = (detail?.contact as ContactInfo | undefined) || {};
  const labels = Array.isArray(detail?.labels) ? (detail?.labels as string[]) : [];
  const session = detail?.session as { control_mode?: string; verified?: boolean; channel?: string } | null;
  const channel = String(detail?.channel || session?.channel || contact.channel || "");
  const messages: ChatMsg[] = (() => {
    const remote = Array.isArray(detail?.messages) ? (detail.messages as ChatMsg[]) : [];
    if (remote.length) return remote;
    return Array.isArray(detail?.local_messages) ? (detail.local_messages as ChatMsg[]) : [];
  })();

  async function openConv(id: string) {
    setActive(id);
    setBusy(true);
    try {
      setDetail(await adminApi(`/modules/engagement/admin/conversations/${id}`));
      setDetailsOpen(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to open conversation");
    } finally {
      setBusy(false);
    }
  }

  async function sendReply() {
    if (!active || !reply.trim()) return;
    setBusy(true);
    try {
      await adminApi(`/modules/engagement/admin/conversations/${active}/reply`, {
        method: "POST",
        body: { content: reply, private: false },
      });
      setReply("");
      await openConv(active);
      await loadList();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Send failed");
    } finally {
      setBusy(false);
    }
  }

  async function takeover() {
    if (!active) return;
    setBusy(true);
    try {
      await adminApi(`/modules/engagement/admin/conversations/${active}/handover`, { method: "POST", body: {} });
      await openConv(active);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Takeover failed");
    } finally {
      setBusy(false);
    }
  }

  async function toggleTag(tag: string) {
    if (!active) return;
    const current = new Set(labels.map((x) => String(x).toLowerCase()));
    const key = tag.toLowerCase();
    if (current.has(key)) current.delete(key);
    else current.add(key);
    const next = Array.from(current);
    setBusy(true);
    try {
      await adminApi(`/modules/engagement/admin/conversations/${active}/labels`, {
        method: "POST",
        body: { labels: next },
      });
      setDetail((prev) => (prev ? { ...prev, labels: next } : prev));
      setRows((prev) =>
        prev.map((r) => (String(r.id) === String(active) ? { ...r, labels: next } : r)),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update tags");
    } finally {
      setBusy(false);
    }
  }

  const displayName = contact.name || (active ? `#${active}` : "Select a conversation");
  const threadMode = Boolean(active);

  return (
    <div className={`ce-desk${threadMode ? " thread-mode" : " list-mode"}`}>
      <div className="sd-app">
        <div className="sd-topbar">
          <div className="sd-brand">
            <div>
              <h1>Unified Inbox</h1>
              <div className="sd-sub">WhatsApp-style desk · VIP tags · contact info</div>
            </div>
          </div>
          <div className="sd-top-actions">
            <button type="button" className="sd-ghost" onClick={() => void loadList()} disabled={busy}>
              Refresh
            </button>
          </div>
        </div>

        <div className="sd-inbox-buckets" role="tablist" aria-label="Inbox">
          <button
            type="button"
            className={`sd-bucket${inboxBucket === "important" ? " active" : ""}`}
            onClick={() => setInboxBucket("important")}
          >
            Support <span className="sd-count">{bucketCounts.important}</span>
          </button>
          <button
            type="button"
            className={`sd-bucket${inboxBucket === "social" ? " active" : ""}`}
            onClick={() => setInboxBucket("social")}
          >
            Social <span className="sd-count">{bucketCounts.social}</span>
          </button>
        </div>

        <div className="sd-filters">
          <div className="sd-search">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, phone, school, tags…"
            />
          </div>
        </div>

        {err ? <div className="sd-error">{err}</div> : null}

        <main className="sd-workspace">
          <aside className="sd-panel sd-list-panel">
            <div className="sd-panel-head">
              <h3>{inboxBucket === "social" ? "Social chats" : "Support chats"}</h3>
            </div>
            <div className="sd-conversations">
              {!filtered.length ? (
                <div className="sd-empty">
                  {inboxBucket === "social"
                    ? "No social chats yet (Messenger / Instagram / TikTok)"
                    : "No chats yet"}
                </div>
              ) : (
                filtered.map((r) => {
                  const c = r.contact || {};
                  const name = c.name || `Chat #${r.id}`;
                  const ch = String(r.channel || c.channel || "");
                  const tags = r.labels || [];
                  const isVip = Boolean(c.vip) || tags.some((t) => String(t).toLowerCase() === "vip");
                  const activeRow = String(active) === String(r.id);
                  return (
                    <button
                      type="button"
                      key={String(r.id)}
                      className={`sd-conversation${activeRow ? " active" : ""}`}
                      onClick={() => void openConv(String(r.id))}
                    >
                      <CustomerAvatar name={name} url={c.thumbnail} />
                      <div className="sd-conv-text">
                        <div className="sd-name">
                          {name}
                          <span className="sd-ch-badge">{channelLabel(ch)}</span>
                          {isVip ? <span className="sd-tag sd-tag-vip">VIP</span> : null}
                        </div>
                        <div className="sd-meta">
                          {tags
                            .filter((t) => String(t).toLowerCase() !== "vip")
                            .slice(0, 2)
                            .map((t) => (
                              <span key={t} className={tagClass(String(t))}>
                                {t}
                              </span>
                            ))}
                          <span className="sd-preview">{r.preview || c.school_name || c.phone || c.email || "—"}</span>
                          {Number(r.unread) > 0 ? <span className="sd-unread-dot" /> : null}
                        </div>
                      </div>
                      <div className="sd-time">{fmtTime(r.last_activity_at)}</div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          <section className="sd-panel sd-chat">
            {!active || !detail ? (
              <>
                <div className="sd-chat-head">
                  <strong>Select a conversation</strong>
                </div>
                <div className="sd-chat-body">
                  <div className="sd-empty">Open a chat to see messages, VIP tags, and contact details.</div>
                </div>
              </>
            ) : (
              <>
                <div className="sd-chat-head">
                  <button
                    type="button"
                    className="sd-icon-btn sd-mobile-toggle"
                    onClick={() => {
                      setActive(null);
                      setDetail(null);
                    }}
                    aria-label="Back to list"
                  >
                    ←
                  </button>
                  <div className="sd-chat-person">
                    <CustomerAvatar name={displayName} url={contact.thumbnail} />
                    <div className="sd-info">
                      <div className="sd-title">
                        {displayName}
                        <span className="sd-ch-badge">{channelLabel(channel)}</span>
                        {contact.vip || labels.some((t) => String(t).toLowerCase() === "vip") ? (
                          <span className="sd-tag sd-tag-vip">VIP</span>
                        ) : null}
                      </div>
                      <div className="sd-subline">
                        {[contact.phone, contact.email, contact.school_name].filter(Boolean).join(" · ") || "—"}
                      </div>
                    </div>
                  </div>
                  <div className="sd-chat-actions">
                    {session?.control_mode !== "human" ? (
                      <button type="button" className="sd-primary" onClick={() => void takeover()} disabled={busy}>
                        Take over
                      </button>
                    ) : (
                      <button type="button" className="sd-primary taken" disabled>
                        Human
                      </button>
                    )}
                    <button
                      type="button"
                      className={`sd-wa-icon-btn${detailsOpen ? " active" : ""}`}
                      onClick={() => setDetailsOpen((v) => !v)}
                      aria-label="Contact details"
                      title="Contact details"
                    >
                      ⋮
                    </button>
                  </div>
                </div>

                <div className="sd-chat-body">
                  {!messages.length ? <div className="sd-empty">No messages in this thread yet.</div> : null}
                  {messages.map((m) => {
                    if (m.role === "activity") {
                      return (
                        <div key={String(m.id)} className="sd-system">
                          {m.body || "Activity"}
                        </div>
                      );
                    }
                    const mine = m.role === "agent" || m.role === "human" || m.role === "bot" || m.role === "assistant";
                    return (
                      <div key={String(m.id)} className={`sd-msg-row${mine ? " me" : ""}`}>
                        <div className="sd-bubble">
                          {m.private ? <em>Note · </em> : null}
                          {m.body}
                          <span className="sd-stamp">{fmtTime(m.created_at)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="sd-composer">
                  <div className="sd-compose-box">
                    <textarea
                      rows={1}
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder="Type a message"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void sendReply();
                        }
                      }}
                    />
                    <div className="sd-compose-foot">
                      <button
                        type="button"
                        className="sd-send"
                        disabled={busy || !reply.trim()}
                        onClick={() => void sendReply()}
                        aria-label="Send"
                      >
                        ➤
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>
        </main>
      </div>

      <div
        className={`sd-details-popover${detailsOpen && detail ? " open" : ""}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) setDetailsOpen(false);
        }}
        role="presentation"
      >
        {detail ? (
          <section className="sd-details-card" role="dialog" aria-modal="true">
            <div className="sd-panel-head">
              <h3>Contact details</h3>
              <button type="button" className="sd-close-pop" onClick={() => setDetailsOpen(false)}>
                ×
              </button>
            </div>
            <div className="sd-details-body">
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
                <CustomerAvatar name={displayName} url={contact.thumbnail} />
                <div>
                  <div className="sd-value">{displayName}</div>
                  <div className="sd-label">{contact.email || "—"}</div>
                </div>
              </div>
              <div className="sd-field">
                <div className="sd-label">Phone</div>
                <div className="sd-value">{contact.phone || "—"}</div>
              </div>
              <div className="sd-field">
                <div className="sd-label">Role</div>
                <div className="sd-value">
                  {contact.role || "—"}
                  {contact.vip ? <span className="sd-tag sd-tag-vip" style={{ marginLeft: 8 }}>VIP</span> : null}
                </div>
              </div>
              <div className="sd-field">
                <div className="sd-label">School</div>
                <div className="sd-value">{contact.school_name || "—"}</div>
              </div>
              <div className="sd-field">
                <div className="sd-label">Language</div>
                <div className="sd-value">{contact.language || "—"}</div>
              </div>
              <div className="sd-field">
                <div className="sd-label">Country</div>
                <div className="sd-value">{contact.country || "—"}</div>
              </div>
              <div className="sd-field">
                <div className="sd-label">Channel</div>
                <div className="sd-value">{channelLabel(channel)}</div>
              </div>
              <div className="sd-field">
                <div className="sd-label">Verified</div>
                <div className="sd-value">{session?.verified ? "Yes" : "No"}</div>
              </div>
              <div className="sd-field">
                <div className="sd-label">Mode</div>
                <div className={`sd-pill${session?.control_mode === "human" ? " human" : ""}`}>
                  {session?.control_mode === "human" ? "Human support" : "AI"}
                </div>
              </div>
              <div className="sd-field">
                <div className="sd-label">Tags</div>
                <div className="sd-tag-picker">
                  {ENGAGEMENT_TAGS.map((tag) => {
                    const on = labels.map((x) => String(x).toLowerCase()).includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        className={`${tagClass(tag)}${on ? " on" : ""}`}
                        onClick={() => void toggleTag(tag)}
                        disabled={busy}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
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
          <input
            className="w-full rounded-md border px-3 py-2 text-sm"
            type="password"
            placeholder="Agent bot HMAC secret (Chatwoot AgentBot.secret — not the access token)"
            value={bot}
            onChange={(e) => setBot(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Webhook {String(s.webhook_path)}. If webhooks return 401, the HMAC secret is wrong — use the Agent Bot <em>secret</em>, not the access token.
          </p>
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Channels</h2>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void adminApi<{
                ok?: boolean;
                missing?: string[];
                updated_channels?: Record<string, unknown>;
                note?: string;
                error?: string;
              }>("/modules/engagement/admin/sync-channels", { method: "POST", body: {} })
                .then((r) => {
                  setMsg(
                    r.ok
                      ? `Synced ${Object.keys(r.updated_channels || {}).join(", ") || "none"}. Missing: ${(r.missing || []).join(", ") || "—"}. ${r.note || ""}`
                      : r.error || "Sync failed",
                  );
                  void load();
                })
                .catch((e: Error) => setErr(e.message))
            }
          >
            Sync from Chatwoot
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Website, Messenger and Instagram use Chatwoot inboxes. Keep Approval until a live message test passes, then switch to Auto.
          WhatsApp appears here after you connect it in Chatwoot.
        </p>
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
              {ch.inbox_id ? <span className="text-xs text-muted-foreground">inbox {ch.inbox_id}</span> : null}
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
  const [category, setCategory] = useState("general");
  const [language, setLanguage] = useState("en");
  const [audience, setAudience] = useState("");
  const [keywords, setKeywords] = useState("");
  const [questions, setQuestions] = useState("");
  const [urls, setUrls] = useState("");
  const [status, setStatus] = useState("draft");
  const [priority, setPriority] = useState("50");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<unknown[]>([]);
  const [err, setErr] = useState("");
  const load = () =>
    adminApi<{ articles: Array<Record<string, unknown>> }>("/modules/engagement/admin/knowledge")
      .then((r) => setItems(r.articles || []))
      .catch((e: Error) => setErr(e.message));
  useEffect(() => {
    void load();
  }, []);
  return (
    <div className="space-y-4">
      {err ? <p className="text-sm text-destructive">{err}</p> : null}
      <div className="rounded-2xl border bg-card p-4 space-y-2">
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="w-full rounded-md border px-3 py-2 text-sm" rows={5} placeholder="Detailed answer" value={body} onChange={(e) => setBody(e.target.value)} />
        <textarea
          className="w-full rounded-md border px-3 py-2 text-sm"
          rows={2}
          placeholder="Questions / variations (one per line)"
          value={questions}
          onChange={(e) => setQuestions(e.target.value)}
        />
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Language (en/ar/…)" value={language} onChange={(e) => setLanguage(e.target.value)} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Audience (parent/school/…)" value={audience} onChange={(e) => setAudience(e.target.value)} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Priority 0–100" value={priority} onChange={(e) => setPriority(e.target.value)} />
        </div>
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="Keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} />
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="Verified URLs (one per line)" value={urls} onChange={(e) => setUrls(e.target.value)} />
        <select className="rounded-md border px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>
        <Button
          disabled={!title.trim() || !body.trim()}
          onClick={() =>
            void adminApi("/modules/engagement/admin/knowledge", {
              method: "POST",
              body: {
                title,
                body,
                category,
                language,
                target_audience: audience || null,
                keywords: keywords || null,
                questions: questions
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean),
                urls: urls
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean),
                status,
                priority: Number(priority) || 50,
              },
            })
              .then(() => {
                setTitle("");
                setBody("");
                setQuestions("");
                setUrls("");
                setKeywords("");
                return load();
              })
              .catch((e: Error) => setErr(e.message))
          }
        >
          Save article
        </Button>
      </div>
      <div className="flex gap-2">
        <input className="flex-1 rounded-md border px-3 py-2 text-sm" placeholder="Test retrieval question" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button
          onClick={() =>
            void adminApi<{ hits: unknown[] }>("/modules/engagement/admin/knowledge/test", { method: "POST", body: { query: q } }).then((r) =>
              setHits(r.hits || []),
            )
          }
        >
          Test search
        </Button>
      </div>
      <pre className="overflow-auto rounded-xl border bg-muted/40 p-3 text-xs">{JSON.stringify(hits, null, 2)}</pre>
      <ul className="space-y-2 text-sm">
        {items.map((a) => (
          <li key={String(a.id)} className="rounded-xl border px-3 py-2">
            <div className="font-medium">{String(a.title)}</div>
            <div className="text-xs text-muted-foreground">
              {String(a.status || (a.approved ? "published" : "draft"))} · {String(a.language)} · {String(a.category)}
              {a.target_audience ? ` · ${String(a.target_audience)}` : ""} · priority {String(a.priority ?? "—")}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Unanswered() {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () =>
    adminApi<{ items: Array<Record<string, unknown>> }>("/modules/engagement/admin/unanswered?status=open")
      .then((r) => setItems(r.items || []))
      .catch((e: Error) => setErr(e.message));
  useEffect(() => {
    void load();
  }, []);
  async function convert(id: number, question: string) {
    setBusy(true);
    setErr("");
    try {
      await adminApi(`/modules/engagement/admin/unanswered/${id}`, {
        method: "PATCH",
        body: {
          title: question.slice(0, 120),
          body: `Customer asked: ${question}\n\n(Draft answer — edit before relying on this article.)`,
          publish: false,
        },
      });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  async function dismiss(id: number) {
    setBusy(true);
    try {
      await adminApi(`/modules/engagement/admin/unanswered/${id}`, { method: "PATCH", body: { status: "dismissed" } });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {err ? <p className="text-sm text-destructive">{err}</p> : null}
      {!items.length ? <p className="text-sm text-muted-foreground">No open unanswered questions.</p> : null}
      <ul className="space-y-2 text-sm">
        {items.map((i) => (
          <li key={String(i.id)} className="rounded-xl border px-3 py-3 space-y-2">
            <p>{String(i.question)}</p>
            <p className="text-xs text-muted-foreground">
              {String(i.channel || "—")} · {String(i.language || "—")} · score {String(i.kb_best_score || "—")} · {String(i.created_at || "")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} size="sm" onClick={() => void convert(Number(i.id), String(i.question))}>
                Create draft article
              </Button>
              <Button disabled={busy} size="sm" variant="outline" onClick={() => void dismiss(Number(i.id))}>
                Dismiss
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Playground() {
  const [message, setMessage] = useState("");
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [log, setLog] = useState<Array<{ role: string; body: string }>>([]);
  const [hits, setHits] = useState<unknown[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function send() {
    if (!message.trim()) return;
    setBusy(true);
    setErr("");
    const userMsg = message.trim();
    setMessage("");
    setLog((prev) => [...prev, { role: "user", body: userMsg }]);
    try {
      const r = await adminApi<{
        session_id: number;
        reply?: string;
        skipped?: boolean;
        reason?: string;
        kb_hits?: unknown[];
      }>("/modules/engagement/admin/playground", {
        method: "POST",
        body: { message: userMsg, session_id: sessionId },
      });
      setSessionId(r.session_id);
      setHits(r.kb_hits || []);
      if (r.skipped) {
        setLog((prev) => [...prev, { role: "system", body: `Skipped: ${r.reason || "unknown"}` }]);
      } else {
        setLog((prev) => [...prev, { role: "assistant", body: r.reply || "(empty)" }]);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Playground failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Test the advisor with live Knowledge Base and tools. Replies are not sent to WhatsApp, Messenger, Instagram or the website widget.
      </p>
      {err ? <p className="text-sm text-destructive">{err}</p> : null}
      <div className="rounded-2xl border bg-card p-4 min-h-[240px] space-y-3">
        {log.map((m, idx) => (
          <div key={`${m.role}-${idx}`} className={`text-sm ${m.role === "user" ? "text-foreground" : "text-muted-foreground"}`}>
            <span className="font-medium uppercase text-xs tracking-wide">{m.role}</span>
            <p className="mt-0.5 whitespace-pre-wrap">{m.body}</p>
          </div>
        ))}
        {!log.length ? <p className="text-sm text-muted-foreground">Ask a sample parent, school or tutor question…</p> : null}
      </div>
      <div className="flex gap-2">
        <input
          className="flex-1 rounded-md border px-3 py-2 text-sm"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Message"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <Button disabled={busy || !message.trim()} onClick={() => void send()}>
          Send
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setSessionId(null);
            setLog([]);
            setHits([]);
          }}
        >
          Reset
        </Button>
      </div>
      {hits.length ? <pre className="overflow-auto rounded-xl border bg-muted/40 p-3 text-xs">{JSON.stringify(hits, null, 2)}</pre> : null}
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

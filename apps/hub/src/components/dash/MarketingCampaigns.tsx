import { useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Campaign = {
  id: number;
  name: string;
  channel: string;
  audience: string;
  message: string;
  budget_gbp?: number | null;
  status: string;
  scope?: string;
  school_name?: string | null;
  created_at?: string | null;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

function channelLabel(channel: string) {
  if (channel === "email") return tx("Email", "البريد الإلكتروني");
  if (channel === "sms") return tx("SMS", "رسالة نصية");
  if (channel === "in_app") return tx("In-app", "داخل التطبيق");
  if (channel === "ads") return tx("Ads", "إعلانات");
  return channel;
}

function campaignStatusLabel(status: string) {
  if (status === "Draft") return tx("Draft", "مسودة");
  if (status === "Scheduled") return tx("Scheduled", "مجدولة");
  if (status === "Active") return tx("Active", "نشطة");
  if (status === "Sent") return tx("Sent", "مُرسلة");
  return status;
}

export function MarketingCampaigns({ scope }: { scope: "school" | "admin" }) {
  useLang();
  const [rows, setRows] = useState<Campaign[]>([]);
  const [form, setForm] = useState({
    name: "",
    channel: "email",
    audience: scope === "admin" ? "All users" : "All parents",
    message: "",
    budget_gbp: "",
    status: "Draft",
  });

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/campaigns`, { headers: headers() });
    if (!res.ok) throw new Error(`${tx("Load failed", "فشل التحميل")} (${res.status})`);
    setRows((await res.json()) as Campaign[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
  }, []);

  const create = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/campaigns`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        name: form.name,
        channel: form.channel,
        audience: form.audience,
        message: form.message,
        budget_gbp: form.budget_gbp ? Number(form.budget_gbp) : null,
        status: form.status,
      }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || tx("Create failed", "فشل الإنشاء"));
    toast.success(tx("Campaign saved", "حُفظت الحملة"));
    setForm({
      name: "",
      channel: "email",
      audience: scope === "admin" ? "All users" : "All parents",
      message: "",
      budget_gbp: "",
      status: "Draft",
    });
    await load();
  };

  const setStatus = async (id: number, status: string) => {
    const res = await fetch(`${API_BASE}/modules/ops/campaigns/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || tx("Update failed", "فشل التحديث"));
    toast.success(campaignStatusLabel(status));
    await load();
  };

  const remove = async (id: number) => {
    const res = await fetch(`${API_BASE}/modules/ops/campaigns/${id}`, { method: "DELETE", headers: headers() });
    if (!res.ok && res.status !== 204) throw new Error(tx("Delete failed", "فشل الحذف"));
    toast.success(tx("Deleted", "حُذف"));
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Marketing campaigns", "حملات التسويق")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {scope === "admin" ? tx("Platform growth campaigns.", "حملات نمو المنصة.") : tx("School parent / community outreach.", "تواصل المدرسة مع أولياء الأمور والمجتمع.")}
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
        </Button>
      </div>

      <div className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-3">
        <input className="rounded-md border px-3 py-2 text-sm" placeholder={tx("Campaign name", "اسم الحملة")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select className="rounded-md border px-3 py-2 text-sm" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
          <option value="email">{tx("Email", "البريد الإلكتروني")}</option>
          <option value="sms">{tx("SMS", "رسالة نصية")}</option>
          <option value="in_app">{tx("In-app", "داخل التطبيق")}</option>
          <option value="ads">{tx("Ads", "إعلانات")}</option>
        </select>
        <input className="rounded-md border px-3 py-2 text-sm" placeholder={tx("Audience", "الجمهور")} value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} />
        <input className="rounded-md border px-3 py-2 text-sm" placeholder={tx("Budget £ (optional)", "الميزانية £ (اختياري)")} value={form.budget_gbp} onChange={(e) => setForm({ ...form, budget_gbp: e.target.value })} />
        <select className="rounded-md border px-3 py-2 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
          <option value="Draft">{tx("Draft", "مسودة")}</option>
          <option value="Scheduled">{tx("Scheduled", "مجدولة")}</option>
          <option value="Active">{tx("Active", "نشطة")}</option>
        </select>
        <textarea className="rounded-md border px-3 py-2 text-sm md:col-span-3" rows={3} placeholder={tx("Message / creative", "الرسالة / المحتوى الإبداعي")} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
        <Button
          className="md:col-span-3"
          disabled={!form.name.trim() || !form.message.trim()}
          onClick={() => void create().catch((e) => toast.error(String(e)))}
        >
          <Plus className="h-4 w-4" /> {tx("Create campaign", "إنشاء حملة")}
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">{tx("Campaign", "الحملة")}</th>
              <th className="px-3 py-2">{tx("Channel", "القناة")}</th>
              <th className="px-3 py-2">{tx("Audience", "الجمهور")}</th>
              <th className="px-3 py-2">{tx("Budget", "الميزانية")}</th>
              <th className="px-3 py-2">{tx("Status", "الحالة")}</th>
              <th className="px-3 py-2">{tx("Actions", "الإجراءات")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0 align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-muted-foreground line-clamp-2">{r.message}</div>
                  {scope === "admin" && r.school_name && <div className="text-xs text-muted-foreground">{tx("School", "المدرسة")}: {r.school_name}</div>}
                </td>
                <td className="px-3 py-2">{channelLabel(r.channel)}</td>
                <td className="px-3 py-2">{r.audience === "All users" ? tx("All users", "كل المستخدمين") : r.audience === "All parents" ? tx("All parents", "كل أولياء الأمور") : r.audience}</td>
                <td className="px-3 py-2">{r.budget_gbp != null ? `£${r.budget_gbp}` : "—"}</td>
                <td className="px-3 py-2">{campaignStatusLabel(r.status)}</td>
                <td className="px-3 py-2 space-x-1 whitespace-nowrap">
                  {r.status === "Draft" && (
                    <Button size="sm" variant="outline" onClick={() => void setStatus(r.id, "Active").catch((e) => toast.error(String(e)))}>
                      {tx("Activate", "تفعيل")}
                    </Button>
                  )}
                  {r.status === "Active" && (
                    <Button size="sm" variant="outline" onClick={() => void setStatus(r.id, "Sent").catch((e) => toast.error(String(e)))}>
                      {tx("Mark sent", "تعليم كمُرسلة")}
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => void remove(r.id).catch((e) => toast.error(String(e)))}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td className="px-3 py-8 text-center text-muted-foreground" colSpan={6}>
                  {tx("No campaigns yet.", "لا توجد حملات بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

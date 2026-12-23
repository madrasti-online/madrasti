import { useEffect, useState } from "react";
import { Copy, MailPlus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Invite = {
  id: number;
  email: string;
  parent_name?: string | null;
  short_code?: string | null;
  status: string;
  invite_url: string;
  created_at?: string | null;
};

export function SchoolFamilies() {
  useLang();
  const [rows, setRows] = useState<Invite[]>([]);
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [form, setForm] = useState({ email: "", parent_name: "", message: "" });

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/academic/parent-invites`, { headers: headers() });
    if (!res.ok) throw new Error(`${tx("Load failed", "فشل التحميل")} (${res.status})`);
    setRows((await res.json()) as Invite[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/parent-invites`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          email: form.email.trim(),
          parent_name: form.parent_name.trim() || undefined,
          message: form.message.trim() || undefined,
          send_email: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `${tx("Failed", "فشل")} (${res.status})`);
      toast.success(`${tx("Invite", "دعوة")} ${data.short_code}`);
      if (data.invite_url) {
        await navigator.clipboard.writeText(data.invite_url);
        toast.message(tx("Invite link copied", "نُسخ رابط الدعوة"));
      }
      setForm({ email: "", parent_name: "", message: "" });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tx("Create failed", "فشل الإنشاء"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Families", "العائلات")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{tx("Invite parents to join this school.", "ادعُ أولياء الأمور للانضمام إلى هذه المدرسة.")}</p>
        </div>
        <div className="flex items-center gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
          </Button>
        </div>
      </div>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title={tx("Families guide", "دليل العائلات")}
        description={tx("What this page is for, and when to use invite vs student join QR.", "الغرض من هذه الصفحة ومتى تستخدم الدعوة أو رمز انضمام الطالب.")}
      >
        <div className="space-y-3 text-sm text-muted-foreground">
          <p>
            <strong>{tx("Families", "العائلات")}</strong> {tx("manages parent accounts for your school. An invite creates a parent membership so they can sign in and see their children.", "تدير حسابات أولياء الأمور لمدرستك. تنشئ الدعوة عضوية ولي أمر حتى يتمكن من تسجيل الدخول ورؤية أبنائه.")}
          </p>
          <p>
            <strong>{tx("Invite", "الدعوة")}</strong> {tx("is for parents who are not on Madrasti yet (or not linked to this school). They get an email/link, accept it, and join as a parent of this school.", "مخصّصة لأولياء الأمور غير المسجّلين بعد في مدرستي (أو غير المرتبطين بهذه المدرسة). يصلهم بريد/رابط فيقبلونه وينضمون كأولياء أمور لهذه المدرسة.")}
          </p>
          <p>
            {tx("If you already added a student with the parent email under", "إذا أضفت طالباً مسبقاً ببريد ولي الأمر ضمن")} <strong>{tx("Students", "الطلاب")}</strong>{tx(", you can also send the", "، يمكنك أيضاً إرسال")} <strong>{tx("join QR", "رمز الانضمام")}</strong> {tx("from that student profile. Use the same parent email so kids appear under their account.", "من ملف ذلك الطالب. استخدم بريد ولي الأمر نفسه حتى يظهر الأبناء تحت حسابه.")}
          </p>
          <p>
            {tx("Tip: invite first when onboarding a family; use student join QR when the child record already exists and you just need the parent linked.", "نصيحة: ابدأ بالدعوة عند استقبال عائلة؛ استخدم رمز انضمام الطالب عندما يكون سجل الطفل موجوداً وتحتاج فقط ربط ولي الأمر.")}
          </p>
        </div>
      </GuideDrawer>

      <form onSubmit={create} className="grid gap-3 rounded-2xl border bg-card p-5 md:grid-cols-2">
        <h2 className="md:col-span-2 flex items-center gap-2 font-semibold">
          <MailPlus className="h-4 w-4 text-primary" /> {tx("Invite parent", "دعوة ولي أمر")}
        </h2>
        <input
          className="rounded-md border bg-background px-3 py-2"
          type="email"
          required
          placeholder={tx("Parent email *", "بريد ولي الأمر *")}
          value={form.email}
          onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
        />
        <input
          className="rounded-md border bg-background px-3 py-2"
          placeholder={tx("Parent name", "اسم ولي الأمر")}
          value={form.parent_name}
          onChange={(e) => setForm((f) => ({ ...f, parent_name: e.target.value }))}
        />
        <textarea
          className="md:col-span-2 min-h-20 rounded-md border bg-background px-3 py-2"
          placeholder={tx("Optional message", "رسالة اختيارية")}
          value={form.message}
          onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
        />
        <Button type="submit" disabled={busy} className="md:col-span-2">
          {tx("Send invite", "إرسال الدعوة")}
        </Button>
      </form>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">{tx("Code", "الرمز")}</th>
              <th className="px-3 py-2">{tx("Email", "البريد")}</th>
              <th className="px-3 py-2">{tx("Name", "الاسم")}</th>
              <th className="px-3 py-2">{tx("Status", "الحالة")}</th>
              <th className="px-3 py-2">{tx("Link", "الرابط")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-mono font-semibold">{r.short_code || "—"}</td>
                <td className="px-3 py-2">{r.email}</td>
                <td className="px-3 py-2">{r.parent_name || "—"}</td>
                <td className="px-3 py-2">{r.status === "pending" ? tx("pending", "معلّق") : r.status === "accepted" ? tx("accepted", "مقبول") : r.status === "revoked" ? tx("revoked", "ملغى") : r.status}</td>
                <td className="px-3 py-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    type="button"
                    onClick={() => void navigator.clipboard.writeText(r.invite_url).then(() => toast.message(tx("Copied", "نُسخ")))}
                  >
                    <Copy className="h-3.5 w-3.5" /> {tx("Copy", "نسخ")}
                  </Button>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                  {tx("No parent invites yet", "لا توجد دعوات لأولياء الأمور بعد")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

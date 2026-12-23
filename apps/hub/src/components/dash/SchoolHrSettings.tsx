import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { Link } from "@tanstack/react-router";
import { tx, useLang } from "@/lib/i18n";

type Staff = {
  user_id: number;
  full_name: string;
  role: string;
  department?: string | null;
  designation?: string | null;
  shift_name?: string | null;
  working_hours?: string | null;
  contract_notes?: string | null;
};

type PaySettings = {
  payment_gateway_mode: string;
  school_stripe_publishable?: string | null;
  has_school_stripe_secret?: boolean;
  school_paypal_client_id?: string | null;
  has_school_paypal_secret?: boolean;
};

const PROFILE_FIELDS: { key: "department" | "designation" | "shift_name" | "working_hours"; en: string; ar: string }[] = [
  { key: "department", en: "Department", ar: "القسم" },
  { key: "designation", en: "Designation", ar: "المسمى" },
  { key: "shift_name", en: "Shift name", ar: "اسم الوردية" },
  { key: "working_hours", en: "Working hours", ar: "ساعات العمل" },
];

function roleLabel(role: string) {
  const map: Record<string, [string, string]> = {
    teacher: ["Teacher", "معلم"],
    assistant: ["Assistant", "مساعد"],
    admin: ["Admin", "مدير"],
    school_admin: ["School admin", "مدير المدرسة"],
    manager: ["Manager", "مدير إداري"],
    accountant: ["Accountant", "محاسب"],
    school_accountant: ["School accountant", "محاسب المدرسة"],
  };
  const key = role.toLowerCase();
  const hit = map[key];
  return hit ? tx(hit[0], hit[1]) : role.replace(/_/g, " ");
}

export function SchoolHrSettings() {
  useLang();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [pay, setPay] = useState<PaySettings | null>(null);
  const [open, setOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [profile, setProfile] = useState({ department: "", designation: "", shift_name: "", working_hours: "", contract_notes: "" });
  const [gateway, setGateway] = useState({
    payment_gateway_mode: "platform",
    school_stripe_publishable: "",
    school_stripe_secret: "",
    school_paypal_client_id: "",
    school_paypal_secret: "",
  });
  const [busy, setBusy] = useState(false);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAccessToken();
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const load = async () => {
    const [s, p] = await Promise.all([
      fetch(`${API_BASE}/modules/hr_finance/staff-profiles`, { headers: headers() }),
      fetch(`${API_BASE}/modules/hr_finance/payment-settings`, { headers: headers() }),
    ]);
    const sd = await s.json();
    const pd = await p.json();
    if (!s.ok) throw new Error(sd.detail || tx("Staff failed", "تعذّر تحميل الموظفين"));
    if (!p.ok) throw new Error(pd.detail || tx("Settings failed", "تعذّر تحميل الإعدادات"));
    setStaff(sd as Staff[]);
    setPay(pd as PaySettings);
    setGateway((g) => ({
      ...g,
      payment_gateway_mode: pd.payment_gateway_mode || "platform",
      school_stripe_publishable: pd.school_stripe_publishable || "",
      school_paypal_client_id: pd.school_paypal_client_id || "",
    }));
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
  }, []);

  const openStaff = (row: Staff) => {
    setSelected(row.user_id);
    setProfile({
      department: row.department || "",
      designation: row.designation || "",
      shift_name: row.shift_name || "",
      working_hours: row.working_hours || "",
      contract_notes: row.contract_notes || "",
    });
    setOpen(true);
  };

  const saveProfile = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/staff-profiles`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({ user_id: selected, ...profile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Save failed", "فشل الحفظ"));
      toast.success(tx("Staff profile saved", "تم حفظ ملف الموظف"));
      setOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "فشل الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  const saveGateway = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/payment-settings`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify(gateway),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Save failed", "فشل الحفظ"));
      toast.success(tx("Payment settings saved", "تم حفظ إعدادات الدفع"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "فشل الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("HR & Finance settings", "إعدادات الموارد البشرية والمالية")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{tx("Departments, contracts, shifts and payment gateway.", "الأقسام والعقود والورديات وبوابة الدفع.")}</p>
        </div>
        <GuideButton onClick={() => setGuideOpen(true)} />
      </div>
      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title={tx("HR settings guide", "دليل إعدادات الموارد البشرية")}
        description={tx("Staff roles and payment gateway.", "أدوار الموظفين وبوابة الدفع.")}
      >
        <p>
          {tx(
            "Roles are created in People → Staff (admin, manager, teacher, accountant, assistant). This page stores HR details such as department, designation, shift and contract notes.",
            "تُنشأ الأدوار من الأفراد ← الموظفون (مدير، مدير إداري، معلم، محاسب، مساعد). تحفظ هذه الصفحة تفاصيل الموارد البشرية مثل القسم والمسمى والوردية وملاحظات العقد.",
          )}
        </p>
        <p>
          {tx(
            "Turn on the school’s own gateway only if you want Stripe or PayPal to settle into the school account. Leave secret fields blank to keep a saved secret.",
            "فعّل بوابة المدرسة فقط إذا أردت أن تصل مدفوعات Stripe أو PayPal إلى حساب المدرسة. اترك حقول الأسرار فارغة للإبقاء على السر المحفوظ.",
          )}
        </p>
      </GuideDrawer>

      <section className="rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{tx("Staff HR profiles", "ملفات الموظفين")}</h2>
          <Button asChild variant="outline">
            <Link to="/dashboard/$page" params={{ page: "staff" }}>{tx("Create staff", "إنشاء موظف")}</Link>
          </Button>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-start text-sm">
            <thead className="border-b text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-2 py-2">{tx("Name", "الاسم")}</th>
                <th className="px-2 py-2">{tx("Role", "الدور")}</th>
                <th className="px-2 py-2">{tx("Department", "القسم")}</th>
                <th className="px-2 py-2">{tx("Designation", "المسمى")}</th>
                <th className="px-2 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.user_id} className="border-b last:border-0">
                  <td className="px-2 py-2 font-medium">{s.full_name}</td>
                  <td className="px-2 py-2">{roleLabel(s.role)}</td>
                  <td className="px-2 py-2">{s.department || "—"}</td>
                  <td className="px-2 py-2">{s.designation || "—"}</td>
                  <td className="px-2 py-2">
                    <button type="button" className="text-primary" onClick={() => openStaff(s)}>{tx("Edit", "تعديل")}</button>
                  </td>
                </tr>
              ))}
              {staff.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-2 py-6 text-center text-muted-foreground">{tx("No staff yet", "لا يوجد موظفون بعد")}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">{tx("Payment gateway", "بوابة الدفع")}</h2>
        <div className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
          <div>
            <div className="text-sm font-semibold">{tx("Use school’s own gateway", "استخدام بوابة المدرسة")}</div>
            <div className="text-xs text-muted-foreground">{tx("Off keeps Madrasti platform Stripe / PayPal", "عند الإيقاف تبقى بوابة مدرستي Stripe / PayPal")}</div>
          </div>
          <Switch
            checked={gateway.payment_gateway_mode === "school"}
            onCheckedChange={(on) => setGateway({ ...gateway, payment_gateway_mode: on ? "school" : "platform" })}
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm font-semibold">
            {tx("Stripe publishable", "مفتاح Stripe العام")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={gateway.school_stripe_publishable} onChange={(e) => setGateway({ ...gateway, school_stripe_publishable: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            {tx("Stripe secret", "سر Stripe")} {pay?.has_school_stripe_secret ? tx("(saved)", "(محفوظ)") : ""}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="password" value={gateway.school_stripe_secret} onChange={(e) => setGateway({ ...gateway, school_stripe_secret: e.target.value })} placeholder={tx("Leave blank to keep", "اتركه فارغًا للإبقاء")} />
          </label>
          <label className="text-sm font-semibold">
            {tx("PayPal client id", "معرّف عميل PayPal")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={gateway.school_paypal_client_id} onChange={(e) => setGateway({ ...gateway, school_paypal_client_id: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            {tx("PayPal secret", "سر PayPal")} {pay?.has_school_paypal_secret ? tx("(saved)", "(محفوظ)") : ""}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="password" value={gateway.school_paypal_secret} onChange={(e) => setGateway({ ...gateway, school_paypal_secret: e.target.value })} placeholder={tx("Leave blank to keep", "اتركه فارغًا للإبقاء")} />
          </label>
        </div>
        <Button disabled={busy} onClick={() => void saveGateway()}>{tx("Save payment settings", "حفظ إعدادات الدفع")}</Button>
      </section>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>{tx("Staff member", "الموظف")}</SheetTitle>
          </SheetHeader>
          {PROFILE_FIELDS.map((field) => (
            <label key={field.key} className="text-sm font-semibold">
              {tx(field.en, field.ar)}
              <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={profile[field.key]} onChange={(e) => setProfile({ ...profile, [field.key]: e.target.value })} />
            </label>
          ))}
          <label className="text-sm font-semibold">
            {tx("Contract notes", "ملاحظات العقد")}
            <textarea className="mt-1 w-full rounded-md border px-3 py-2 font-normal" rows={3} value={profile.contract_notes} onChange={(e) => setProfile({ ...profile, contract_notes: e.target.value })} />
          </label>
          <Button disabled={busy || !selected} onClick={() => void saveProfile()}>{tx("Save profile", "حفظ الملف")}</Button>
        </SheetContent>
      </Sheet>
    </div>
  );
}

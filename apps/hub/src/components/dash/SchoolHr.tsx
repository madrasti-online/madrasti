import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Overview = {
  currency: string;
  employees: number;
  teachers: number;
  income: number;
  expenses: number;
  outstanding_fees: number;
  outstanding_teacher_pay: number;
  net: number;
  frappe_company?: string | null;
  status?: { mode?: string; days_left?: number | null };
};

const money = (n: number, currency: string) =>
  new Intl.NumberFormat(tx("en-GB", "ar"), { style: "currency", currency: (currency || "gbp").toUpperCase() }).format(n);

export function SchoolHr() {
  useLang();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    const headers: HeadersInit = {};
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    void fetch(`${API_BASE}/modules/hr_finance/overview`, { headers })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.detail || tx(`Status ${res.status}`, `الحالة ${res.status}`));
        setData(body as Overview);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : tx("Could not load overview", "تعذّر تحميل الملخص")));
  }, []);

  const cards = data
    ? [
        [tx("Employees", "الموظفون"), String(data.employees)],
        [tx("Teachers", "المعلمون"), String(data.teachers)],
        [tx("Income", "الإيرادات"), money(data.income, data.currency)],
        [tx("Expenses", "المصروفات"), money(data.expenses, data.currency)],
        [tx("Fees outstanding", "رسوم مستحقة"), money(data.outstanding_fees, data.currency)],
        [tx("Teacher pay due", "رواتب معلمين مستحقة"), money(data.outstanding_teacher_pay, data.currency)],
        [tx("Net", "الصافي"), money(data.net, data.currency)],
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("HR & Finance", "الموارد البشرية والمالية")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{tx("People, fees, expenses and teacher pay for this school.", "الأفراد والرسوم والمصروفات ورواتب المعلمين لهذه المدرسة.")}</p>
        </div>
        <GuideButton onClick={() => setGuideOpen(true)} />
      </div>
      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title={tx("HR & Finance guide", "دليل الموارد البشرية والمالية")}
        description={tx("Where to add staff and choose school roles.", "أين تضيف الموظفين وتختار أدوار المدرسة.")}
      >
        <p>
          {tx(
            "Add school admin, manager, teacher, accountant or assistant under People → Staff → Create staff. Choose the role in the drawer; assistants can be linked to a teacher.",
            "أضف مدير المدرسة أو المدير الإداري أو المعلم أو المحاسب أو المساعد من الأفراد ← الموظفون ← إنشاء موظف. اختر الدور في اللوحة الجانبية؛ ويمكن ربط المساعدين بمعلم.",
          )}
        </p>
        <p>
          <Link to="/dashboard/$page" params={{ page: "staff" }} className="font-semibold text-primary">
            {tx("People → Staff → Create staff", "الأفراد ← الموظفون ← إنشاء موظف")}
          </Link>
        </p>
      </GuideDrawer>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([label, value], i) => (
          <div
            key={label}
            style={{ animationDelay: `${i * 60}ms` }}
            className="animate-in fade-in zoom-in-95 fill-mode-both rounded-2xl border bg-card p-4"
          >
            <div className="text-xs uppercase text-muted-foreground">{label}</div>
            <div className="mt-1 text-2xl font-bold">{value}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {([
          ["staff", tx("Staff & roles", "الموظفون والأدوار")],
          ["finance", tx("Student fees", "رسوم الطلاب")],
          ["expenses", tx("Expenses", "المصروفات")],
          ["teacherPay", tx("Teacher payments", "رواتب المعلمين")],
          ["leave", tx("Leave", "الإجازات")],
          ["accounting", tx("Accounting", "المحاسبة")],
          ["reports", tx("Reports", "التقارير")],
          ["hrSettings", tx("Settings", "الإعدادات")],
        ] as [string, string][]).map(([page, label]) => (
          <Link
            key={page}
            to="/dashboard/$page"
            params={{ page }}
            className="rounded-full border bg-card px-4 py-2 text-sm font-semibold"
          >
            {label}
          </Link>
        ))}
      </div>
      {data?.frappe_company ? (
        <p className="text-sm text-muted-foreground">{tx("Books company:", "شركة الدفاتر:")} {data.frappe_company}</p>
      ) : null}
    </div>
  );
}

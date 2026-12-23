import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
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
  new Intl.NumberFormat("en-GB", { style: "currency", currency: (currency || "gbp").toUpperCase() }).format(n);

export function SchoolHr() {
  useLang();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const headers: HeadersInit = {};
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    void fetch(`${API_BASE}/modules/hr_finance/overview`, { headers })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.detail || `Status ${res.status}`);
        setData(body as Overview);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load overview"));
  }, []);

  const cards = data
    ? [
        ["Employees", String(data.employees)],
        ["Teachers", String(data.teachers)],
        ["Income", money(data.income, data.currency)],
        ["Expenses", money(data.expenses, data.currency)],
        ["Fees outstanding", money(data.outstanding_fees, data.currency)],
        ["Teacher pay due", money(data.outstanding_teacher_pay, data.currency)],
        ["Net", money(data.net, data.currency)],
      ]
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{tx("HR & Finance", "الموارد البشرية والمالية")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{tx("People, fees, expenses and teacher pay for this school.", "الأفراد والرسوم والمصروفات ورواتب المعلمين لهذه المدرسة.")}</p>
      </div>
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
      <div className="rounded-2xl border bg-card p-4 text-sm">
        <div className="font-semibold">School roles</div>
        <p className="mt-1 text-muted-foreground">
          Add school admin, manager, teacher, accountant or assistant under{" "}
          <Link to="/dashboard/$page" params={{ page: "staff" }} className="font-semibold text-primary">People → Staff → Create staff</Link>.
          Choose the role in the drawer; assistants can be linked to a teacher.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          ["staff", "Staff & roles"],
          ["finance", "Student fees"],
          ["expenses", "Expenses"],
          ["teacherPay", "Teacher payments"],
          ["leave", "Leave"],
          ["accounting", "Accounting"],
          ["reports", "Reports"],
          ["hrSettings", "Settings"],
        ].map(([page, label]) => (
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
        <p className="text-sm text-muted-foreground">Books company: {data.frappe_company}</p>
      ) : null}
    </div>
  );
}

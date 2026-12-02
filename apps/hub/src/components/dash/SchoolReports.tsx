import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import madrastiLogo from "@/assets/madrasti-logo.png.asset.json";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type StudentRow = {
  id: number;
  name: string;
  class_name?: string | null;
  attendance: string;
  fees_due: number;
  fees_paid: number;
};
type ClassRow = {
  id: number;
  name: string;
  teacher?: string | null;
  students: number;
  attendance: string;
  semester_fees: number[];
};
type TeacherRow = {
  name: string;
  email: string;
  role: string;
  classes: string[];
  registers: number;
};
type Finance = {
  currency: string;
  collected: number;
  outstanding: number;
  overdue: number;
  expenses: number;
  net: number;
  categories: { category: string; amount: number }[];
  months: { month: string; income: number; expenses: number }[];
  recent_expenses: {
    id: number;
    expense_no: string;
    expense_on: string;
    category: string;
    payee: string;
    description: string;
    amount: number;
    payment_method: string;
  }[];
};

const COLORS = ["#0d9488", "#f59e0b", "#6366f1", "#ef4444", "#14b8a6", "#8b5cf6", "#f97316", "#64748b"];

const money = (n: number, currency: string) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: (currency || "gbp").toUpperCase() }).format(n);

function absoluteUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("//")) return `${window.location.protocol}${url}`;
  if (url.startsWith("/uploads") || url.startsWith("uploads")) {
    const path = url.startsWith("/") ? url : `/${url}`;
    try {
      return new URL(path, API_BASE.replace(/\/api\/v1\/?$/, "/")).toString();
    } catch {
      return path;
    }
  }
  if (url.startsWith("/")) return `${window.location.origin}${url}`;
  return url;
}

function downloadBlob(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

function openHtmlReport(html: string) {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (!win) {
    // Popup blocked — fall back to same-tab open
    window.location.assign(url);
    return;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function SchoolReports() {
  const [tab, setTab] = useState<"finance" | "students" | "classes" | "teachers">("finance");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [finance, setFinance] = useState<Finance | null>(null);
  const [schoolName, setSchoolName] = useState("School");
  const [schoolLogo, setSchoolLogo] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const headers: HeadersInit = {};
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    void Promise.all([
      fetch(`${API_BASE}/modules/ops/school/reports`, { headers }),
      fetch(`${API_BASE}/modules/ops/school/settings`, { headers }),
    ])
      .then(async ([reportRes, settingsRes]) => {
        const data = await reportRes.json();
        if (!reportRes.ok) throw new Error(data.detail || `Status ${reportRes.status}`);
        setStudents(data.students || []);
        setClasses(data.classes || []);
        setTeachers(data.teachers || []);
        setFinance(data.finance || null);
        if (settingsRes.ok) {
          const settings = await settingsRes.json();
          setSchoolName(settings.name || "School");
          setSchoolLogo(absoluteUrl(settings.logo_url));
        }
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load reports"));
  }, []);

  const madrastiLogoUrl = absoluteUrl(madrastiLogo.url);

  const brandHeaderHtml = () => {
    const schoolImg = schoolLogo
      ? `<img src="${escapeHtml(schoolLogo)}" alt="${escapeHtml(schoolName)}" style="height:56px;max-width:140px;object-fit:contain" />`
      : `<div style="height:56px;width:56px;border-radius:12px;background:#0d9488;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700">${escapeHtml(schoolName.slice(0, 1))}</div>`;
    const madrastiImg = `<img src="${escapeHtml(madrastiLogoUrl)}" alt="Madrasti" style="height:48px;max-width:140px;object-fit:contain" />`;
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:2px solid #0d9488;padding-bottom:16px;margin-bottom:20px">
      <div style="display:flex;align-items:center;gap:12px">${schoolImg}<div><div style="font-size:22px;font-weight:800">${escapeHtml(schoolName)}</div><div style="font-size:12px;color:#666;text-transform:uppercase;letter-spacing:.04em">${escapeHtml(tab)} report</div></div></div>
      <div style="text-align:right">${madrastiImg}<div style="font-size:11px;color:#666;margin-top:4px">Powered by Madrasti</div></div>
    </div>`;
  };

  const monthChart = useMemo(
    () =>
      (finance?.months || []).map((m) => ({
        month: m.month,
        Income: m.income,
        Expenses: m.expenses,
        Result: m.income - m.expenses,
      })),
    [finance],
  );

  const reportBodyHtml = () => {
    const cur = finance?.currency || "gbp";
    const kpi =
      finance && tab === "finance"
        ? `<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:16px 0">
            ${[
              ["Collected", finance.collected],
              ["Outstanding", finance.outstanding],
              ["Overdue", finance.overdue],
              ["Expenses", finance.expenses],
              ["Net", finance.net],
            ]
              .map(
                ([l, v]) =>
                  `<div style="border:1px solid #ddd;border-radius:12px;padding:12px"><div style="font-size:11px;text-transform:uppercase;color:#666">${l}</div><div style="font-size:20px;font-weight:700">${money(Number(v), cur)}</div></div>`,
              )
              .join("")}
          </div>`
        : "";
    let table = "";
    if (tab === "finance" && finance) {
      table = `<h3>Monthly</h3><table border="1" cellpadding="6" cellspacing="0" width="100%"><tr><th>Month</th><th>Income</th><th>Expenses</th><th>Result</th></tr>${finance.months
        .map(
          (m) =>
            `<tr><td>${m.month}</td><td>${money(m.income, cur)}</td><td>${money(m.expenses, cur)}</td><td>${money(m.income - m.expenses, cur)}</td></tr>`,
        )
        .join("")}</table>
        <h3 style="margin-top:20px">Categories</h3>
        <table border="1" cellpadding="6" cellspacing="0" width="100%"><tr><th>Category</th><th>Spent</th></tr>${finance.categories
          .map((c) => `<tr><td>${escapeHtml(c.category)}</td><td>${money(c.amount, cur)}</td></tr>`)
          .join("")}</table>`;
    } else if (tab === "students") {
      table = `<table border="1" cellpadding="6" cellspacing="0" width="100%"><tr><th>Student</th><th>Class</th><th>Attendance</th><th>Paid</th><th>Due</th></tr>${students
        .map((s) => `<tr><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.class_name || "")}</td><td>${escapeHtml(s.attendance)}</td><td>${s.fees_paid}</td><td>${s.fees_due}</td></tr>`)
        .join("")}</table>`;
    } else if (tab === "classes") {
      table = `<table border="1" cellpadding="6" cellspacing="0" width="100%"><tr><th>Class</th><th>Teacher</th><th>Students</th><th>Attendance</th></tr>${classes
        .map((c) => `<tr><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.teacher || "")}</td><td>${c.students}</td><td>${escapeHtml(c.attendance)}</td></tr>`)
        .join("")}</table>`;
    } else {
      table = `<table border="1" cellpadding="6" cellspacing="0" width="100%"><tr><th>Teacher</th><th>Role</th><th>Classes</th><th>Registers</th></tr>${teachers
        .map((t) => `<tr><td>${escapeHtml(t.name)}</td><td>${escapeHtml(t.role)}</td><td>${escapeHtml(t.classes.join(", "))}</td><td>${t.registers}</td></tr>`)
        .join("")}</table>`;
    }
    return `${kpi}${table}`;
  };

  const exportExcel = () => {
    const html = `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${escapeHtml(schoolName)} ${tab} report</title>
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>${escapeHtml(tab)}</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head>
<body style="font-family:Segoe UI,Arial,sans-serif;padding:24px">
${brandHeaderHtml()}
<div style="margin-bottom:12px;font-size:12px;color:#666">Exported ${new Date().toLocaleString("en-GB")} · Currency ${(finance?.currency || "gbp").toUpperCase()}</div>
${reportBodyHtml()}
</body></html>`;
    downloadBlob(
      `${schoolName.replace(/[^\w\-]+/g, "_").toLowerCase() || "school"}-${tab}-report.xls`,
      `\uFEFF${html}`,
      "application/vnd.ms-excel;charset=utf-8",
    );
  };

  const exportPdf = () => {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(schoolName)} ${tab} report</title>
<style>
  body{font-family:Segoe UI,Arial,sans-serif;padding:24px;color:#111}
  table{border-collapse:collapse;width:100%}
  th,td{border:1px solid #ddd;padding:6px;text-align:left}
  @media print{body{padding:0}}
</style>
</head>
<body>
${brandHeaderHtml()}
<div style="margin-bottom:12px;font-size:12px;color:#666">Printed ${new Date().toLocaleString("en-GB")}</div>
${reportBodyHtml()}
<script>
  window.addEventListener("load", function () {
    setTimeout(function () { window.focus(); window.print(); }, 400);
  });
</script>
</body></html>`;
    openHtmlReport(html);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Reports</h1>
          <p className="mt-1 text-sm text-muted-foreground">Live school figures with charts and export.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportExcel}>Export Excel</Button>
          <Button onClick={exportPdf}>Export PDF</Button>
        </div>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        {(["finance", "students", "classes", "teachers"] as const).map((name) => (
          <button
            key={name}
            type="button"
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${tab === name ? "bg-primary text-primary-foreground" : "border bg-card"}`}
            onClick={() => setTab(name)}
          >
            {name[0].toUpperCase() + name.slice(1)}
          </button>
        ))}
      </div>
      {tab === "finance" && finance ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ["Collected", finance.collected, "text-teal-700"],
              ["Outstanding", finance.outstanding, "text-amber-700"],
              ["Overdue", finance.overdue, "text-red-700"],
              ["Expenses", finance.expenses, "text-indigo-700"],
              ["Net", finance.net, "text-emerald-700"],
            ].map(([label, value, tone], i) => (
              <div
                key={String(label)}
                style={{ animationDelay: `${i * 70}ms` }}
                className="animate-in fade-in slide-in-from-bottom-2 fill-mode-both rounded-2xl border bg-card p-4"
              >
                <div className="text-xs uppercase text-muted-foreground">{label}</div>
                <div className={`mt-1 text-2xl font-bold ${tone}`}>{money(Number(value), finance.currency)}</div>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="animate-in fade-in duration-700 rounded-2xl border bg-card p-4">
              <div className="mb-3 text-sm font-semibold">Income vs expenses</div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={monthChart}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Area type="monotone" dataKey="Income" stroke="#0d9488" fill="#0d9488" fillOpacity={0.25} />
                    <Area type="monotone" dataKey="Expenses" stroke="#6366f1" fill="#6366f1" fillOpacity={0.2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="animate-in fade-in duration-700 rounded-2xl border bg-card p-4">
              <div className="mb-3 text-sm font-semibold">Spend by category</div>
              <div className="h-64">
                {finance.categories.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={finance.categories} dataKey="amount" nameKey="category" innerRadius={50} outerRadius={90}>
                        {finance.categories.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="grid h-full place-items-center text-sm text-muted-foreground">No expenses recorded</div>
                )}
              </div>
            </div>
          </div>
          <div className="animate-in fade-in duration-700 rounded-2xl border bg-card p-4">
            <div className="mb-3 text-sm font-semibold">Monthly result</div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthChart}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="Result" fill="#14b8a6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <div className="flex items-center justify-between border-b px-3 py-2">
              <span className="text-xs font-semibold uppercase text-muted-foreground">Latest expenses</span>
              <a className="text-sm font-semibold text-primary" href="/dashboard/expenses">Open ledger</a>
            </div>
            <table className="w-full text-left text-sm">
              <tbody>
                {finance.recent_expenses.map((row) => (
                  <tr key={row.id} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <div className="font-medium">{row.payee}</div>
                      <div className="text-xs text-muted-foreground">{row.expense_on} · {row.category}</div>
                    </td>
                    <td className="px-3 py-2 text-right">{money(row.amount, finance.currency)}</td>
                  </tr>
                ))}
                {finance.recent_expenses.length === 0 ? (
                  <tr><td className="px-3 py-6 text-center text-muted-foreground">Record expenses in the ledger</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      {tab !== "finance" ? (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          {tab === "students" ? (
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Class</th>
                  <th className="px-3 py-2">Attendance</th>
                  <th className="px-3 py-2">Fees paid</th>
                  <th className="px-3 py-2">Fees due</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">{s.name}</td>
                    <td className="px-3 py-2">{s.class_name || "—"}</td>
                    <td className="px-3 py-2">{s.attendance}</td>
                    <td className="px-3 py-2">{s.fees_paid.toFixed(2)}</td>
                    <td className="px-3 py-2">{s.fees_due.toFixed(2)}</td>
                  </tr>
                ))}
                {students.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No students yet</td></tr>
                ) : null}
              </tbody>
            </table>
          ) : null}
          {tab === "classes" ? (
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Class</th>
                  <th className="px-3 py-2">Teacher</th>
                  <th className="px-3 py-2">Students</th>
                  <th className="px-3 py-2">Attendance</th>
                  <th className="px-3 py-2">Semester fees</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">{c.name}</td>
                    <td className="px-3 py-2">{c.teacher || "—"}</td>
                    <td className="px-3 py-2">{c.students}</td>
                    <td className="px-3 py-2">{c.attendance}</td>
                    <td className="px-3 py-2">{c.semester_fees.length ? c.semester_fees.join(" · ") : "—"}</td>
                  </tr>
                ))}
                {classes.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No classes yet</td></tr>
                ) : null}
              </tbody>
            </table>
          ) : null}
          {tab === "teachers" ? (
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Teacher</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Classes</th>
                  <th className="px-3 py-2">Registers</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((t) => (
                  <tr key={t.email} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">{t.name}</td>
                    <td className="px-3 py-2">{t.role}</td>
                    <td className="px-3 py-2">{t.classes.join(", ") || "—"}</td>
                    <td className="px-3 py-2">{t.registers}</td>
                  </tr>
                ))}
                {teachers.length === 0 ? (
                  <tr><td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">No teachers yet</td></tr>
                ) : null}
              </tbody>
            </table>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

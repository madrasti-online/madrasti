import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Child = {
  id: number;
  full_name: string;
  year_label?: string | null;
  school_name: string;
  class_name?: string | null;
  teacher_name?: string | null;
  attendance_rate?: string | null;
  status: string;
};

type AttRow = {
  date: string;
  child: string;
  session: string;
  status: string;
};

export function ParentLive({ page }: { page: "children" | "attendance" }) {
  useLang();
  const [children, setChildren] = useState<Child[]>([]);
  const [attendance, setAttendance] = useState<AttRow[]>([]);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = {};
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const [cRes, aRes] = await Promise.all([
      fetch(`${API_BASE}/modules/academic/parent/children`, { headers: headers() }),
      fetch(`${API_BASE}/modules/academic/parent/attendance`, { headers: headers() }),
    ]);
    if (!cRes.ok) throw new Error(`Children failed (${cRes.status}) — sign in as parent`);
    if (!aRes.ok) throw new Error(`Attendance failed (${aRes.status})`);
    setChildren((await cRes.json()) as Child[]);
    setAttendance((await aRes.json()) as AttRow[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [page]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{page === "children" ? tx("My children", "أطفالي") : tx("Attendance", "الحضور")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {page === "children" ? tx("Children linked to your parent account.", "الأطفال المرتبطون بحساب ولي الأمر.") : tx("Attendance for your linked children.", "حضور أطفالك المرتبطين.")}
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
        </Button>
      </div>

      {page === "children" ? (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[720px] text-start text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start">{tx("Child", "الطفل")}</th>
                <th className="px-3 py-2 text-start">{tx("School", "المدرسة")}</th>
                <th className="px-3 py-2 text-start">{tx("Class", "الصف")}</th>
                <th className="px-3 py-2 text-start">{tx("Teacher", "المعلم")}</th>
                <th className="px-3 py-2 text-start">{tx("Attendance", "الحضور")}</th>
                <th className="px-3 py-2 text-start">{tx("Status", "الحالة")}</th>
              </tr>
            </thead>
            <tbody>
              {children.map((c) => (
                <tr key={c.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">
                    {c.full_name}
                    <div className="text-xs text-muted-foreground">{c.year_label || ""}</div>
                  </td>
                  <td className="px-3 py-2">{c.school_name}</td>
                  <td className="px-3 py-2">{c.class_name || "—"}</td>
                  <td className="px-3 py-2">{c.teacher_name || "—"}</td>
                  <td className="px-3 py-2">{c.attendance_rate || "—"}</td>
                  <td className="px-3 py-2">{c.status}</td>
                </tr>
              ))}
              {children.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                    {tx("No children linked yet — join a school with a QR/code, or ask the school to set your email as guardian.", "لا يوجد أطفال مرتبطون بعد — انضم إلى مدرسة برمز QR أو رمز الدعوة، أو اطلب من المدرسة إضافة بريدك كولي أمر.")}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[640px] text-start text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start">{tx("Date", "التاريخ")}</th>
                <th className="px-3 py-2 text-start">{tx("Child", "الطفل")}</th>
                <th className="px-3 py-2 text-start">{tx("Session", "الحصة")}</th>
                <th className="px-3 py-2 text-start">{tx("Status", "الحالة")}</th>
              </tr>
            </thead>
            <tbody>
              {attendance.map((r, i) => (
                <tr key={`${r.date}-${r.child}-${i}`} className="border-b last:border-0">
                  <td className="px-3 py-2">{r.date}</td>
                  <td className="px-3 py-2 font-medium">{r.child}</td>
                  <td className="px-3 py-2">{r.session}</td>
                  <td className="px-3 py-2">{r.status}</td>
                </tr>
              ))}
              {attendance.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">
                    {tx("No attendance records yet", "لا توجد سجلات حضور بعد")}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

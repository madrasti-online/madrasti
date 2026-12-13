import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, ClipboardList, RefreshCw, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { getDashboardUser } from "@/lib/dashboard-session";

type StaffRow = {
  user_id?: number | null;
  full_name?: string;
  role?: string;
  linked_teacher_name?: string | null;
  assistant_tasks?: string[];
};

const TASK_META: Record<string, { label: string; page: string; icon: typeof CheckCircle2 }> = {
  attendance: { label: "Take attendance", page: "attendance", icon: CheckCircle2 },
  homework_check: { label: "Check homework", page: "ilMonitor", icon: ClipboardList },
};

/** Honest assistant home: only delegated tasks, or a clear empty state. */
export function AssistantSchoolHome() {
  const [row, setRow] = useState<StaffRow | null>(null);
  const [busy, setBusy] = useState(true);

  const load = async () => {
    setBusy(true);
    try {
      const session = await getDashboardUser();
      const token = getAccessToken();
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/modules/ops/school/staff`, { headers });
      if (!res.ok) throw new Error(`Staff failed (${res.status})`);
      const list = (await res.json()) as StaffRow[];
      const meId = session?.id ? Number(session.id) : null;
      const mine = list.find((s) => s.user_id === meId) || null;
      setRow(mine);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load tasks");
      setRow(null);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const tasks = (row?.assistant_tasks || []).filter((t) => TASK_META[t]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Assistant home</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {row?.linked_teacher_name
              ? `Linked to ${row.linked_teacher_name}`
              : "Tasks your linked teacher has delegated to you."}
          </p>
        </div>
        <Button variant="outline" disabled={busy} onClick={() => void load()}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {busy && !row ? <p className="text-sm text-muted-foreground">Loading…</p> : null}

      {!busy && !tasks.length ? (
        <div className="rounded-2xl border bg-card p-8 text-center">
          <Users className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="font-semibold">No delegated tasks yet</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Ask your school admin to link you to a teacher and turn on attendance or homework check.
            Until then this home stays empty on purpose — it is not a parent account.
          </p>
        </div>
      ) : null}

      {tasks.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {tasks.map((code) => {
            const meta = TASK_META[code]!;
            const Icon = meta.icon;
            return (
              <Link
                key={code}
                to="/dashboard/$page"
                params={{ page: meta.page }}
                className="rounded-2xl border bg-card p-5 hover:bg-muted/40"
              >
                <Icon className="mb-2 h-5 w-5 text-primary" />
                <div className="font-semibold">{meta.label}</div>
                <p className="text-xs text-muted-foreground">Open the school tool for this task</p>
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, CheckCircle2, ClipboardList, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { studyApi } from "@/lib/study-api";

type ClassRow = {
  id: number;
  name: string;
  status?: string;
  teacher_name?: string | null;
};

type HwRow = {
  id: number;
  title?: string;
  status?: string;
  class_group_id?: number | null;
};

/** Teacher home: today’s classes, register, and homework waiting for review. */
export function TeacherSchoolHome() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [homework, setHomework] = useState<HwRow[]>([]);
  const [busy, setBusy] = useState(true);

  const load = async () => {
    setBusy(true);
    try {
      const token = getAccessToken();
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const [cRes, hw] = await Promise.all([
        fetch(`${API_BASE}/modules/academic/classes`, { headers }),
        studyApi.school.homeworkList().catch(() => [] as HwRow[]),
      ]);
      if (cRes.ok) {
        const rows = (await cRes.json()) as ClassRow[];
        setClasses(rows.filter((c) => (c.status || "Active") === "Active"));
      } else {
        setClasses([]);
      }
      setHomework((hw || []).filter((h) => String(h.status || "").toLowerCase() !== "draft").slice(0, 8));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load home");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Teacher home</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your classes, register, and homework to review.</p>
        </div>
        <Button variant="outline" disabled={busy} onClick={() => void load()}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Link
          to="/dashboard/$page"
          params={{ page: "attendance" }}
          className="rounded-2xl border bg-card p-4 hover:bg-muted/40"
        >
          <CheckCircle2 className="mb-2 h-5 w-5 text-primary" />
          <div className="font-semibold">Take register</div>
          <p className="text-xs text-muted-foreground">Mark attendance for today’s classes</p>
        </Link>
        <Link
          to="/dashboard/$page"
          params={{ page: "ilMonitor" }}
          className="rounded-2xl border bg-card p-4 hover:bg-muted/40"
        >
          <ClipboardList className="mb-2 h-5 w-5 text-primary" />
          <div className="font-semibold">Homework monitor</div>
          <p className="text-xs text-muted-foreground">Review interactive submissions</p>
        </Link>
        <Link
          to="/dashboard/$page"
          params={{ page: "classes" }}
          className="rounded-2xl border bg-card p-4 hover:bg-muted/40"
        >
          <BookOpen className="mb-2 h-5 w-5 text-primary" />
          <div className="font-semibold">My classes</div>
          <p className="text-xs text-muted-foreground">{classes.length} active class{classes.length === 1 ? "" : "es"}</p>
        </Link>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Your classes</h2>
        {busy && !classes.length ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
        {!busy && !classes.length ? (
          <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">
            No classes assigned yet. Ask your school admin to link you to a class.
          </p>
        ) : null}
        <div className="grid gap-2 md:grid-cols-2">
          {classes.map((c) => (
            <div key={c.id} className="rounded-2xl border bg-card px-4 py-3">
              <div className="font-medium">{c.name}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link to="/dashboard/$page" params={{ page: "attendance" }}>
                    Register
                  </Link>
                </Button>
                <Button asChild size="sm" variant="ghost">
                  <Link to="/dashboard/$page" params={{ page: "students" }}>
                    Students
                  </Link>
                </Button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Recent homework</h2>
        {!busy && !homework.length ? (
          <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">
            No published interactive homework yet. Use Homework builder when you are ready.
          </p>
        ) : null}
        <ul className="space-y-2">
          {homework.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card px-4 py-3">
              <div>
                <div className="font-medium">{String(h.title || `Homework #${h.id}`)}</div>
                <div className="text-xs text-muted-foreground">{String(h.status || "—")}</div>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link to="/dashboard/$page" params={{ page: "ilMonitor" }}>
                  Review
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

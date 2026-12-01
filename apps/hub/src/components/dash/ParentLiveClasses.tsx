import { useEffect, useState } from "react";
import { Radio, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type LiveSession = {
  id: number;
  title: string;
  room_name: string;
  school_name?: string | null;
  host_name?: string | null;
  status: string;
  scheduled_start?: string | null;
};

export function ParentLiveClasses() {
  const [rows, setRows] = useState<LiveSession[]>([]);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/classroom/sessions/live`, { headers: headers() });
    if (!res.ok) throw new Error(`Sessions failed (${res.status}) — sign in as parent`);
    setRows((await res.json()) as LiveSession[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const join = async (sessionId: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/classroom/sessions/${sessionId}/join`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ role: "student" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Join failed (${res.status})`);
      if (data.classroom_url) {
        window.open(data.classroom_url as string, "_blank", "noopener,noreferrer");
        toast.success("Opening classroom…");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Join failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Live classes</h1>
          <p className="mt-1 text-sm text-muted-foreground">Upcoming and live sessions from your school.</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Class</th>
              <th className="px-3 py-2">School</th>
              <th className="px-3 py-2">Host</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{r.title}</td>
                <td className="px-3 py-2">{r.school_name || "—"}</td>
                <td className="px-3 py-2">{r.host_name || "—"}</td>
                <td className="px-3 py-2">{r.status}</td>
                <td className="px-3 py-2 text-right">
                  <Button size="sm" onClick={() => void join(r.id)}>
                    <Radio className="h-4 w-4" /> Join
                  </Button>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                  No live or scheduled classes right now
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

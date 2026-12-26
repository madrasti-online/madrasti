import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Meeting = {
  id: number;
  child_name?: string | null;
  teacher_name?: string | null;
  starts_at?: string | null;
  timezone?: string | null;
  note?: string | null;
  status: string;
  can_join?: boolean;
};

function scheduledParts(iso?: string | null) {
  const match = (iso || "").match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  return { date: match?.[1] || "—", time: match?.[2] || "—" };
}

function whyText(note?: string | null) {
  const text = (note || "").trim();
  const rest = text.replace(/^assessment\b[:\s-]*/i, "").trim();
  return rest || text || tx("Assessment before the tutor approves the class", "تقييم قبل موافقة المعلم على الصف");
}

export function AssessmentMeetings() {
  useLang();
  const [rows, setRows] = useState<Meeting[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAccessToken();
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  useEffect(() => {
    void fetch(`${API_BASE}/modules/ops/parent/meetings`, { headers: headers() })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as Meeting[];
        setRows(
          (data || []).filter(
            (m) => (m.note || "").trim().toLowerCase().startsWith("assessment") && m.status !== "Declined" && m.status !== "Cancelled",
          ),
        );
      })
      .catch(() => undefined);
  }, []);

  const join = async (id: number) => {
    setBusyId(id);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/meetings/${id}/join`, { method: "POST", headers: headers() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : tx("Join failed", "تعذّر الانضمام"));
      if (data.classroom_url) window.open(data.classroom_url as string, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Join failed", "تعذّر الانضمام"));
    } finally {
      setBusyId(null);
    }
  };

  if (!rows.length) return null;

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{tx("Assessment", "التقييم")}</h2>
      <div className="space-y-2 rounded-2xl border bg-card p-3">
        {rows.map((m) => {
          const when = scheduledParts(m.starts_at);
          return (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
              <div className="min-w-0 space-y-0.5">
                <div className="font-medium">{tx("Assessment", "التقييم")}</div>
                <div>{tx("Student", "الطالب")}: {m.child_name || "—"}</div>
                <div>{tx("Tutor", "المعلم")}: {m.teacher_name || "—"}</div>
                <div>{tx("Date", "التاريخ")}: {when.date}</div>
                <div>{tx("Time", "الوقت")}: {when.time}{m.timezone ? ` · ${m.timezone}` : ""}</div>
                <div>{tx("Why", "السبب")}: {whyText(m.note)}</div>
              </div>
              {m.can_join ? (
                <Button size="sm" disabled={busyId === m.id} onClick={() => void join(m.id)}>
                  {tx("Join video call", "انضم لمكالمة الفيديو")}
                </Button>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

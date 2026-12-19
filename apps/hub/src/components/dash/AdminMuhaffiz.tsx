import { useEffect, useState } from "react";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

export function AdminMuhaffiz() {
  const [guide, setGuide] = useState(false);
  const [data, setData] = useState<{
    pending: number;
    approved: number;
    needs_redo: number;
    open_review_credits: number;
    open_live_hours: number;
    recitations: Array<{ id: number; surah: number; status: string; track: string }>;
  } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = getAccessToken();
    void fetch(`${API_BASE}/modules/quran/admin/recitations`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof body.detail === "string" ? body.detail : "Load failed");
        setData(body);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold">Muhaffiz recitation service</h1>
        <GuideButton onClick={() => setGuide(true)} />
      </div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="Muhaffiz recitation service">
        <p>Review packs grant recitation credits. A credit is spent only when an async Muhaffiz track is approved. Self-study recordings do not spend credits. Hour packs are used when a live booking is confirmed. Tutor cashouts include pack and review earnings after commission.</p>
      </GuideDrawer>
      {error ? <p className="text-sm font-semibold text-destructive">{error}</p> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-5">
            {[
              ["Pending", data.pending],
              ["Approved", data.approved],
              ["Needs redo", data.needs_redo],
              ["Open reviews", data.open_review_credits],
              ["Open hours", data.open_live_hours],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border bg-white p-3">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="text-lg font-bold">{value}</div>
              </div>
            ))}
          </div>
          <ul className="divide-y rounded-xl border bg-white">
            {data.recitations.map((r) => (
              <li key={r.id} className="flex justify-between px-4 py-2 text-sm">
                <span>
                  #{r.id} · Surah {r.surah} · {r.track}
                </span>
                <span>{r.status}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Row = {
  id: number;
  title: string;
  body: string;
  school_name?: string | null;
  author_name?: string | null;
  created_at?: string | null;
};

export function ParentUpdates() {
  useLang();
  const [rows, setRows] = useState<Row[]>([]);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = {};
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/announcements/mine`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status}) — sign in as parent`);
    setRows((await res.json()) as Row[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("School updates", "أخبار المدرسة")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{tx("Announcements from schools you’re linked to.", "إعلانات من المدارس المرتبطة بحسابك.")}</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
        </Button>
      </div>

      <div className="space-y-3">
        {rows.map((r) => (
          <article key={r.id} className="rounded-2xl border bg-card p-4">
            <h3 className="font-semibold">{r.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {r.school_name || tx("School", "المدرسة")}
              {r.author_name ? ` · ${r.author_name}` : ""}
              {r.created_at ? ` · ${new Date(r.created_at).toLocaleString()}` : ""}
            </p>
            <p className="mt-3 whitespace-pre-wrap text-sm">{r.body}</p>
          </article>
        ))}
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tx("No updates yet — join a school or wait for the office to post.", "لا توجد أخبار بعد — انضم إلى مدرسة أو انتظر نشر المكتب.")}</p>
        ) : null}
      </div>
    </div>
  );
}

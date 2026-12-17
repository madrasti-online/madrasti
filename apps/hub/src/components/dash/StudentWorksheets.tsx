import { useEffect, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Item = {
  id: number;
  title: string;
  title_en?: string | null;
  filename: string;
  published_at?: string | null;
};

export function StudentWorksheets() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<number | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const t = getAccessToken();
        const res = await fetch(`${API_BASE}/modules/worksheets/available?limit=200`, {
          headers: t ? { Authorization: `Bearer ${t}` } : {},
        });
        const data = (await res.json().catch(() => ({}))) as { items?: Item[]; detail?: string };
        if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not load worksheets");
        setItems(data.items || []);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not load worksheets");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const download = async (id: number, filename: string) => {
    setDownloading(id);
    try {
      const t = getAccessToken();
      const res = await fetch(`${API_BASE}/modules/worksheets/assets/${id}/download`, {
        headers: t ? { Authorization: `Bearer ${t}` } : {},
      });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename || `worksheet-${id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed");
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Worksheets</h1>
        <p className="text-sm text-muted-foreground">Download Madrasti-branded practice sheets.</p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : !items.length ? (
        <div className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          No worksheets published yet.
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
            >
              <div className="flex min-w-0 items-start gap-3">
                <FileText className="mt-0.5 h-5 w-5 shrink-0 text-[#157987]" />
                <div className="min-w-0">
                  <div className="truncate font-medium" dir="auto">
                    {item.title}
                  </div>
                  {item.title_en ? (
                    <div className="truncate text-xs text-muted-foreground">{item.title_en}</div>
                  ) : null}
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={downloading === item.id}
                onClick={() => void download(item.id, item.filename)}
              >
                {downloading === item.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Download
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

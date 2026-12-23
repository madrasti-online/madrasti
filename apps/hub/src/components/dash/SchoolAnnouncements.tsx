import { useEffect, useState } from "react";
import { Eye, EyeOff, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Row = {
  id: number;
  title: string;
  body: string;
  author_name?: string | null;
  status: string;
  created_at?: string | null;
};

export function SchoolAnnouncements() {
  useLang();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: "", body: "" });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({ title: "", body: "" });

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const detailMessage = (data: unknown, fallback: string) => {
    if (data && typeof data === "object" && "detail" in data) {
      const d = (data as { detail?: unknown }).detail;
      if (typeof d === "string") return d;
    }
    return fallback;
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/announcements`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status}) — sign in as school staff`);
    setRows((await res.json()) as Row[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const shownCount = rows.filter((r) => r.status === "Published").length;

  const create = async () => {
    if (!form.title.trim() || !form.body.trim()) {
      toast.error("Title and message required");
      return;
    }
    setBusy(true);
    try {
      const status = shownCount > 0 ? "Hidden" : "Published";
      const res = await fetch(`${API_BASE}/modules/announcements`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          title: form.title.trim(),
          body: form.body.trim(),
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(detailMessage(data, `Create failed (${res.status})`));
      toast.success(status === "Published" ? "Shown on school page" : "Saved as hidden — hide the current one first to show this");
      setForm({ title: "", body: "" });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (row: Row) => {
    setEditingId(row.id);
    setEditForm({ title: row.title, body: row.body });
  };

  const saveEdit = async (id: number) => {
    if (!editForm.title.trim() || !editForm.body.trim()) {
      toast.error("Title and message required");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/announcements/${id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({
          title: editForm.title.trim(),
          body: editForm.body.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(detailMessage(data, `Save failed (${res.status})`));
      toast.success("Updated");
      setEditingId(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const setVisibility = async (id: number, status: "Published" | "Hidden") => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/announcements/${id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(detailMessage(data, `Update failed (${res.status})`));
      toast.success(status === "Published" ? "Now shown on school page" : "Hidden from school page");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/announcements/${id}`, {
        method: "DELETE",
        headers: headers(),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(detailMessage(data, `Delete failed (${res.status})`));
      }
      toast.success("Deleted");
      if (editingId === id) setEditingId(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Announcements", "الإعلانات")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {tx("Only one announcement can be shown on the school page. Hide it before showing another.", "يمكن إظهار إعلان واحد فقط في صفحة المدرسة. أخفِه قبل إظهار إعلان آخر.")}
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
        </Button>
      </div>

      <div className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">{tx("New announcement", "إعلان جديد")}</h2>
        <div className="mt-3 space-y-2">
          <input
            className="w-full rounded-md border px-3 py-2 text-sm"
            placeholder={tx("Title", "العنوان")}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <textarea
            className="min-h-24 w-full rounded-md border px-3 py-2 text-sm"
            placeholder={tx("Message", "الرسالة")}
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
          />
        </div>
        <Button className="mt-3" disabled={busy} onClick={() => void create()}>
          <Plus className="h-4 w-4" /> {shownCount > 0 ? tx("Save (hidden)", "حفظ (مخفي)") : tx("Publish", "نشر")}
        </Button>
      </div>

      <div className="space-y-3">
        {rows.map((r) => {
          const shown = r.status === "Published";
          const editing = editingId === r.id;
          return (
            <article key={r.id} className="rounded-2xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {editing ? (
                    <div className="space-y-2">
                      <input
                        className="w-full rounded-md border px-3 py-2 text-sm"
                        value={editForm.title}
                        onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                      />
                      <textarea
                        className="min-h-24 w-full rounded-md border px-3 py-2 text-sm"
                        value={editForm.body}
                        onChange={(e) => setEditForm((f) => ({ ...f, body: e.target.value }))}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" disabled={busy} onClick={() => void saveEdit(r.id)}>
                          Save
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{r.title}</h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            shown ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {shown ? tx("Shown", "ظاهر") : tx("Hidden", "مخفي")}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {r.author_name || "School"} · {r.created_at ? new Date(r.created_at).toLocaleString() : ""}
                      </p>
                      <p className="mt-3 whitespace-pre-wrap text-sm">{r.body}</p>
                    </>
                  )}
                </div>
                {!editing ? (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => startEdit(r)}>
                      <Pencil className="h-3.5 w-3.5" /> {tx("Edit", "تعديل")}
                    </Button>
                    {shown ? (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void setVisibility(r.id, "Hidden")}>
                        <EyeOff className="h-3.5 w-3.5" /> {tx("Hide", "إخفاء")}
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void setVisibility(r.id, "Published")}>
                        <Eye className="h-3.5 w-3.5" /> {tx("Show", "إظهار")}
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => void remove(r.id)}>
                      <Trash2 className="h-3.5 w-3.5" /> {tx("Delete", "حذف")}
                    </Button>
                  </div>
                ) : null}
              </div>
            </article>
          );
        })}
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No announcements yet</p> : null}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Plus, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Product = {
  id: number;
  slug: string;
  name: string;
  vendor: string;
  category?: string | null;
  description?: string | null;
  price_gbp: number;
  stock: number;
  image_url?: string | null;
  status: string;
};

const emptyForm = {
  slug: "",
  name: "",
  vendor: "",
  category: "",
  description: "",
  price_gbp: "",
  stock: "0",
  image_url: "",
  status: "Active",
};

export function AdminProducts() {
  const [rows, setRows] = useState<Product[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/marketplace/admin/products`, { headers: headers() });
    if (!res.ok) throw new Error(`Products failed (${res.status}) — sign in as admin`);
    setRows((await res.json()) as Product[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const startEdit = (p: Product) => {
    setEditId(p.id);
    setForm({
      slug: p.slug,
      name: p.name,
      vendor: p.vendor,
      category: p.category || "",
      description: p.description || "",
      price_gbp: String(p.price_gbp),
      stock: String(p.stock),
      image_url: p.image_url || "",
      status: p.status === "Out of stock" ? "Active" : p.status,
    });
  };

  const save = async () => {
    if (!form.slug || !form.name || !form.vendor || !form.price_gbp) {
      toast.error("Slug, name, vendor and price are required");
      return;
    }
    setBusy(true);
    try {
      const body = {
        slug: form.slug,
        name: form.name,
        vendor: form.vendor,
        category: form.category || null,
        description: form.description || null,
        price_gbp: form.price_gbp,
        stock: Number(form.stock) || 0,
        image_url: form.image_url || null,
        status: form.status,
      };
      const url = editId
        ? `${API_BASE}/modules/marketplace/products/${editId}`
        : `${API_BASE}/modules/marketplace/products`;
      const res = await fetch(url, {
        method: editId ? "PATCH" : "POST",
        headers: headers(),
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Save failed (${res.status})`);
      toast.success(editId ? `Updated ${data.name}` : `Created ${data.name}`);
      setEditId(null);
      setForm(emptyForm);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Products</h1>
          <p className="mt-1 text-sm text-muted-foreground">Marketplace catalogue — create and update vendor products.</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <div className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">{editId ? `Edit product #${editId}` : "New product"}</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Vendor" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Price £" value={form.price_gbp} onChange={(e) => setForm({ ...form, price_gbp: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Stock" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm sm:col-span-2" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <select className="rounded-md border px-3 py-2 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            <option value="Active">Active</option>
            <option value="Draft">Draft</option>
            <option value="Archived">Archived</option>
          </select>
        </div>
        <div className="mt-3 flex gap-2">
          <Button disabled={busy} onClick={() => void save()}>
            {editId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {editId ? "Save changes" : "Create product"}
          </Button>
          {editId ? (
            <Button variant="outline" onClick={() => { setEditId(null); setForm(emptyForm); }}>
              Cancel
            </Button>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[800px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Product</th>
              <th className="px-3 py-2">Vendor</th>
              <th className="px-3 py-2">Price</th>
              <th className="px-3 py-2">Stock</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">
                  {p.name}
                  <div className="text-xs text-muted-foreground">{p.slug}</div>
                </td>
                <td className="px-3 py-2">{p.vendor}</td>
                <td className="px-3 py-2">£{p.price_gbp.toFixed(2)}</td>
                <td className="px-3 py-2">{p.stock}</td>
                <td className="px-3 py-2">{p.status}</td>
                <td className="px-3 py-2 text-right">
                  <Button size="sm" variant="outline" onClick={() => startEdit(p)}>
                    Edit
                  </Button>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  No products yet
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

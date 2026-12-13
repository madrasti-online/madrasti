import { useEffect, useState } from "react";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { toast } from "sonner";
import { ExternalLink, Eye, ImagePlus, Pencil, Plus, RefreshCw, Save, Trash2 } from "lucide-react";

function publicBlogUrl(locale: string, slug: string, preview = false) {
  const base =
    typeof window !== "undefined" ? `${window.location.origin}/${locale}/blog/${slug}` : `/${locale}/blog/${slug}`;
  return preview ? `${base}?preview=1` : base;
}

type BlogPost = {
  id: number;
  locale: string;
  slug: string;
  title: string;
  excerpt?: string | null;
  body_html: string;
  cover_image_url?: string | null;
  cover_image_alt?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  author_name?: string | null;
  is_published: boolean;
  published_at?: string | null;
  seo_indexing?: { ok?: boolean; url_count?: number; detail?: string } | null;
};

const emptyForm = {
  locale: "en",
  slug: "",
  title: "",
  excerpt: "",
  body_html: "",
  cover_image_url: "",
  cover_image_alt: "",
  seo_title: "",
  seo_description: "",
  author_name: "Madrasti",
  is_published: false,
};

function headers(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function AdminBlog() {
  const [items, setItems] = useState<BlogPost[]>([]);
  const [form, setForm] = useState({ ...emptyForm });
  const [editId, setEditId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/blog/admin/posts`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    const data = (await res.json()) as { items: BlogPost[] };
    setItems(data.items || []);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const reset = () => {
    setEditId(null);
    setForm({ ...emptyForm });
  };

  const startEdit = (p: BlogPost) => {
    setEditId(p.id);
    setForm({
      locale: p.locale || "en",
      slug: p.slug || "",
      title: p.title || "",
      excerpt: p.excerpt || "",
      body_html: p.body_html || "",
      cover_image_url: p.cover_image_url || "",
      cover_image_alt: p.cover_image_alt || "",
      seo_title: p.seo_title || "",
      seo_description: p.seo_description || "",
      author_name: p.author_name || "",
      is_published: !!p.is_published,
    });
  };

  const save = async () => {
    if (!form.title.trim()) {
      toast.error("Title is required");
      return;
    }
    setBusy(true);
    try {
      const url =
        editId == null
          ? `${API_BASE}/modules/blog/admin/posts`
          : `${API_BASE}/modules/blog/admin/posts/${editId}`;
      const res = await fetch(url, {
        method: editId == null ? "POST" : "PUT",
        headers: headers(),
        body: JSON.stringify({
          ...form,
          slug: form.slug || undefined,
          cover_image_url: form.cover_image_url || null,
          cover_image_alt: form.cover_image_alt.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Save failed (${res.status})`);
      const saved = data as BlogPost;
      if (saved.is_published) {
        const seo = saved.seo_indexing;
        toast.success(
          seo?.ok
            ? `Published live · sitemap + IndexNow (${seo.url_count ?? 0} URLs)`
            : "Published live · added to sitemap (IndexNow not configured or failed)",
        );
      } else {
        toast.success(
          editId == null
            ? "Draft saved — use Preview, or turn on Published to go live"
            : "Draft updated — not on the public blog yet",
        );
      }
      if (saved.slug) {
        setEditId(saved.id);
        setForm({
          locale: saved.locale || form.locale,
          slug: saved.slug || "",
          title: saved.title || "",
          excerpt: saved.excerpt || "",
          body_html: saved.body_html || "",
          cover_image_url: saved.cover_image_url || "",
          cover_image_alt: saved.cover_image_alt || "",
          seo_title: saved.seo_title || "",
          seo_description: saved.seo_description || "",
          author_name: saved.author_name || "",
          is_published: !!saved.is_published,
        });
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    if (!confirm("Delete this blog post?")) return;
    const res = await fetch(`${API_BASE}/modules/blog/admin/posts/${id}`, {
      method: "DELETE",
      headers: headers(),
    });
    if (!res.ok) {
      toast.error("Delete failed");
      return;
    }
    toast.success("Deleted");
    if (editId === id) reset();
    await load();
  };

  const upload = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/modules/blog/admin/upload`, {
      method: "POST",
      headers: headers(false),
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Upload failed");
    setForm((f) => ({ ...f, cover_image_url: data.url }));
    toast.success("Image uploaded");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Blog</h1>
          <p className="mt-1 text-sm text-muted-foreground">Publish English and Arabic articles with HTML and a cover image.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button variant="outline" onClick={reset}>
            <Plus className="h-4 w-4" /> New
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4 rounded-2xl border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-muted-foreground">Language</span>
              <select
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={form.locale}
                onChange={(e) => setForm({ ...form, locale: e.target.value })}
              >
                <option value="en">English</option>
                <option value="ar">Arabic</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-muted-foreground">Slug (optional)</span>
              <input
                className="mt-1 w-full rounded-md border px-3 py-2 font-mono text-sm"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="auto-from-title"
              />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="text-muted-foreground">Title</span>
              <input
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="text-muted-foreground">Excerpt</span>
              <textarea
                className="mt-1 min-h-20 w-full rounded-md border px-3 py-2"
                value={form.excerpt}
                onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
              />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="text-muted-foreground">Body (HTML)</span>
              <textarea
                className="mt-1 min-h-56 w-full rounded-md border px-3 py-2 font-mono text-xs"
                value={form.body_html}
                onChange={(e) => setForm({ ...form, body_html: e.target.value })}
                placeholder="<p>Write your article…</p>"
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted-foreground">SEO title</span>
              <input
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={form.seo_title}
                onChange={(e) => setForm({ ...form, seo_title: e.target.value })}
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted-foreground">Author</span>
              <input
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={form.author_name}
                onChange={(e) => setForm({ ...form, author_name: e.target.value })}
              />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="text-muted-foreground">SEO description</span>
              <input
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={form.seo_description}
                onChange={(e) => setForm({ ...form, seo_description: e.target.value })}
              />
            </label>
            <div className="sm:col-span-2 space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
                  <ImagePlus className="h-4 w-4" />
                  Upload cover
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void upload(f).catch((err) => toast.error(String(err)));
                    }}
                  />
                </label>
                <div className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={form.is_published}
                    onCheckedChange={(v) => setForm({ ...form, is_published: v })}
                  />
                  {form.is_published ? "Published (live)" : "Draft (not live)"}
                </div>
              </div>
              {form.cover_image_url ? (
                <img
                  src={form.cover_image_url}
                  alt={form.cover_image_alt || ""}
                  className="h-32 rounded-lg object-cover"
                />
              ) : null}
              <input
                className="w-full rounded-md border px-3 py-2 font-mono text-xs"
                value={form.cover_image_url}
                onChange={(e) => setForm({ ...form, cover_image_url: e.target.value })}
                placeholder="Cover image URL"
              />
              <label className="block text-sm">
                <span className="text-muted-foreground">Cover image ALT text</span>
                <input
                  className="mt-1 w-full rounded-md border px-3 py-2"
                  value={form.cover_image_alt}
                  onChange={(e) => setForm({ ...form, cover_image_alt: e.target.value })}
                  placeholder="Describe the cover image for accessibility and SEO"
                />
              </label>
              <p className="text-xs text-muted-foreground">
                Best cover size: <span className="font-medium text-foreground">1200 × 600 px</span> (2:1).
                Upload JPEG/PNG/WebP — the server converts to WebP. Avoid huge originals above ~2 MB.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void save()}>
              <Save className="h-4 w-4" /> {editId == null ? "Create post" : "Save changes"}
            </Button>
            {form.slug ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => window.open(publicBlogUrl(form.locale, form.slug, true), "_blank", "noopener,noreferrer")}
              >
                <Eye className="h-4 w-4" /> Preview
              </Button>
            ) : null}
            {form.slug && form.is_published ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => window.open(publicBlogUrl(form.locale, form.slug, false), "_blank", "noopener,noreferrer")}
              >
                <ExternalLink className="h-4 w-4" /> Open live
              </Button>
            ) : null}
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-4">
          <div className="text-sm font-medium">Posts</div>
          <ul className="mt-3 max-h-[70vh] space-y-2 overflow-auto">
            {items.length === 0 ? (
              <li className="text-sm text-muted-foreground">No posts yet.</li>
            ) : (
              items.map((p) => (
                <li key={p.id} className="rounded-lg border p-3 text-sm">
                  <div className="font-medium">{p.title}</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {p.locale.toUpperCase()} · {p.is_published ? "Published" : "Draft"} · /{p.locale}/blog/{p.slug}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => startEdit(p)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(publicBlogUrl(p.locale, p.slug, true), "_blank", "noopener,noreferrer")}
                    >
                      <Eye className="h-3.5 w-3.5" /> Preview
                    </Button>
                    {p.is_published ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          window.open(publicBlogUrl(p.locale, p.slug, false), "_blank", "noopener,noreferrer")
                        }
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Live
                      </Button>
                    ) : null}
                    <Button size="sm" variant="outline" onClick={() => void remove(p.id)}>
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>

      <GuideDrawer open={guideOpen} onOpenChange={setGuideOpen} title="Blog guide">
        <p>Create a separate post for English and for Arabic if you want both languages.</p>
        <p>Drafts stay private. Use Preview to review them. Turn on Published and Save to make them live on /{"{locale}"}/blog.</p>
        <p>Published posts enter the language sitemap, get Article/Open Graph meta + JSON-LD, and are submitted to IndexNow when a key is configured.</p>
        <p>Body accepts HTML: use p, h2, h3, ul, ol, a, and img tags.</p>
        <p>Set Cover image ALT text for accessibility and SEO; it appears on the public cover image.</p>
        <p>Best cover size is 1200×600 px (2:1). The server converts uploads to WebP for smaller files.</p>
      </GuideDrawer>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { BadgeCheck, ExternalLink, Eye, EyeOff, FileUp, Save, Upload, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type CertDoc = { url: string; name: string; kind: string; description?: string };
type SchoolLink = { organisation_id: number; school_name: string; role: string };

const DOC_KIND_LABEL: Record<string, string> = {
  id: "ID document",
  dbs: "DBS / background check",
  cert: "Teaching certificate",
  security: "Security / clearance",
  other: "Other document",
};

export type TutorDetail = {
  id: number;
  email?: string | null;
  full_name?: string | null;
  display_name: string;
  display_name_ar?: string | null;
  slug: string;
  bio?: string | null;
  subjects?: string | null;
  city?: string | null;
  country_code?: string | null;
  currency?: string | null;
  rate_from_gbp?: number | null;
  photo_url?: string | null;
  cert_docs: CertDoc[];
  is_listed: boolean;
  is_verified: boolean;
  is_featured: boolean;
  can_publish_paid: boolean;
  is_active: boolean;
  connection: "private" | "school" | string;
  schools: SchoolLink[];
};

function headers(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function AdminTutorDrawer({
  tutorId,
  open,
  onOpenChange,
  onChanged,
}: {
  tutorId: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
}) {
  const [tutor, setTutor] = useState<TutorDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    display_name: "",
    display_name_ar: "",
    subjects: "",
    city: "",
    country_code: "GB",
    currency: "gbp",
    rate_from_gbp: "",
    bio: "",
  });
  const photoRef = useRef<HTMLInputElement>(null);
  const certRef = useRef<HTMLInputElement>(null);
  const [docMeta, setDocMeta] = useState({
    kind: "dbs",
    name: "",
    description: "",
  });

  const load = async (id: number) => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/tutors/${id}`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    const data = (await res.json()) as TutorDetail;
    setTutor(data);
    setForm({
      display_name: data.display_name || "",
      display_name_ar: data.display_name_ar || "",
      subjects: data.subjects || "",
      city: data.city || "",
      country_code: data.country_code || "GB",
      currency: (data.currency || "gbp").toLowerCase(),
      rate_from_gbp: data.rate_from_gbp != null ? String(data.rate_from_gbp) : "",
      bio: data.bio || "",
    });
  };

  useEffect(() => {
    if (!open || tutorId == null) {
      setTutor(null);
      return;
    }
    void load(tutorId).catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [open, tutorId]);

  const patch = async (body: Record<string, unknown>, okMsg: string) => {
    if (tutorId == null) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/tutors/${tutorId}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).detail || `Update failed (${res.status})`);
      const data = (await res.json()) as TutorDetail;
      setTutor(data);
      toast.success(okMsg);
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async () => {
    await patch(
      {
        display_name: form.display_name,
        display_name_ar: form.display_name_ar || null,
        subjects: form.subjects || null,
        city: form.city || null,
        country_code: form.country_code || null,
        currency: form.currency || "gbp",
        rate_from_gbp: form.rate_from_gbp ? Number(form.rate_from_gbp) : null,
        bio: form.bio || null,
      },
      "Tutor saved",
    );
  };

  const upload = async (kind: "photo" | "doc", file: File) => {
    if (tutorId == null) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const qs =
        kind === "photo"
          ? "kind=photo"
          : `kind=doc&doc_kind=${encodeURIComponent(docMeta.kind)}&doc_name=${encodeURIComponent(docMeta.name || file.name)}&description=${encodeURIComponent(docMeta.description)}`;
      const res = await fetch(`${API_BASE}/modules/ops/admin/tutors/${tutorId}/media?${qs}`, {
        method: "POST",
        headers: headers(false),
        body: fd,
      });
      if (!res.ok) throw new Error((await res.json()).detail || `Upload failed (${res.status})`);
      setTutor((await res.json()) as TutorDetail);
      toast.success(kind === "photo" ? "Photo updated" : "Document uploaded");
      if (kind === "doc") setDocMeta({ kind: "dbs", name: "", description: "" });
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const removeCert = async (url: string) => {
    if (!tutor) return;
    await patch(
      { cert_docs: tutor.cert_docs.filter((d) => d.url !== url) },
      "Document removed",
    );
  };

  // Mobile/private uploads require a bearer even for the reviewing administrator.
  // Never send that token to a legacy/external document URL.
  const downloadPrivate = async (doc: CertDoc) => {
    if (!/^\/api\/v1\/modules\/ops\/tutor\/documents\/\d+\/[a-f0-9]{32}$/.test(doc.url)) return;
    try {
      const res = await fetch(`${API_BASE}${doc.url.slice("/api/v1".length)}`, { headers: headers(false) });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = doc.name || "Document";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="pb-4 text-start">
          <SheetTitle>{tutor?.display_name || "Tutor"}</SheetTitle>
          <SheetDescription>
            {tutor?.connection === "school" ? "School-connected" : "Private"} tutor · full profile, docs, verify & block
          </SheetDescription>
        </SheetHeader>

        {!tutor ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="flex flex-1 flex-col gap-4 pb-6">
            <div className="flex items-start gap-3">
              {tutor.photo_url ? (
                <img src={tutor.photo_url} alt="" className="h-20 w-20 rounded-2xl object-cover" />
              ) : (
                <div className="grid h-20 w-20 place-items-center rounded-2xl bg-muted text-lg font-bold">
                  {(tutor.display_name || "?").slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <BadgeCheck className={`h-5 w-5 ${tutor.is_verified ? "text-emerald-500" : "text-muted-foreground/30"}`} />
                  <span className="rounded-full border px-2 py-0.5 text-xs font-semibold">
                    {tutor.connection === "school" ? "School" : "Private"}
                  </span>
                  {!tutor.is_active && <span className="text-xs text-destructive">Disabled</span>}
                  {!tutor.is_listed && <span className="text-xs text-amber-600">Blocked / hidden</span>}
                </div>
                <div className="truncate text-sm text-muted-foreground">{tutor.email || "—"}</div>
                <div className="text-xs text-muted-foreground">/{tutor.slug}</div>
              </div>
            </div>

            <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload("photo", f); e.target.value = ""; }} />
            <input ref={certRef} type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload("doc", f); e.target.value = ""; }} />

            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => photoRef.current?.click()}>
                <Upload className="h-4 w-4" /> Photo
              </Button>
            </div>

            <div className="space-y-2 rounded-2xl border p-3">
              <div className="text-sm font-semibold">Controls</div>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>Verified</span>
                <Switch
                  checked={tutor.is_verified}
                  disabled={busy}
                  onCheckedChange={(v) => void patch({ is_verified: v }, v ? "Verified" : "Verification removed")}
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>Listed (public)</span>
                <Switch
                  checked={tutor.is_listed}
                  disabled={busy}
                  onCheckedChange={(v) => void patch({ is_listed: v }, v ? "Unblocked (listed)" : "Blocked (hidden)")}
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>Featured</span>
                <Switch
                  checked={tutor.is_featured}
                  disabled={busy}
                  onCheckedChange={(v) => void patch({ is_featured: v }, v ? "Featured" : "Unfeatured")}
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>Account enabled</span>
                <Switch
                  checked={tutor.is_active}
                  disabled={busy}
                  onCheckedChange={(v) => void patch({ is_active: v }, v ? "Enabled" : "Disabled")}
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>Can publish paid</span>
                <Switch
                  checked={tutor.can_publish_paid}
                  disabled={busy}
                  onCheckedChange={(v) => void patch({ can_publish_paid: v }, "Updated")}
                />
              </label>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void patch({ is_listed: !tutor.is_listed }, tutor.is_listed ? "Blocked" : "Unblocked")}
                >
                  {tutor.is_listed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {tutor.is_listed ? "Block" : "Unblock"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void patch({ is_active: !tutor.is_active }, tutor.is_active ? "Disabled" : "Enabled")}
                >
                  {tutor.is_active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                  {tutor.is_active ? "Disable" : "Enable"}
                </Button>
              </div>
            </div>

            {tutor.schools.length > 0 && (
              <div className="rounded-2xl border p-3">
                <div className="mb-2 text-sm font-semibold">Connected schools</div>
                <ul className="space-y-1 text-sm">
                  {tutor.schools.map((s) => (
                    <li key={s.organisation_id}>
                      {s.school_name} <span className="text-xs text-muted-foreground">· {s.role.replace(/_/g, " ")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-3">
              <div className="text-sm font-semibold">ID, DBS & certificates</div>
              <p className="text-xs text-muted-foreground">
                View what the tutor sent: ID, DBS/security checks, and teaching certificates. Open opens the file in a new tab.
              </p>

              {tutor.cert_docs.length ? (
                <div className="space-y-2">
                  {tutor.cert_docs.map((d) => {
                    const kindLabel = DOC_KIND_LABEL[d.kind] || DOC_KIND_LABEL.other;
                    const isImage = /\.(png|jpe?g|gif|webp)(\?|$)/i.test(d.url);
                    return (
                      <div key={d.url} className="rounded-2xl border p-3">
                        <div className="flex items-start gap-3">
                          {isImage ? (
                            <a href={d.url} target="_blank" rel="noreferrer" className="shrink-0">
                              <img src={d.url} alt={d.name} className="h-14 w-14 rounded-lg object-cover" />
                            </a>
                          ) : (
                            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-muted text-[10px] font-bold uppercase">
                              PDF
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{kindLabel}</div>
                            <div className="font-medium">{d.name}</div>
                            <p className="mt-0.5 text-sm text-muted-foreground">
                              {d.description || "No description provided."}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {d.url.startsWith("/api/v1/modules/ops/tutor/documents/") ? (
                                <Button size="sm" variant="outline" onClick={() => void downloadPrivate(d)}>
                                  <ExternalLink className="h-3.5 w-3.5" /> Download
                                </Button>
                              ) : <Button size="sm" variant="outline" asChild>
                                <a href={d.url} target="_blank" rel="noreferrer">
                                  <ExternalLink className="h-3.5 w-3.5" /> Open / show
                                </a>
                              </Button>}
                              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void removeCert(d.url)}>
                                Remove
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No ID, DBS or certificates uploaded yet.</p>
              )}

              <div className="space-y-2 rounded-2xl border bg-muted/20 p-3">
                <div className="text-sm font-semibold">Upload document</div>
                <select
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  value={docMeta.kind}
                  onChange={(e) => setDocMeta({ ...docMeta, kind: e.target.value })}
                >
                  <option value="id">ID document</option>
                  <option value="dbs">DBS / background check</option>
                  <option value="cert">Teaching certificate</option>
                  <option value="security">Security / clearance</option>
                  <option value="other">Other</option>
                </select>
                <input
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  placeholder="Document name"
                  value={docMeta.name}
                  onChange={(e) => setDocMeta({ ...docMeta, name: e.target.value })}
                />
                <textarea
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  rows={2}
                  placeholder="Explain what this document is (e.g. UK passport, enhanced DBS dated 2025)"
                  value={docMeta.description}
                  onChange={(e) => setDocMeta({ ...docMeta, description: e.target.value })}
                />
                <Button type="button" variant="outline" disabled={busy} onClick={() => certRef.current?.click()}>
                  <FileUp className="h-4 w-4" /> Choose file & upload
                </Button>
              </div>
            </div>

            <div className="grid gap-2">
              <label className="text-sm">Display name<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} /></label>
              <label className="text-sm">Arabic name<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.display_name_ar} onChange={(e) => setForm({ ...form, display_name_ar: e.target.value })} /></label>
              <label className="text-sm">Subjects<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.subjects} onChange={(e) => setForm({ ...form, subjects: e.target.value })} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm">City<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
                <label className="text-sm">Country<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.country_code} onChange={(e) => setForm({ ...form, country_code: e.target.value })} /></label>
              </div>
              <label className="text-sm">
                Currency
                <select className="mt-1 w-full rounded-md border px-3 py-2" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  {["usd", "cad", "eur", "gbp", "sek", "nok"].map((c) => (
                    <option key={c} value={c}>{c.toUpperCase()}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">Rate from<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.rate_from_gbp} onChange={(e) => setForm({ ...form, rate_from_gbp: e.target.value })} /></label>
              <label className="text-sm">Bio<textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={4} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></label>
            </div>

            <Button disabled={busy} onClick={() => void saveProfile()}>
              <Save className="h-4 w-4" /> Save profile
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

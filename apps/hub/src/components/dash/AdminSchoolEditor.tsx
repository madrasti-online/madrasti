import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  BadgeCheck,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Gem,
  ImagePlus,
  MapPin,
  QrCode,
  Save,
  Star,
  Upload,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { AdminSchoolAccess } from "@/components/dash/AdminSchoolAccess";

export type SchoolDetail = {
  id: number;
  name: string;
  name_ar?: string | null;
  slug: string;
  city?: string | null;
  address?: string | null;
  description?: string | null;
  description_ar?: string | null;
  country_code?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  logo_url?: string | null;
  cover_image_url?: string | null;
  gallery?: string[];
  latitude?: number | null;
  longitude?: number | null;
  place_id?: string | null;
  company_registered_name?: string | null;
  company_number?: string | null;
  ico_number?: string | null;
  is_trusted?: boolean;
  join_code?: string | null;
  join_url?: string | null;
  students?: number;
  classes?: number;
  staff?: number;
  is_listed: boolean;
  is_verified: boolean;
  is_featured: boolean;
  is_claimed: boolean;
  management_demo?: boolean;
  management_open?: boolean;
  staff_list?: PersonRow[];
  students_list?: StudentRow[];
  parents_list?: PersonRow[];
  classes_list?: ClassRow[];
  subscription?: SubRow | null;
  payments?: PaymentRow[];
};

type PersonRow = {
  membership_id?: number | null;
  user_id?: number | null;
  full_name: string;
  email: string;
  role: string;
  is_active?: boolean;
  linked_students?: string[];
  via?: string;
};

type StudentRow = {
  id: number;
  full_name: string;
  year_label?: string | null;
  guardian_name?: string | null;
  guardian_email?: string | null;
  guardian_phone?: string | null;
  status: string;
};

type ClassRow = {
  id: number;
  name: string;
  year_label?: string | null;
  teacher_name?: string | null;
  room?: string | null;
  capacity?: number | null;
  status: string;
};

type SubRow = {
  id: number;
  package_id?: number | null;
  plan: string;
  amount_gbp: number;
  renews_on?: string | null;
  status: string;
  package?: {
    id: number;
    name: string;
    max_students?: number | null;
    option_labels?: string[];
  } | null;
};

type PaymentRow = {
  id: number;
  invoice_no: string;
  family_name: string;
  payer_email: string;
  student_name?: string | null;
  description: string;
  amount_gbp: number;
  due_on?: string | null;
  status: string;
  payment_provider?: string | null;
  paid_at?: string | null;
};

type PkgRow = {
  id: number;
  name: string;
  price_gbp: number;
  billing_period: string;
  max_students?: number | null;
  option_labels?: string[];
  is_active: boolean;
};

type Tab = "profile" | "staff" | "students" | "parents" | "classes" | "qr" | "subscription" | "payments" | "access";

function headers(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

type FormState = {
  name: string;
  name_ar: string;
  city: string;
  address: string;
  country_code: string;
  description: string;
  description_ar: string;
  phone: string;
  email: string;
  website: string;
  logo_url: string;
  cover_image_url: string;
  gallery: string[];
  latitude: string;
  longitude: string;
  place_id: string;
  company_registered_name: string;
  company_number: string;
  ico_number: string;
  is_listed: boolean;
  is_featured: boolean;
};

function toForm(s: SchoolDetail): FormState {
  return {
    name: s.name || "",
    name_ar: s.name_ar || "",
    city: s.city || "",
    address: s.address || "",
    country_code: s.country_code || "GB",
    description: s.description || "",
    description_ar: s.description_ar || "",
    phone: s.phone || "",
    email: s.email || "",
    website: s.website || "",
    logo_url: s.logo_url || "",
    cover_image_url: s.cover_image_url || "",
    gallery: [...(s.gallery || [])],
    latitude: s.latitude != null ? String(s.latitude) : "",
    longitude: s.longitude != null ? String(s.longitude) : "",
    place_id: s.place_id || "",
    company_registered_name: s.company_registered_name || "",
    company_number: s.company_number || "",
    ico_number: s.ico_number || "",
    is_listed: Boolean(s.is_listed),
    is_featured: Boolean(s.is_featured),
  };
}

function ToggleRow({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm">
      <span>{label}</span>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </label>
  );
}

const TABS: { id: Tab; label: string }[] = [
  { id: "profile", label: "Profile" },
  { id: "staff", label: "Staff" },
  { id: "students", label: "Students" },
  { id: "parents", label: "Parents" },
  { id: "classes", label: "Classes" },
  { id: "qr", label: "QR / Join" },
  { id: "subscription", label: "Subscription" },
  { id: "payments", label: "Payments" },
  { id: "access", label: "Access & modules" },
];

export function AdminSchoolEditor({
  schoolId,
  onBack,
  onChanged,
}: {
  schoolId: number;
  onBack: () => void;
  onChanged?: () => void;
}) {
  const [school, setSchool] = useState<SchoolDetail | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("profile");
  const [confirmVerify, setConfirmVerify] = useState(false);
  const [subForm, setSubForm] = useState({ package_id: "", renews_on: "", status: "Active", management_demo: false });
  const [packages, setPackages] = useState<PkgRow[]>([]);
  const logoRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const applyDetail = (data: SchoolDetail) => {
    setSchool(data);
    setForm(toForm(data));
    if (data.subscription) {
      setSubForm({
        package_id: data.subscription.package_id != null ? String(data.subscription.package_id) : "",
        renews_on: data.subscription.renews_on || "",
        status: data.subscription.status,
        management_demo: Boolean(data.management_demo),
      });
    } else {
      setSubForm((prev) => ({ ...prev, management_demo: Boolean(data.management_demo) }));
    }
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/schools/${schoolId}`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    applyDetail((await res.json()) as SchoolDetail);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
    void fetch(`${API_BASE}/modules/ops/admin/packages`, { headers: headers() })
      .then(async (res) => {
        if (!res.ok) return;
        setPackages(((await res.json()) as PkgRow[]).filter((p) => p.is_active));
      })
      .catch(() => undefined);
  }, [schoolId]);

  const patch = async (body: Record<string, unknown>, okMsg: string) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/schools/${schoolId}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).detail || `Update failed (${res.status})`);
      applyDetail((await res.json()) as SchoolDetail);
      toast.success(okMsg);
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const saveAll = async () => {
    if (!form) return;
    await patch(
      {
        name: form.name,
        name_ar: form.name_ar || null,
        city: form.city || null,
        address: form.address || null,
        country_code: form.country_code || null,
        description: form.description || null,
        description_ar: form.description_ar || null,
        phone: form.phone || null,
        email: form.email || null,
        website: form.website || null,
        logo_url: form.logo_url || null,
        cover_image_url: form.cover_image_url || null,
        gallery: form.gallery,
        latitude: form.latitude ? Number(form.latitude) : null,
        longitude: form.longitude ? Number(form.longitude) : null,
        place_id: form.place_id || null,
        company_registered_name: form.company_registered_name || null,
        company_number: form.company_number || null,
        ico_number: form.ico_number || null,
        is_listed: form.is_listed,
        is_featured: form.is_featured,
      },
      "School saved",
    );
  };

  const uploadMedia = async (kind: "logo" | "cover" | "gallery", files: File | File[]) => {
    const list = Array.isArray(files) ? files : [files];
    if (!list.length) return;
    setBusy(true);
    try {
      let added = 0;
      for (const file of list) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`${API_BASE}/modules/ops/admin/schools/${schoolId}/media?kind=${kind}`, {
          method: "POST",
          headers: headers(false),
          body: fd,
        });
        if (!res.ok) throw new Error((await res.json()).detail || `Upload failed (${res.status})`);
        applyDetail((await res.json()) as SchoolDetail);
        added += 1;
      }
      toast.success(
        kind === "logo" ? "Logo uploaded" : kind === "cover" ? "Banner uploaded" : added === 1 ? "Gallery image uploaded" : `${added} gallery images uploaded`,
      );
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const saveSubscription = async () => {
    if (!subForm.package_id) {
      toast.error("Pick a package");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/schools/${schoolId}/subscription`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({
          package_id: Number(subForm.package_id),
          renews_on: subForm.renews_on || null,
          status: subForm.status,
          management_demo: subForm.management_demo,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).detail || `Save failed (${res.status})`);
      applyDetail((await res.json()) as SchoolDetail);
      toast.success("Subscription updated");
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const rotateJoin = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/schools/${schoolId}/join-code/rotate`, {
        method: "POST",
        headers: headers(),
      });
      if (!res.ok) throw new Error((await res.json()).detail || `Rotate failed (${res.status})`);
      await load();
      toast.success("Join code rotated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  if (!school || !form) {
    return <p className="text-sm text-muted-foreground">Loading school…</p>;
  }

  const joinUrl = school.join_url || (school.join_code ? `${window.location.origin}/join/${school.join_code}` : "");
  const qrSrc = joinUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(joinUrl)}`
    : "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Button variant="outline" size="icon" onClick={onBack} aria-label="Back to schools">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold">{school.name}</h1>
              <BadgeCheck
                className={`h-8 w-8 ${school.is_verified ? "text-emerald-500" : "text-muted-foreground/30"}`}
                aria-label={school.is_verified ? "Verified" : "Not verified"}
              />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              /schools/{school.slug}
              {school.join_code ? ` · join ${school.join_code}` : ""}
              {school.subscription ? ` · ${school.subscription.plan}` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant={school.is_verified ? "outline" : "default"} disabled={busy} onClick={() => setConfirmVerify(true)}>
            <BadgeCheck className={`h-4 w-4 ${school.is_verified ? "text-emerald-500" : ""}`} />
            {school.is_verified ? "Remove verification" : "Verify school"}
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void patch({ is_featured: !school.is_featured }, school.is_featured ? "Unfeatured" : "Featured")}
          >
            <Star className="h-4 w-4" /> {school.is_featured ? "Unfeature" : "Feature"}
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void patch({ is_listed: !school.is_listed }, school.is_listed ? "Blocked (hidden)" : "Unblocked (listed)")
            }
          >
            {school.is_listed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {school.is_listed ? "Block" : "Unblock"}
          </Button>
          {tab === "profile" && (
            <Button disabled={busy} onClick={() => void saveAll()}>
              <Save className="h-4 w-4" /> Save all
            </Button>
          )}
        </div>
      </div>

      <nav className="flex flex-wrap gap-1 rounded-2xl border bg-card p-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3 py-2 text-sm font-medium transition ${
              tab === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
            }`}
          >
            {t.label}
            {t.id === "staff" ? ` (${school.staff_list?.length ?? 0})` : ""}
            {t.id === "students" ? ` (${school.students_list?.length ?? 0})` : ""}
            {t.id === "parents" ? ` (${school.parents_list?.length ?? 0})` : ""}
            {t.id === "payments" ? ` (${school.payments?.length ?? 0})` : ""}
          </button>
        ))}
      </nav>

      {tab === "profile" && (
        <div className="overflow-hidden rounded-3xl border bg-card">
          <div className="relative h-48 bg-gradient-to-br from-teal-800 to-slate-900 md:h-64">
            {form.cover_image_url && (
              <img src={form.cover_image_url} alt="" className="h-full w-full object-cover opacity-80" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
            <div className="absolute end-4 top-4 flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => coverRef.current?.click()}>
                <ImagePlus className="h-4 w-4" /> Change cover
              </Button>
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => logoRef.current?.click()}>
                <Upload className="h-4 w-4" /> Change logo
              </Button>
            </div>
            <div className="absolute bottom-4 start-4 flex items-end gap-3 text-white">
              <button type="button" className="relative" disabled={busy} onClick={() => logoRef.current?.click()} title="Change logo">
                {form.logo_url ? (
                  <img src={form.logo_url} alt="" className="h-16 w-16 rounded-2xl border-2 border-white/40 object-cover" />
                ) : (
                  <div className="grid h-16 w-16 place-items-center rounded-2xl bg-white/20 text-xl font-bold">
                    {(school.name || "?").slice(0, 2).toUpperCase()}
                  </div>
                )}
              </button>
              <div>
                <div className="text-2xl font-bold">{form.name || school.name}</div>
                <div className="flex items-center gap-1 text-sm opacity-90">
                  <MapPin className="h-3.5 w-3.5" />
                  {[form.city, form.country_code].filter(Boolean).join(", ") || "No location"}
                </div>
                <div className="text-xs opacity-75">Top image = Cover (banner)</div>
              </div>
            </div>
          </div>

          <div className="grid gap-6 p-4 md:grid-cols-3 md:p-6">
            <div className="space-y-4 md:col-span-2">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border p-3">
                  <div className="text-xs uppercase text-muted-foreground">Students</div>
                  <div className="text-2xl font-bold">{school.students ?? 0}</div>
                </div>
                <div className="rounded-2xl border p-3">
                  <div className="text-xs uppercase text-muted-foreground">Classes</div>
                  <div className="text-2xl font-bold">{school.classes ?? 0}</div>
                </div>
                <div className="rounded-2xl border p-3">
                  <div className="text-xs uppercase text-muted-foreground">Staff</div>
                  <div className="text-2xl font-bold">{school.staff ?? 0}</div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Name<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                <label className="text-sm">Arabic name<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} /></label>
                <label className="text-sm">City<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
                <label className="text-sm">Country<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.country_code} onChange={(e) => setForm({ ...form, country_code: e.target.value })} /></label>
                <label className="text-sm sm:col-span-2">Address<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
                <label className="text-sm sm:col-span-2">Company registered name<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.company_registered_name} onChange={(e) => setForm({ ...form, company_registered_name: e.target.value })} /></label>
                <label className="text-sm">Company number<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.company_number} onChange={(e) => setForm({ ...form, company_number: e.target.value })} /></label>
                <label className="text-sm">ICO number<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.ico_number} onChange={(e) => setForm({ ...form, ico_number: e.target.value })} /></label>
                <label className="text-sm sm:col-span-2">Description<textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
                <label className="text-sm sm:col-span-2">Description (Arabic)<textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={3} dir="rtl" lang="ar" value={form.description_ar} onChange={(e) => setForm({ ...form, description_ar: e.target.value })} /></label>
                <label className="text-sm">Phone<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
                <label className="text-sm">Email<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
                <label className="text-sm sm:col-span-2">Website<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} /></label>
                <label className="text-sm">Latitude<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} /></label>
                <label className="text-sm">Longitude<input className="mt-1 w-full rounded-md border px-3 py-2" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} /></label>
                <label className="text-sm sm:col-span-2">Google Place ID<input className="mt-1 w-full rounded-md border px-3 py-2 font-mono text-xs" placeholder="ChIJ…" value={form.place_id} onChange={(e) => setForm({ ...form, place_id: e.target.value })} /></label>
                {form.latitude && form.longitude && (
                  <a
                    className="text-sm text-primary underline sm:col-span-2"
                    href={`https://www.google.com/maps?q=${encodeURIComponent(`${form.latitude},${form.longitude}`)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open in Google Maps
                  </a>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold">Gallery</div>
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => galleryRef.current?.click()}>
                    <ImagePlus className="h-4 w-4" /> Add
                  </Button>
                </div>
                {form.gallery.length > 0 ? (
                  <div className="grid grid-cols-3 gap-2">
                    {form.gallery.map((url, i) => (
                      <div key={`${url}-${i}`} className="relative overflow-hidden rounded-lg border">
                        <img src={url} alt="" className="aspect-square w-full object-cover" />
                        <button
                          type="button"
                          disabled={busy}
                          aria-label="Remove photo"
                          className="absolute end-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-xs font-bold text-white hover:bg-black"
                          onClick={() => setForm({ ...form, gallery: form.gallery.filter((_, idx) => idx !== i) })}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid aspect-video place-items-center rounded-2xl border border-dashed text-sm text-muted-foreground">No gallery photos</div>
                )}
                <p className="mt-1 text-xs text-muted-foreground">Remove with × then Save all.</p>
              </div>

              <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadMedia("logo", f); e.target.value = ""; }} />
              <input ref={coverRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadMedia("cover", f); e.target.value = ""; }} />
              <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const files = Array.from(e.target.files || []); if (files.length) void uploadMedia("gallery", files); e.target.value = ""; }} />

              <div className="grid gap-2">
                <Button type="button" variant="outline" disabled={busy} onClick={() => logoRef.current?.click()}>
                  <Upload className="h-4 w-4" /> Upload logo
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => coverRef.current?.click()}>
                  <ImagePlus className="h-4 w-4" /> Upload cover (banner)
                </Button>
              </div>

              <ToggleRow label="Listed in public directory" checked={form.is_listed} onCheckedChange={(v) => setForm({ ...form, is_listed: v })} />
              <ToggleRow label="Featured" checked={form.is_featured} onCheckedChange={(v) => setForm({ ...form, is_featured: v })} />

              <div className="rounded-2xl border bg-muted/30 p-3 text-xs text-muted-foreground">
                Status: {school.is_verified ? "Verified" : "Not verified"} · {school.is_claimed ? "Claimed" : "Unclaimed"} ·{" "}
                {school.is_listed ? "Listed" : "Blocked/Hidden"}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "staff" && (
        <PeopleTable
          title="Staff"
          empty="No staff linked yet."
          rows={(school.staff_list || []).map((r) => ({
            name: r.full_name,
            email: r.email,
            meta: r.role.replace(/_/g, " "),
            badge: r.is_active === false ? "Disabled" : undefined,
          }))}
        />
      )}

      {tab === "students" && (
        <PeopleTable
          title="Students"
          empty="No students yet."
          rows={(school.students_list || []).map((r) => ({
            name: r.full_name,
            email: r.guardian_email || "—",
            meta: [r.year_label, r.guardian_name].filter(Boolean).join(" · ") || r.status,
            badge: r.status,
          }))}
        />
      )}

      {tab === "parents" && (
        <PeopleTable
          title="Parents linked to this school"
          empty="No parents linked yet."
          rows={(school.parents_list || []).map((r) => ({
            name: r.full_name,
            email: r.email,
            meta: r.linked_students?.length ? `Children: ${r.linked_students.join(", ")}` : r.via === "guardian" ? "Via student guardian" : "Membership",
          }))}
        />
      )}

      {tab === "classes" && (
        <PeopleTable
          title="Classes"
          empty="No classes yet."
          rows={(school.classes_list || []).map((r) => ({
            name: r.name,
            email: r.teacher_name || "—",
            meta: [r.year_label, r.room ? `Room ${r.room}` : null, r.capacity != null ? `cap ${r.capacity}` : null].filter(Boolean).join(" · "),
            badge: r.status,
          }))}
        />
      )}

      {tab === "qr" && (
        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          <div className="rounded-2xl border bg-card p-4">
            {qrSrc ? (
              <img src={qrSrc} alt="Join QR" className="mx-auto h-60 w-60 rounded-xl bg-white p-2" />
            ) : (
              <div className="grid h-60 place-items-center text-sm text-muted-foreground">No join code</div>
            )}
          </div>
          <div className="space-y-4 rounded-2xl border bg-card p-5">
            <div className="flex items-center gap-2 text-lg font-semibold">
              <QrCode className="h-5 w-5" /> Join QR
            </div>
            <div>
              <div className="text-xs font-bold uppercase text-muted-foreground">Join code</div>
              <div className="mt-1 font-mono text-3xl font-extrabold tracking-widest">{school.join_code || "—"}</div>
            </div>
            <div>
              <div className="text-xs font-bold uppercase text-muted-foreground">Join link</div>
              <div className="mt-1 break-all text-sm text-muted-foreground">{joinUrl || "—"}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={!joinUrl}
                onClick={() => void navigator.clipboard.writeText(joinUrl).then(() => toast.message("Link copied"))}
              >
                <Copy className="h-4 w-4" /> Copy join link
              </Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => void rotateJoin()}>
                Rotate code
              </Button>
            </div>
          </div>
        </div>
      )}

      {tab === "subscription" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-xl font-bold">
                <Gem className="h-5 w-5" /> Subscription
              </h2>
              <div className="mt-2 flex items-center gap-2 text-sm">
                <Switch
                  checked={subForm.management_demo}
                  onCheckedChange={(checked) => setSubForm({ ...subForm, management_demo: checked })}
                  aria-label="Demo unlock"
                />
                <span>Demo unlock</span>
              </div>
            </div>
            <Button asChild variant="outline">
              <Link to="/dashboard/$page" params={{ page: "subscriptions" }}>
                Manage packages
              </Link>
            </Button>
          </div>
          <div className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-3">
            <select className="rounded-md border px-3 py-2 text-sm md:col-span-2" value={subForm.package_id} onChange={(e) => setSubForm({ ...subForm, package_id: e.target.value })}>
              <option value="">Select package…</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — £{Number(p.price_gbp).toFixed(2)}/{p.billing_period}
                  {p.max_students != null ? ` · ${p.max_students} students` : " · unlimited students"}
                </option>
              ))}
            </select>
            <select className="rounded-md border px-3 py-2 text-sm" value={subForm.status} onChange={(e) => setSubForm({ ...subForm, status: e.target.value })}>
              <option>Active</option>
              <option>Trial</option>
              <option>Past due</option>
              <option>Cancelled</option>
              <option>Expired</option>
            </select>
            <input className="rounded-md border px-3 py-2 text-sm" type="date" value={subForm.renews_on} onChange={(e) => setSubForm({ ...subForm, renews_on: e.target.value })} />
          </div>
          {subForm.package_id && (
            <div className="rounded-2xl border bg-muted/20 p-3 text-sm">
              {(() => {
                const p = packages.find((x) => String(x.id) === subForm.package_id);
                if (!p) return null;
                return (
                  <>
                    <div className="font-semibold">{p.name}</div>
                    <div className="text-muted-foreground">
                      £{Number(p.price_gbp).toFixed(2)} / {p.billing_period}
                      {p.max_students != null ? ` · up to ${p.max_students} students` : " · unlimited students"}
                    </div>
                    {!!p.option_labels?.length && (
                      <ul className="mt-2 list-inside list-disc text-muted-foreground">
                        {p.option_labels.map((l) => (
                          <li key={l}>{l}</li>
                        ))}
                      </ul>
                    )}
                  </>
                );
              })()}
            </div>
          )}
          <Button disabled={busy} onClick={() => void saveSubscription()}>
            <Save className="h-4 w-4" /> Save subscription
          </Button>
          {school.subscription && (
            <p className="text-sm text-muted-foreground">
              Current: <strong>{school.subscription.plan}</strong> · £{Number(school.subscription.amount_gbp).toFixed(2)} · {school.subscription.status}
              {school.subscription.renews_on ? ` · renews ${school.subscription.renews_on}` : ""}
            </p>
          )}
        </div>
      )}

      {tab === "payments" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-xl font-bold">
                <CreditCard className="h-5 w-5" /> Payment history
              </h2>
              <p className="text-sm text-muted-foreground">Fee invoices for this school. Marketplace orders are under Marketplace → Orders.</p>
            </div>
            <Button asChild variant="outline">
              <Link to="/dashboard/$page" params={{ page: "orders" }}>
                Open Orders page
              </Link>
            </Button>
          </div>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Invoice</th>
                  <th className="px-3 py-2">Family / payer</th>
                  <th className="px-3 py-2">Description</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {(school.payments || []).map((p) => (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">{p.invoice_no}</td>
                    <td className="px-3 py-2">
                      <div>{p.family_name}{p.student_name ? ` · ${p.student_name}` : ""}</div>
                      <div className="text-xs text-muted-foreground">{p.payer_email}</div>
                    </td>
                    <td className="px-3 py-2">{p.description}</td>
                    <td className="px-3 py-2">£{Number(p.amount_gbp).toFixed(2)}</td>
                    <td className="px-3 py-2">{p.status}{p.payment_provider ? ` · ${p.payment_provider}` : ""}</td>
                  </tr>
                ))}
                {!(school.payments || []).length && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No payments yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "access" && (
        <AdminSchoolAccess
          schoolId={schoolId}
          onChanged={() => {
            void load().catch(() => undefined);
            onChanged?.();
          }}
        />
      )}

      <AlertDialog open={confirmVerify} onOpenChange={setConfirmVerify}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{school.is_verified ? "Remove verification?" : "Verify this school?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {school.is_verified
                ? `${school.name} will lose the green verified badge on the public listing.`
                : `Are you sure you want to verify ${school.name}? A green verified badge will show on its public page.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                void patch(
                  { is_verified: !school.is_verified },
                  school.is_verified ? "Verification removed" : "School verified",
                )
              }
            >
              {school.is_verified ? "Yes, remove" : "Yes, verify"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PeopleTable({
  title,
  empty,
  rows,
}: {
  title: string;
  empty: string;
  rows: { name: string; email: string; meta?: string; badge?: string }[];
}) {
  return (
    <div className="space-y-3">
      <h2 className="flex items-center gap-2 text-xl font-bold">
        <Users className="h-5 w-5" /> {title}
      </h2>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Email / contact</th>
              <th className="px-3 py-2">Details</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.email}-${i}`} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{r.name}</td>
                <td className="px-3 py-2">{r.email}</td>
                <td className="px-3 py-2 text-muted-foreground">{r.meta || "—"}</td>
                <td className="px-3 py-2">{r.badge || "—"}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">{empty}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

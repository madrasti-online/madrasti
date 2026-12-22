import { useEffect, useState } from "react";
import { Camera, CheckCircle2, Save, Send, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FieldView } from "@/components/wizard/Wizard";
import {
  applyTeachingCatalog,
  registrationDetails,
  schoolContactDetailsStep,
  tutorContactDetailsStep,
  validateRegistrationStep,
  type RegistrationRole,
} from "@/data/registration";
import { toast } from "sonner";
import { API_BASE, fetchTeachingOptionLabels, mediaUrl } from "@/lib/api";
import { SchoolLocationPicker } from "@/components/site/SchoolLocationPicker";
import { postalField } from "@/lib/postal";
import { getAccessToken } from "@/lib/api-auth";
import type { Step } from "@/components/wizard/Wizard";

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

function authHeaders(): HeadersInit {
  const h: Record<string, string> = {};
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

const COUNTRY_TO_CODE: Record<string, string> = {
  "United Kingdom": "GB",
  "United States": "US",
  Canada: "CA",
  Ireland: "IE",
  Australia: "AU",
  "New Zealand": "NZ",
  Germany: "DE",
  France: "FR",
  Netherlands: "NL",
  Belgium: "BE",
  Sweden: "SE",
  Norway: "NO",
  Denmark: "DK",
  Turkey: "TR",
  "Saudi Arabia": "SA",
  "United Arab Emirates": "AE",
  Qatar: "QA",
  Kuwait: "KW",
  Bahrain: "BH",
  Oman: "OM",
  Egypt: "EG",
  Jordan: "JO",
  Morocco: "MA",
  Pakistan: "PK",
  India: "IN",
  Malaysia: "MY",
  Indonesia: "ID",
};

const CODE_TO_COUNTRY = Object.fromEntries(Object.entries(COUNTRY_TO_CODE).map(([k, v]) => [v, k]));

function filledCount(step: Step, data: Record<string, unknown>) {
  return step.fields.filter((f) => {
    const v = data[f.key];
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === "boolean") return v;
    return v != null && String(v).trim() !== "";
  }).length;
}

export function RegistrationDetails({ role }: { role: RegistrationRole }) {
  const [section, setSection] = useState<number | null>(null);
  const [data, setData] = useState<Record<string, unknown>>({});
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [status, setStatus] = useState("Draft");
  const [steps, setSteps] = useState<Step[]>(registrationDetails[role]);
  const [saving, setSaving] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [uploading, setUploading] = useState(false);
  const selected = section === null ? undefined : steps[section];
  const isContact =
    selected?.title === "Your contact details" &&
    (role === "tutor" || role === "school");

  useEffect(() => {
    if (role !== "tutor") {
      setSteps(registrationDetails[role]);
      return;
    }
    void fetchTeachingOptionLabels()
      .then((labels) => setSteps(applyTeachingCatalog(registrationDetails.tutor, labels)))
      .catch(() => setSteps(registrationDetails.tutor));
  }, [role]);

  useEffect(() => {
    void (async () => {
      try {
        if (role === "tutor") {
          const res = await fetch(`${API_BASE}/modules/ops/tutor/profile`, { headers: headers() });
          if (!res.ok) return;
          const p = await res.json();
          const details = (p.details && typeof p.details === "object" ? p.details : {}) as Record<string, unknown>;
          const nameParts = String(p.display_name || "").trim().split(/\s+/);
          setPhotoUrl(p.photo_url || null);
          setData({
            ...details,
            firstName: p.first_name || details.firstName || nameParts[0] || "",
            lastName: p.last_name || details.lastName || nameParts.slice(1).join(" ") || "",
            dob: p.date_of_birth || details.dob || "",
            city: p.city || details.city || "",
            country: p.country || details.country || "",
            email: p.email || details.email || "",
            mobile: p.phone || details.mobile || "",
            subjects: details.subjects || (typeof p.subjects === "string" ? p.subjects.split(",").map((s: string) => s.trim()).filter(Boolean) : p.subjects),
            bio: details.bio || p.bio || "",
            rate: details.rate ?? (p.rate_from_gbp != null ? String(p.rate_from_gbp) : ""),
            currency: details.currency || p.currency || "gbp",
            availability: details.availability || p.availability_note || "",
            photo: p.photo_url || details.photo || "",
          });
          setStatus(p.is_listed ? "Listed" : "Draft");
        } else {
          const res = await fetch(`${API_BASE}/modules/ops/school/settings`, { headers: headers() });
          if (!res.ok) return;
          const s = await res.json();
          const details = (s.details && typeof s.details === "object" ? s.details : {}) as Record<string, unknown>;
          const code = String(s.country_code || details.country || "").toUpperCase();
          const logo = details.logo && typeof details.logo === "object" ? details.logo : s.logo_url ? { name: "logo", url: s.logo_url, kind: "logo" } : "";
          const cover = details.cover && typeof details.cover === "object" ? details.cover : s.cover_image_url ? { name: "cover", url: s.cover_image_url, kind: "cover" } : "";
          let packageName = details.package || "";
          try {
            const subRes = await fetch(`${API_BASE}/modules/ops/school/subscription`, { headers: headers() });
            if (subRes.ok) {
              const sub = await subRes.json();
              packageName = sub?.subscription?.plan || packageName;
            }
          } catch {
            /* ignore */
          }
          setData({
            ...details,
            firstName: s.contact_first_name || details.firstName || "",
            lastName: s.contact_last_name || details.lastName || "",
            address: s.address || details.address || details.addr1 || "",
            addr1: details.addr1 || s.address || "",
            country: CODE_TO_COUNTRY[code] || details.country || s.country_code || "",
            email: s.contact_email || s.email || details.email || "",
            mobile: s.contact_mobile || s.phone || details.mobile || "",
            school_name: s.name || details.school_name || details.publicName || "",
            school_name_ar: s.name_ar || details.school_name_ar || "",
            city: s.city || details.city || "",
            postcode: s.postcode || details.postcode || "",
            latitude: s.latitude != null ? String(s.latitude) : String(details.latitude || ""),
            longitude: s.longitude != null ? String(s.longitude) : String(details.longitude || ""),
            description: s.description || details.description || "",
            description_ar: s.description_ar || details.description_ar || "",
            currency: (s.currency || details.currency || "gbp").toString().toUpperCase(),
            publicName: details.publicName || s.name || "",
            website: s.website || details.website || "",
            phone: s.phone || details.phone || "",
            publicEmail: s.email || details.publicEmail || "",
            logo,
            cover,
            publicListing: details.publicListing ?? s.is_listed,
            package: packageName,
          });
          setStatus(
            s.is_listed
              ? "Listed"
              : s.approval_status === "pending"
                ? "Waiting for approval"
                : s.approval_status === "approved"
                  ? "Approved"
                  : s.approval_status === "rejected"
                    ? "Rejected"
                    : "Draft",
          );
        }
      } catch {
        /* ignore */
      }
    })();
  }, [role]);

  const persist = async (next: Record<string, unknown>, listed: boolean) => {
    if (role === "tutor") {
      const subjectsVal = next.subjects;
      const subjectsStr = Array.isArray(subjectsVal)
        ? subjectsVal.join(", ")
        : typeof subjectsVal === "string"
          ? subjectsVal
          : undefined;
      const country = String(next.country || "");
      const body: Record<string, unknown> = {
        first_name: next.firstName || null,
        last_name: next.lastName || null,
        display_name: [next.firstName, next.lastName].filter(Boolean).join(" ") || next.displayName || next.full_name,
        date_of_birth: next.dob || null,
        city: next.city || null,
        country,
        country_code: COUNTRY_TO_CODE[country] || next.country_code || null,
        email: next.email || undefined,
        phone: next.mobile || null,
        bio: next.bio || next.shortBio || null,
        subjects: subjectsStr,
        availability_note: next.availability || null,
        rate_from_gbp: next.rate ? Number(next.rate) : undefined,
        currency: next.currency || next.payCurrency || undefined,
        is_listed: listed,
        details: next,
      };
      const res = await fetch(`${API_BASE}/modules/ops/tutor/profile`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { detail?: string }).detail || "Save failed");
      }
    } else {
      const country = String(next.country || "");
      const countryCode = COUNTRY_TO_CODE[country] || (country.length === 2 ? country.toUpperCase() : null);
      const address =
        String(next.address || "").trim() ||
        [next.addr1, next.addr2, next.city, next.postcode].filter(Boolean).map(String).join(", ");
      const logoUrl =
        next.logo && typeof next.logo === "object" && "url" in (next.logo as object)
          ? String((next.logo as { url: string }).url)
          : undefined;
      const coverUrl =
        next.cover && typeof next.cover === "object" && "url" in (next.cover as object)
          ? String((next.cover as { url: string }).url)
          : undefined;
      const res = await fetch(`${API_BASE}/modules/ops/school/settings`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({
          name: next.school_name || next.publicName || undefined,
          name_ar: next.school_name_ar || undefined,
          city: next.city || undefined,
          address: address || undefined,
          description: next.description || undefined,
          description_ar: next.description_ar || undefined,
          country_code: countryCode || undefined,
          postcode: next.postcode || null,
          ...(next.latitude ? { latitude: Number(next.latitude) } : {}),
          ...(next.longitude ? { longitude: Number(next.longitude) } : {}),
          currency: typeof next.currency === "string" ? next.currency.toLowerCase() : undefined,
          phone: next.mobile || next.phone || next.publicPhone || undefined,
          email: next.email || next.publicEmail || undefined,
          website: next.website || undefined,
          logo_url: logoUrl,
          cover_image_url: coverUrl,
          contact_first_name: next.firstName || null,
          contact_last_name: next.lastName || null,
          details: next,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Save failed");
    }
  };

  const uploadAvatar = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${API_BASE}/modules/ops/tutor/media?kind=photo`, {
        method: "POST",
        headers: authHeaders(),
        body: fd,
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Upload failed");
      const out = (await res.json()) as { url?: string; photo_url?: string };
      const url = out.photo_url || out.url || null;
      if (url) {
        setPhotoUrl(url);
        setData((d) => ({ ...d, photo: url }));
      }
      toast.success("Photo updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const saveSection = async () => {
    if (selected) {
      const errors = validateRegistrationStep(selected, data);
      if (errors.length) {
        toast.error(`Complete required fields: ${errors.join(", ")}`);
        return;
      }
    }
    setSaving(true);
    try {
      await persist(data, status === "Listed");
      setSection(null);
      toast.success("Saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    const contact = role === "school" ? schoolContactDetailsStep : tutorContactDetailsStep;
    const errors = validateRegistrationStep(contact, data);
    if (errors.length) {
      toast.error(`Complete contact details: ${errors.join(", ")}`);
      return;
    }
    try {
      if (role === "school") {
        if (!termsAccepted) {
          toast.error("Accept the Terms & Conditions before submitting for approval");
          return;
        }
        await persist(data, false);
        const res = await fetch(`${API_BASE}/modules/ops/school/submit-approval`, {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ terms_accepted: true }),
        });
        const out = (await res.json().catch(() => ({}))) as { detail?: string };
        if (!res.ok) throw new Error(typeof out.detail === "string" ? out.detail : "Submit failed");
        setStatus("Waiting for approval");
        toast.success("Submitted for approval");
        return;
      }
      await persist(data, true);
      setStatus("Listed");
      toast.success("Submitted — your listing is now live in the directory.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Submit failed");
    }
  };

  const contactFields = selected?.fields ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Registration details</h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${status === "Listed" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
              {status === "Listed" ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
              {status}
            </span>
            Saved to your live account
          </p>
        </div>
        <Button
          onClick={() => void submit()}
          disabled={role === "school" ? status === "Waiting for approval" || status === "Approved" || status === "Listed" || !termsAccepted : status === "Listed"}
        >
          <Send /> {role === "school" ? "Submit for approval" : "Submit / publish"}
        </Button>
      </div>
      {role === "school" && status !== "Waiting for approval" && status !== "Approved" && status !== "Listed" ? (
        <label className="flex items-center justify-between gap-3 rounded-2xl border bg-[#f8f5fb] px-4 py-3 text-sm">
          <span>
            I agree to the{" "}
            <a href="/terms" className="font-semibold text-primary" target="_blank" rel="noreferrer">
              Terms & Conditions
            </a>{" "}
            and{" "}
            <a href="/privacy" className="font-semibold text-primary" target="_blank" rel="noreferrer">
              Privacy Policy
            </a>
            .
          </span>
          <Switch checked={termsAccepted} onCheckedChange={setTermsAccepted} />
        </label>
      ) : null}

      <div className="overflow-hidden rounded-3xl border bg-card shadow-sm">
        {steps.map((s, i) => {
          const filled = filledCount(s, data);
          const total = s.fields.length || 1;
          const pct = Math.round((filled / total) * 100);
          return (
            <div
              key={s.title}
              className="flex items-center justify-between gap-3 border-b px-5 py-3.5 last:border-0 hover:bg-muted/30"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold">{s.title}</h2>
                  {i === 0 ? (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                      Required
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 w-28 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {filled}/{s.fields.length || 0}
                  </span>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => setSection(i)}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
            </div>
          );
        })}
      </div>

      <Sheet
        open={section !== null}
        onOpenChange={(open) => {
          if (!open) setSection(null);
        }}
      >
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-xl">
          <SheetHeader className="space-y-1 text-start">
            <SheetTitle className="text-xl">{selected?.title}</SheetTitle>
            {selected?.sub ? <p className="text-sm text-muted-foreground">{selected.sub}</p> : null}
          </SheetHeader>

          {isContact && role === "school" ? (
            <div className="space-y-4 rounded-3xl border bg-gradient-to-b from-card to-muted/20 p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                {contactFields.slice(0, 2).map((f) => (
                  <FieldView
                    key={f.key}
                    f={f}
                    value={data[f.key] as Parameters<typeof FieldView>[0]["value"]}
                    onChange={(v) => setData((d) => ({ ...d, [f.key]: v }))}
                    uploadRole={role}
                  />
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {contactFields.slice(2, 4).map((f) => (
                  <FieldView
                    key={f.key}
                    f={f}
                    value={data[f.key] as Parameters<typeof FieldView>[0]["value"]}
                    onChange={(v) => setData((d) => ({ ...d, [f.key]: v }))}
                    uploadRole={role}
                  />
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {contactFields.slice(4, 6).map((f) => (
                  <FieldView
                    key={f.key}
                    f={f}
                    value={data[f.key] as Parameters<typeof FieldView>[0]["value"]}
                    onChange={(v) => setData((d) => ({ ...d, [f.key]: v }))}
                    uploadRole={role}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="grid flex-1 gap-3 rounded-3xl border bg-card p-5 md:grid-cols-2">
              {isContact && role === "tutor" && (
                <div className="md:col-span-2 flex flex-col items-center gap-3 border-b pb-4">
                  <div className="relative h-24 w-24 overflow-hidden rounded-full border bg-muted">
                    {mediaUrl(photoUrl) ? (
                      <img src={mediaUrl(photoUrl)!} alt="Avatar" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">No photo</div>
                    )}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-sm font-medium hover:border-primary">
                    <Camera className="h-4 w-4" />
                    {uploading ? "Uploading…" : "Update image"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploading}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void uploadAvatar(f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              )}
              {selected?.fields.map((f) => {
                if (role === "school" && f.key === "postcode") {
                  const postal = postalField(String(data.country || data.country_code || ""));
                  return (
                    <label key={f.key} className="text-sm">
                      {postal.label}
                      <input
                        className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                        placeholder={postal.placeholder}
                        value={String(data.postcode || "")}
                        onChange={(e) => setData((d) => ({ ...d, postcode: e.target.value }))}
                      />
                    </label>
                  );
                }
                if (role === "school" && f.key === "map") {
                  return (
                    <div key={f.key} className="md:col-span-2">
                      <div className="mb-2 grid gap-3 sm:grid-cols-2">
                        <label className="text-sm">
                          Latitude
                          <input
                            className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                            inputMode="decimal"
                            value={String(data.latitude || "")}
                            onChange={(e) => setData((d) => ({ ...d, latitude: e.target.value, map: `${e.target.value}, ${d.longitude || ""}` }))}
                          />
                        </label>
                        <label className="text-sm">
                          Longitude
                          <input
                            className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                            inputMode="decimal"
                            value={String(data.longitude || "")}
                            onChange={(e) => setData((d) => ({ ...d, longitude: e.target.value, map: `${d.latitude || ""}, ${e.target.value}` }))}
                          />
                        </label>
                      </div>
                      <SchoolLocationPicker
                        latitude={String(data.latitude || "")}
                        longitude={String(data.longitude || "")}
                        query={[data.addr1, data.postcode, data.city, data.country || data.country_code].filter(Boolean).map(String).join(", ")}
                        onPick={(place) =>
                          setData((d) => ({
                            ...d,
                            latitude: String(place.latitude),
                            longitude: String(place.longitude),
                            map: `${place.latitude}, ${place.longitude}`,
                            postcode: place.postcode || d.postcode,
                            city: d.city || place.city || "",
                          }))
                        }
                      />
                    </div>
                  );
                }
                return (
                  <FieldView
                    key={f.key}
                    f={f}
                    value={data[f.key] as Parameters<typeof FieldView>[0]["value"]}
                    onChange={(v) => setData((d) => ({ ...d, [f.key]: v }))}
                    uploadEnabled={role === "tutor"}
                    uploadRole={role}
                  />
                );
              })}
            </div>
          )}

          <Button className="w-full" disabled={saving} onClick={() => void saveSection()}>
            <Save /> {saving ? "Saving…" : "Save"}
          </Button>
        </SheetContent>
      </Sheet>
    </div>
  );
}

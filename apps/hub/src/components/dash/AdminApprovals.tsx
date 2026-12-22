import { useEffect, useState } from "react";
import { Check, ExternalLink, Eye, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { API_BASE, type ApiSchool } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { SchoolsSlugPage } from "@/routes/schools.$slug";

type ClaimRow = {
  id: number;
  kind: "claim";
  listing_type: string;
  listing_id: number;
  listing_name?: string | null;
  requester_email: string;
  requester_name: string;
  message?: string | null;
  status: string;
  admin_note?: string | null;
  invite_url?: string | null;
  created_at?: string | null;
};

type AppDoc = { url: string; name: string; kind: string; description?: string };

type SchoolAppRow = {
  id: number;
  kind: "school_application";
  name: string;
  slug: string;
  city?: string | null;
  country_code?: string | null;
  email?: string | null;
  phone?: string | null;
  description?: string | null;
  company_registered_name?: string | null;
  company_number?: string | null;
  ico_number?: string | null;
  logo_url?: string | null;
  status: string;
  admin_note?: string | null;
  is_listed?: boolean;
  submitted_at?: string | null;
};

type TutorAppRow = {
  id: number;
  kind: "tutor_application";
  email: string;
  full_name: string;
  subjects?: string | null;
  city?: string | null;
  country_code?: string | null;
  bio?: string | null;
  phone?: string | null;
  form_data?: Record<string, unknown> | null;
  documents?: AppDoc[] | null;
  status: string;
  admin_note?: string | null;
  setup_url?: string | null;
  created_at?: string | null;
};

const DOC_KIND_LABEL: Record<string, string> = {
  id: "ID document",
  dbs: "DBS / background check",
  cert: "Teaching certificate",
  security: "Security / clearance",
  other: "Other document",
};

const FORM_LABELS: Record<string, string> = {
  email: "Email",
  full_name: "Full name",
  subjects: "Subjects",
  city: "City",
  country_code: "Country",
  phone: "Phone",
  bio: "Bio",
  headline: "Headline",
  years_experience: "Years of experience",
  teaching_modes: "Teaching modes",
  availability: "Availability",
  dbs_status: "DBS status",
  qualification: "Qualification",
  rate_from_gbp: "Rate from (£)",
  languages: "Languages",
  teachLangs: "Teaching languages",
  ageGroups: "Age groups taught",
  levels: "Student levels taught",
  teachType: "Teaching type",
  customSubject: "Custom subject",
  years: "Years of experience",
  shortBio: "Short bio",
  why_join: "Why join Madrasti",
  safeguarding_confirmed: "Safeguarding confirmed",
  terms_accepted: "Terms accepted",
};

function formatFormValue(value: unknown): string {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.map(String).join(", ") : "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function AdminApprovals() {
  const [status, setStatus] = useState("pending");
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [apps, setApps] = useState<TutorAppRow[]>([]);
  const [schools, setSchools] = useState<SchoolAppRow[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [openApp, setOpenApp] = useState<TutorAppRow | null>(null);
  const [preview, setPreview] = useState<ApiSchool | null>(null);
  const [previewBusy, setPreviewBusy] = useState<number | null>(null);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const res = await fetch(
      `${API_BASE}/modules/directory/approvals?status=${encodeURIComponent(status)}&limit=100`,
      { headers: headers() },
    );
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    const data = (await res.json()) as { claims: ClaimRow[]; tutor_applications: TutorAppRow[]; school_applications?: SchoolAppRow[] };
    setClaims(data.claims || []);
    setApps(data.tutor_applications || []);
    setSchools(data.school_applications || []);
  };

  const refresh = async () => {
    try {
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Load failed");
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const actClaim = async (id: number, action: "approve" | "reject") => {
    setBusyId(`claim-${id}`);
    try {
      const res = await fetch(`${API_BASE}/modules/directory/claims/${id}/${action}`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ admin_note: note.trim() || undefined, send_invite: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(data.message || `${action}d`);
      if (data.invite_url) {
        await navigator.clipboard.writeText(data.invite_url);
        toast.message("Invite link copied");
      }
      setNote("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const openPreview = async (id: number) => {
    setPreviewBusy(id);
    try {
      const res = await fetch(`${API_BASE}/modules/directory/school-applications/${id}/preview`, {
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Preview failed (${res.status})`);
      setPreview(data as ApiSchool);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Preview failed");
    } finally {
      setPreviewBusy(null);
    }
  };

  const actSchool = async (id: number, action: "approve" | "reject") => {
    setBusyId(`school-${id}`);
    try {
      const res = await fetch(`${API_BASE}/modules/directory/school-applications/${id}/${action}`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ admin_note: note.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(data.message || `${action}d`);
      setNote("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const actApp = async (id: number, action: "approve" | "reject") => {
    setBusyId(`app-${id}`);
    try {
      const res = await fetch(`${API_BASE}/modules/directory/tutor-applications/${id}/${action}`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ admin_note: note.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(data.message || `${action}d`);
      if (data.setup_url) {
        await navigator.clipboard.writeText(data.setup_url);
        toast.message("Set-password link copied (valid 7 days) — also emailed to the tutor");
      }
      setNote("");
      setOpenApp(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const formEntries = openApp
    ? Object.entries({
        email: openApp.email,
        full_name: openApp.full_name,
        subjects: openApp.subjects,
        city: openApp.city,
        country_code: openApp.country_code,
        phone: openApp.phone,
        bio: openApp.bio,
        ...(openApp.form_data || {}),
      })
    : [];
  const docs = openApp?.documents || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Approvals</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review school applications, listing claims, and tutor applications. Approving a school does not publish it.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["pending", "approved", "rejected", "all"] as const).map((s) => (
            <Button key={s} variant={status === s ? "default" : "outline"} onClick={() => setStatus(s)}>
              {s}
            </Button>
          ))}
          <Button variant="outline" onClick={() => void refresh()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <label className="block max-w-xl text-sm font-medium">
        Admin note (optional, applied to next action)
        <input
          className="mt-1 w-full rounded-md border bg-background px-3 py-2"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Reason or internal note"
        />
      </label>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">School applications ({schools.length})</h2>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">School</th>
                <th className="px-3 py-2">Contact</th>
                <th className="px-3 py-2">Profile</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {schools.map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    <div className="font-medium">{s.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {[s.city, s.country_code].filter(Boolean).join(", ") || s.slug}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div>{s.email || "—"}</div>
                    <div className="text-xs text-muted-foreground">{s.phone || "—"}</div>
                  </td>
                  <td className="max-w-xs px-3 py-2 text-muted-foreground">
                    <div>{s.description || "—"}</div>
                    <div className="mt-1 text-xs">
                      {[s.company_registered_name, s.company_number, s.ico_number ? `ICO ${s.ico_number}` : ""].filter(Boolean).join(" · ") || "No company details"}
                    </div>
                  </td>
                  <td className="px-3 py-2">{s.status}{s.is_listed ? " · published" : ""}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={previewBusy === s.id}
                        onClick={() => void openPreview(s.id)}
                      >
                        <Eye className="h-3.5 w-3.5" /> Preview
                      </Button>
                      {s.status === "pending" ? (
                        <>
                          <Button size="sm" disabled={busyId === `school-${s.id}`} onClick={() => void actSchool(s.id, "approve")}>
                            <Check className="h-3.5 w-3.5" /> Approve
                          </Button>
                          <Button size="sm" variant="outline" disabled={busyId === `school-${s.id}`} onClick={() => void actSchool(s.id, "reject")}>
                            <X className="h-3.5 w-3.5" /> Reject
                          </Button>
                        </>
                      ) : (
                        <span className="self-center text-xs text-muted-foreground">{s.admin_note || "—"}</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {schools.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                    No school applications
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Listing claims ({claims.length})</h2>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Listing</th>
                <th className="px-3 py-2">Requester</th>
                <th className="px-3 py-2">Message</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {claims.map((c) => (
                <tr key={c.id} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    <div className="font-medium">{c.listing_name || `#${c.listing_id}`}</div>
                    <div className="text-xs text-muted-foreground">
                      {c.listing_type} · id {c.listing_id}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div>{c.requester_name}</div>
                    <div className="text-xs text-muted-foreground">{c.requester_email}</div>
                  </td>
                  <td className="max-w-xs truncate px-3 py-2 text-muted-foreground">{c.message || "—"}</td>
                  <td className="px-3 py-2">{c.status}</td>
                  <td className="px-3 py-2">
                    {c.status === "pending" ? (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          disabled={busyId === `claim-${c.id}`}
                          onClick={() => void actClaim(c.id, "approve")}
                        >
                          <Check className="h-3.5 w-3.5" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === `claim-${c.id}`}
                          onClick={() => void actClaim(c.id, "reject")}
                        >
                          <X className="h-3.5 w-3.5" /> Reject
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">{c.admin_note || "—"}</span>
                    )}
                  </td>
                </tr>
              ))}
              {claims.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                    No claims
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Tutor applications ({apps.length})</h2>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Applicant</th>
                <th className="px-3 py-2">Subjects</th>
                <th className="px-3 py-2">City</th>
                <th className="px-3 py-2">Docs</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {apps.map((a) => (
                <tr key={a.id} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    <div className="font-medium">{a.full_name}</div>
                    <div className="text-xs text-muted-foreground">{a.email}</div>
                  </td>
                  <td className="px-3 py-2">{a.subjects || "—"}</td>
                  <td className="px-3 py-2">{a.city || "—"}</td>
                  <td className="px-3 py-2">{(a.documents || []).length}</td>
                  <td className="px-3 py-2">{a.status}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="outline" onClick={() => setOpenApp(a)}>
                        <Eye className="h-3.5 w-3.5" /> Open
                      </Button>
                      {a.status === "pending" ? (
                        <>
                          <Button
                            size="sm"
                            disabled={busyId === `app-${a.id}`}
                            onClick={() => void actApp(a.id, "approve")}
                          >
                            <Check className="h-3.5 w-3.5" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === `app-${a.id}`}
                            onClick={() => void actApp(a.id, "reject")}
                          >
                            <X className="h-3.5 w-3.5" /> Reject
                          </Button>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">{a.admin_note || "—"}</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {apps.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                    No tutor applications
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {preview ? (
        <div className="fixed inset-0 z-[80] overflow-y-auto bg-background pt-16">
          <div className="fixed inset-x-0 top-0 z-[90] flex flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-3">
            <div>
              <div className="text-sm font-semibold">Preview · {preview.name}</div>
              <div className="text-xs text-muted-foreground">
                {preview.is_listed ? "This is the public school page." : "Not published yet — this is how the school page will look."}
              </div>
            </div>
            <Button variant="outline" onClick={() => setPreview(null)}>
              Back to approvals
            </Button>
          </div>
          <SchoolsSlugPage data={{ source: "api", school: null, api: preview }} />
        </div>
      ) : null}

      <Sheet open={!!openApp} onOpenChange={(o) => !o && setOpenApp(null)}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
          <SheetHeader className="pb-4 text-start">
            <SheetTitle>{openApp?.full_name || "Application"}</SheetTitle>
            <SheetDescription>
              Full application form and uploaded documents — review before approve or reject.
            </SheetDescription>
          </SheetHeader>

          {openApp ? (
            <div className="flex flex-1 flex-col gap-5 pb-6">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium capitalize">{openApp.status}</span>
                {(openApp.documents || []).length > 0 ? (
                  <span className="text-muted-foreground">{(openApp.documents || []).length} documents</span>
                ) : null}
              </div>

              <div className="space-y-2">
                <div className="text-sm font-semibold">Application form</div>
                <dl className="divide-y rounded-2xl border">
                  {formEntries.map(([key, value]) => (
                    <div key={key} className="grid gap-0.5 px-3 py-2.5 sm:grid-cols-[140px_1fr] sm:gap-3">
                      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {FORM_LABELS[key] || key.replace(/_/g, " ")}
                      </dt>
                      <dd className="text-sm whitespace-pre-wrap">{formatFormValue(value)}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="space-y-2">
                <div className="text-sm font-semibold">Uploaded documents</div>
                <p className="text-xs text-muted-foreground">
                  ID, DBS, certificates and other files the applicant uploaded. Open shows the file.
                </p>
                {docs.length ? (
                  <div className="space-y-2">
                    {docs.map((d, i) => {
                      const kindLabel = DOC_KIND_LABEL[d.kind] || DOC_KIND_LABEL.other;
                      const isImage = /\.(png|jpe?g|gif|webp)(\?|$)/i.test(d.url);
                      return (
                        <div key={`${d.url}-${i}`} className="rounded-2xl border p-3">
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
                              <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                                {kindLabel}
                              </div>
                              <div className="font-medium">{d.name}</div>
                              <p className="mt-0.5 text-sm text-muted-foreground">
                                {d.description || "No description provided."}
                              </p>
                              <div className="mt-2">
                                <Button size="sm" variant="outline" asChild>
                                  <a href={d.url} target="_blank" rel="noreferrer">
                                    <ExternalLink className="h-3.5 w-3.5" /> Open / show
                                  </a>
                                </Button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No documents uploaded with this application.</p>
                )}
              </div>

              {openApp.status === "pending" ? (
                <div className="mt-auto flex flex-wrap gap-2 border-t pt-4">
                  <Button
                    disabled={busyId === `app-${openApp.id}`}
                    onClick={() => void actApp(openApp.id, "approve")}
                  >
                    <Check className="h-3.5 w-3.5" /> Approve
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busyId === `app-${openApp.id}`}
                    onClick={() => void actApp(openApp.id, "reject")}
                  >
                    <X className="h-3.5 w-3.5" /> Reject
                  </Button>
                </div>
              ) : openApp.admin_note ? (
                <p className="text-sm text-muted-foreground">Note: {openApp.admin_note}</p>
              ) : null}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

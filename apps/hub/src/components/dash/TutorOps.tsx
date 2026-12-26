import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Search,
  Eye,
  Send,
  Calendar,
  Clock,
  Users,
  AlertTriangle,
  Radio,
  Download,
  Wallet,
  Banknote,
  Percent,
  CircleCheck,
  Camera,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const CLASSROOM_URL = (import.meta.env["VITE_CLASSROOM_URL"] as string | undefined) ?? "http://127.0.0.1:3000";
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
import { KpiGrid } from "@/components/dash/KpiCard";
import { API_BASE, mediaUrl } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { reportBrandHeaderHtml } from "@/lib/report-brand";
import { TutorMessageButton } from "@/components/dash/TutorMessageButton";
import { TutorClassEditor, TutorClassRoster } from "@/components/dash/TutorClassManager";
import { TutorProfileArabic } from "@/components/dash/TutorProfileArabic";
import { Link } from "@tanstack/react-router";

type Page = "classes" | "bookings" | "students" | "profile" | "availability" | "profit";

type StudentRow = {
  id: string;
  student_name: string;
  parent_email: string;
  offering?: string;
  status?: string;
  classes?: string[];
  confirmed?: number;
  pending?: number;
  present?: number;
  absent?: number;
  late?: number;
  notes?: string[];
  bookings?: Record<string, unknown>[];
  meetings?: Record<string, unknown>[];
  homework?: Record<string, unknown>[];
  attendance?: Record<string, unknown>[];
  progress?: Record<string, unknown>[];
};

type ClassDetail = {
  id: number;
  title: string;
  level?: string | null;
  mode?: string;
  price_gbp?: number | null;
  capacity?: number | null;
  schedule?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  days_of_week?: string | null;
  notes?: string | null;
  status?: string;
  students?: number;
  confirmed?: number;
  pending?: number;
  paid_class?: boolean;
  can_delete?: boolean;
  can_archive?: boolean;
  delete_blockers?: string[];
  students_list?: Record<string, unknown>[];
  bookings?: Record<string, unknown>[];
};

function headers(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function TutorOps({ page }: { page: Page }) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [classOptions, setClassOptions] = useState<Record<string, unknown>[]>([]);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [profit, setProfit] = useState<Record<string, unknown> | null>(null);
  const [balanceSheet, setBalanceSheet] = useState<Record<string, unknown> | null>(null);
  const [cashOutAmount, setCashOutAmount] = useState("");
  const [cashOutBusy, setCashOutBusy] = useState(false);
  const [exportFrom, setExportFrom] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 2);
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [exportTo, setExportTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<StudentRow | null>(null);
  const [classOpen, setClassOpen] = useState<ClassDetail | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState<Record<string, unknown> | null>(null);
  const [approveForm, setApproveForm] = useState({ offering_id: "", assessed_level: "", assessment_notes: "" });
  const [assessOpen, setAssessOpen] = useState<Record<string, unknown> | null>(null);
  const [assessForm, setAssessForm] = useState({
    date: "",
    time: "16:00",
    duration_min: "30",
    format: "online",
    note: "",
  });
  const [assessBusy, setAssessBusy] = useState(false);
  const [goLiveBusy, setGoLiveBusy] = useState(false);
  const [notify, setNotify] = useState({ title: "", message: "", kind: "cancelled" });
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "homework" | "booking"; id: number; label: string } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [deleteClassOpen, setDeleteClassOpen] = useState(false);
  const [deleteClassBusy, setDeleteClassBusy] = useState(false);
  const [form, setForm] = useState({
    title: "",
    level: "",
    mode: "online",
    price_gbp: "",
    capacity: "",
    schedule: "",
    start_time: "",
    end_time: "",
    days_of_week: "",
    notes: "",
    status: "Live",
  });
  const emptyForm = {
    title: "",
    level: "",
    mode: "online",
    price_gbp: "",
    capacity: "",
    schedule: "",
    start_time: "",
    end_time: "",
    days_of_week: "",
    notes: "",
    status: "Live",
  };
  const [profileForm, setProfileForm] = useState({
    display_name: "",
    subjects: "",
    city: "",
    country_code: "GB",
    currency: "gbp",
    rate_from_gbp: "",
    bio: "",
    availability_note: "",
    is_listed: true,
  });

  const load = async () => {
    if (page === "profit") {
      const [res, bk, bs] = await Promise.all([
        fetch(`${API_BASE}/modules/ops/tutor/profit`, { headers: headers() }),
        fetch(`${API_BASE}/modules/ops/tutor/bookings`, { headers: headers() }),
        fetch(`${API_BASE}/modules/ops/tutor/balance-sheet?months=12`, { headers: headers() }),
      ]);
      if (!res.ok) throw new Error(`Profit failed (${res.status})`);
      setProfit((await res.json()) as Record<string, unknown>);
      if (bk.ok) setRows(((await bk.json()) as Record<string, unknown>[]) || []);
      if (bs.ok) setBalanceSheet((await bs.json()) as Record<string, unknown>);
      else setBalanceSheet(null);
      return;
    }
    if (page === "profile" || page === "availability") {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/profile`, { headers: headers() });
      if (!res.ok) throw new Error(`Profile failed (${res.status})`);
      const p = (await res.json()) as Record<string, unknown>;
      setProfile(p);
      setProfileForm({
        display_name: String(p.display_name || ""),
        subjects: String(p.subjects || ""),
        city: String(p.city || ""),
        country_code: String(p.country_code || "GB"),
        currency: String(p.currency || "gbp").toLowerCase(),
        rate_from_gbp: p.rate_from_gbp != null ? String(p.rate_from_gbp) : "",
        bio: String(p.bio || ""),
        availability_note: String(p.availability_note || ""),
        is_listed: Boolean(p.is_listed),
      });
      return;
    }
    const path =
      page === "classes"
        ? "/modules/ops/tutor/offerings"
        : page === "bookings"
          ? "/modules/ops/tutor/bookings"
          : "/modules/ops/tutor/students";
    const res = await fetch(`${API_BASE}${path}`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    const data = (await res.json()) as Record<string, unknown>[];
    setRows(data);
    if (page === "classes") {
      setClassOptions(data);
    } else if (page === "bookings") {
      const ofRes = await fetch(`${API_BASE}/modules/ops/tutor/offerings`, { headers: headers() });
      if (ofRes.ok) setClassOptions(((await ofRes.json()) as Record<string, unknown>[]) || []);
    }
    if (page === "students" && selected) {
      const next = data.find((r) => String(r.id) === String(selected.id));
      if (next) setSelected(next as StudentRow);
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [page]);

  const students = useMemo(() => {
    if (page !== "students") return [] as StudentRow[];
    const q = search.trim().toLowerCase();
    const list = rows as StudentRow[];
    if (!q) return list;
    return list.filter(
      (s) =>
        String(s.student_name || "").toLowerCase().includes(q) ||
        String(s.parent_email || "").toLowerCase().includes(q) ||
        (s.classes || []).some((c) => c.toLowerCase().includes(q)),
    );
  }, [page, rows, search]);

  const saveProfile = async () => {
    try {
      const body: Record<string, unknown> = {
        display_name: profileForm.display_name,
        subjects: profileForm.subjects,
        city: profileForm.city,
        country_code: profileForm.country_code,
        currency: profileForm.currency,
        bio: profileForm.bio,
        availability_note: profileForm.availability_note,
        is_listed: profileForm.is_listed,
      };
      if (profileForm.rate_from_gbp) body.rate_from_gbp = Number(profileForm.rate_from_gbp);
      const res = await fetch(`${API_BASE}/modules/ops/tutor/profile`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Save failed");
      toast.success("Profile saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    }
  };

  const uploadProfilePhoto = async (file: File | null) => {
    if (!file) return;
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${API_BASE}/modules/ops/account/avatar`, {
        method: "POST",
        headers: headers(false),
        body: form,
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Upload failed");
      const out = (await res.json()) as { avatar_url?: string; photo_url?: string };
      const url = out.photo_url || out.avatar_url;
      if (url) setProfile((p) => (p ? { ...p, photo_url: url } : p));
      toast.success("Photo updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    }
  };

  const uploadTutorDoc = async (docKind: string, file: File | null) => {
    if (!file) return;
    try {
      const form = new FormData();
      form.append("file", file);
      const qs = new URLSearchParams({
        kind: "doc",
        doc_kind: docKind,
        doc_name: file.name,
      });
      const res = await fetch(`${API_BASE}/modules/ops/tutor/media?${qs}`, {
        method: "POST",
        headers: headers(false),
        body: form,
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Upload failed");
      toast.success("Document uploaded");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    }
  };

  const createOffering = async (startNow = false) => {
    if (!form.title.trim()) {
      toast.error("Class title is required");
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/offerings`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          title: form.title,
          level: form.level || null,
          mode: form.mode,
          price_gbp: form.price_gbp ? Number(form.price_gbp) : null,
          capacity: form.capacity ? Number(form.capacity) : null,
          schedule: form.schedule || null,
          start_time: form.start_time || null,
          end_time: form.end_time || null,
          days_of_week: form.days_of_week || null,
          notes: form.notes || null,
          status: form.status,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { detail?: string }).detail || "Create failed");
      const classId = Number((data as { id?: number; class_id?: number }).class_id || (data as { id?: number }).id);
      const createdTitle = form.title.trim() || "Live class";
      toast.success(
        `Class #${classId} created${(data as { sessions_created?: number }).sessions_created ? ` · ${(data as { sessions_created?: number }).sessions_created} sessions scheduled` : ""}`,
      );
      setForm(emptyForm);
      setCreateOpen(false);
      await load();
      if (startNow && classId) {
        await goLive(classId, createdTitle);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Create failed");
    }
  };

  const goLive = async (offeringId: number, title?: string) => {
    setGoLiveBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/classroom/tutor/start`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ offering_id: offeringId, title: title || "Live class" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail =
          typeof (data as { detail?: unknown }).detail === "string"
            ? (data as { detail: string }).detail
            : `Start failed (${res.status})`;
        throw new Error(detail);
      }
      const url =
        (data as { classroom_url?: string }).classroom_url ||
        `${CLASSROOM_URL}/room/${encodeURIComponent(String((data as { room_name?: string }).room_name || ""))}`;
      window.open(url, "_blank");
      toast.success(
        `Live · Class #${(data as { class_id?: number; offering_id?: number }).class_id || offeringId} · Session #${(data as { session_id?: number; id?: number }).session_id || (data as { id?: number }).id}`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Go live failed");
    } finally {
      setGoLiveBusy(false);
    }
  };

  const openAssess = (booking: Record<string, unknown>) => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    setAssessOpen(booking);
    setAssessForm({
      date: `${yyyy}-${mm}-${dd}`,
      time: "16:00",
      duration_min: "30",
      format: "online",
      note: `Assessment for ${String(booking.offering || "class")}`,
    });
  };

  const inviteAssessment = async () => {
    if (!assessOpen) return;
    if (!assessForm.date || !assessForm.time) {
      toast.error("Pick a date and time");
      return;
    }
    setAssessBusy(true);
    try {
      const starts = new Date(`${assessForm.date}T${assessForm.time}:00`);
      if (Number.isNaN(starts.getTime())) throw new Error("Invalid date/time");
      const mins = Math.max(10, Number(assessForm.duration_min) || 30);
      const ends = new Date(starts.getTime() + mins * 60_000);
      const res = await fetch(`${API_BASE}/modules/ops/meetings`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          parent_email: String(assessOpen.parent_email || ""),
          child_name: String(assessOpen.student_name || ""),
          format: assessForm.format,
          starts_at: starts.toISOString(),
          ends_at: ends.toISOString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          note: assessForm.note.trim() || `Assessment for ${String(assessOpen.offering || "class")}`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { detail?: string }).detail || "Invite failed");
      toast.success("Assessment sent. The family can see the time on the student page.");
      setAssessOpen(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Invite failed");
    } finally {
      setAssessBusy(false);
    }
  };

  const openApprove = (booking: Record<string, unknown>) => {
    setApproveOpen(booking);
    setApproveForm({
      offering_id: String(booking.offering_id || booking.class_id || ""),
      assessed_level: String(booking.assessed_level || ""),
      assessment_notes: String(booking.assessment_notes || ""),
    });
  };

  const saveApprove = async () => {
    if (!approveOpen) return;
    setAssessBusy(true);
    try {
      const body: Record<string, unknown> = {
        status: "Confirmed",
        assessed_level: approveForm.assessed_level || null,
        assessment_notes: approveForm.assessment_notes || null,
      };
      if (approveForm.offering_id) body.offering_id = Number(approveForm.offering_id);
      const res = await fetch(`${API_BASE}/modules/ops/tutor/bookings/${Number(approveOpen.id)}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { detail?: string }).detail || "Approve failed");
      toast.success(
        (data as { status?: string }).status === "AwaitingPayment"
          ? "Approved. Payment link sent to the parent. Student registers after Madrasti confirms payment."
          : "Student registered in class",
      );
      setApproveOpen(null);
      await load();
      if (classOpen) await openClass(classOpen.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Approve failed");
    } finally {
      setAssessBusy(false);
    }
  };

  const moveStudent = async (bookingId: number, offeringId: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/bookings/${bookingId}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ offering_id: offeringId, status: "Confirmed" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { detail?: string }).detail || "Move failed");
      toast.success("Student moved");
      await load();
      if (classOpen) await openClass(offeringId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Move failed");
    }
  };

  const cancelClass = async () => {
    if (!classOpen) return;
    if (cancelReason.trim().length < 3) {
      toast.error("Add a cancellation reason");
      return;
    }
    setCancelBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/offerings/${classOpen.id}/cancel`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { detail?: string }).detail || "Cancel failed");
      toast.success(`Class cancelled · notified ${String((data as { notified?: number }).notified ?? 0)} parent(s)`);
      setCancelOpen(false);
      setCancelReason("");
      setClassOpen(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Cancel failed");
    } finally {
      setCancelBusy(false);
    }
  };

  const archiveOrDeleteClass = async (mode: "archive" | "delete") => {
    if (!classOpen) return;
    setDeleteClassBusy(true);
    try {
      const qs = mode === "archive" ? "?archive=true" : "";
      const res = await fetch(`${API_BASE}/modules/ops/tutor/offerings/${classOpen.id}${qs}`, {
        method: "DELETE",
        headers: headers(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = (data as { detail?: { message?: string; blockers?: string[] } | string }).detail;
        if (typeof detail === "object" && detail?.blockers?.length) {
          throw new Error(`${detail.message || "Cannot delete"}: ${detail.blockers.join("; ")}`);
        }
        throw new Error(typeof detail === "string" ? detail : "Delete failed");
      }
      toast.success(mode === "archive" ? "Class archived" : "Class deleted");
      setDeleteClassOpen(false);
      setClassOpen(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setDeleteClassBusy(false);
    }
  };

  const openClass = async (id: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/offerings/${id}`, { headers: headers() });
      if (!res.ok) throw new Error((await res.json()).detail || "Load failed");
      const data = (await res.json()) as ClassDetail;
      setClassOpen(data);
      setNotify({
        title: `Update: ${data.title}`,
        message: "",
        kind: "cancelled",
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Load failed");
    }
  };

  const sendClassNotify = async () => {
    if (!classOpen) return;
    if (!notify.title.trim() || !notify.message.trim()) {
      toast.error("Add a title and message");
      return;
    }
    setNotifyBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/offerings/${classOpen.id}/notify`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          title: notify.title.trim(),
          message: notify.message.trim(),
          kind: notify.kind,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { detail?: string }).detail || "Send failed");
      toast.success(`Sent to ${String((data as { sent?: number }).sent ?? 0)} parent(s)`);
      setNotify((n) => ({ ...n, message: "" }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Send failed");
    } finally {
      setNotifyBusy(false);
    }
  };

  const setBookingStatus = async (id: number, status: string) => {
    const res = await fetch(`${API_BASE}/modules/ops/tutor/bookings/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Update failed");
    toast.success(status);
    await load();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const path =
        deleteTarget.kind === "homework"
          ? `${API_BASE}/modules/learning/homework/submissions/${deleteTarget.id}`
          : `${API_BASE}/modules/ops/tutor/bookings/${deleteTarget.id}`;
      const res = await fetch(path, { method: "DELETE", headers: headers() });
      if (!res.ok && res.status !== 204) throw new Error("Delete failed");
      toast.success("Deleted");
      setDeleteTarget(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  };

  if (page === "profile" || page === "availability") {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-3xl font-bold">{page === "profile" ? "Public profile" : "Availability"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {page === "profile" ? "Shown on your public tutor page." : "Hours and notes parents can see."}
            {profile?.slug ? ` · /tutors/${String(profile.slug)}` : ""}
          </p>
          <p className="mt-2 text-sm">
            <Link to="/dashboard/$page" params={{ page: "reportSafety" }} className="font-semibold text-primary hover:underline">
              Report a safety concern
            </Link>
          </p>
        </div>
        <div className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
          {page === "profile" ? (
            <>
              <div className="flex items-center gap-4 md:col-span-2">
                <div className="h-20 w-20 overflow-hidden rounded-2xl border bg-muted">
                  {mediaUrl(profile?.photo_url ? String(profile.photo_url) : null) ? (
                    <img src={mediaUrl(String(profile?.photo_url))!} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full place-items-center text-xs text-muted-foreground">No photo</div>
                  )}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
                  <Camera className="h-4 w-4" />
                  Change photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void uploadProfilePhoto(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              <label className="text-sm">Display name<input className="mt-1 w-full rounded-md border px-3 py-2" value={profileForm.display_name} onChange={(e) => setProfileForm({ ...profileForm, display_name: e.target.value })} /></label>
              <label className="text-sm">Subjects<input className="mt-1 w-full rounded-md border px-3 py-2" value={profileForm.subjects} onChange={(e) => setProfileForm({ ...profileForm, subjects: e.target.value })} /></label>
              <label className="text-sm">City<input className="mt-1 w-full rounded-md border px-3 py-2" value={profileForm.city} onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })} /></label>
              <label className="text-sm">
                Currency
                <select className="mt-1 w-full rounded-md border px-3 py-2" value={profileForm.currency} onChange={(e) => setProfileForm({ ...profileForm, currency: e.target.value })}>
                  {["usd", "cad", "eur", "gbp", "sek", "nok"].map((c) => (
                    <option key={c} value={c}>{c.toUpperCase()}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">Rate from<input className="mt-1 w-full rounded-md border px-3 py-2" value={profileForm.rate_from_gbp} onChange={(e) => setProfileForm({ ...profileForm, rate_from_gbp: e.target.value })} /></label>
              <label className="text-sm md:col-span-2">Bio<textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={4} value={profileForm.bio} onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })} /></label>
              <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm md:col-span-2">
                <span>Listed in public directory</span>
                <Switch checked={profileForm.is_listed} onCheckedChange={(v) => setProfileForm({ ...profileForm, is_listed: v })} />
              </label>
            </>
          ) : (
            <label className="text-sm md:col-span-2">
              Availability notes
              <textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={5} placeholder="Mon–Thu 4–9pm · Sat mornings" value={profileForm.availability_note} onChange={(e) => setProfileForm({ ...profileForm, availability_note: e.target.value })} />
            </label>
          )}
        </div>
        <Button onClick={() => void saveProfile()}><Save className="h-4 w-4" /> Save</Button>
        {page === "profile" ? (
          <>
            <div className="space-y-3 rounded-2xl border bg-card p-4">
              <h2 className="font-semibold">Verification documents</h2>
              <p className="text-sm text-muted-foreground">
                Upload ID, DBS and certificates for admin review. Same slots as the mobile app.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ["id", "Photo ID"],
                    ["dbs", "DBS / background check"],
                    ["addr", "Proof of address"],
                    ["cert", "Teaching / Ijazah certificate"],
                  ] as const
                ).map(([kind, label]) => (
                  <label
                    key={kind}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm"
                  >
                    <Upload className="h-4 w-4" />
                    {label}
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      className="hidden"
                      onChange={(e) => void uploadTutorDoc(kind, e.target.files?.[0] || null)}
                    />
                  </label>
                ))}
              </div>
              {Array.isArray(profile?.cert_docs) && (profile.cert_docs as { name?: string; kind?: string }[]).length ? (
                <ul className="space-y-1 text-sm">
                  {(profile.cert_docs as { name?: string; kind?: string }[]).map((d, i) => (
                    <li key={`${d.kind || "doc"}-${i}`} className="rounded-lg border px-3 py-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">{d.kind || "doc"}</span>
                      {" · "}
                      {d.name || "Document"}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No documents uploaded yet.</p>
              )}
            </div>
            <TutorProfileArabic />
          </>
        ) : null}
      </div>
    );
  }

  if (page === "profit") {
    const by = Array.isArray(profit?.by_offering) ? (profit.by_offering as Record<string, unknown>[]) : [];
    const payouts = Array.isArray(profit?.payout_requests)
      ? (profit.payout_requests as Record<string, unknown>[])
      : [];
    const currency = String(profit?.currency || "GBP");
    const gross = Number(profit?.estimated_total || 0);
    const chargePct = Number(profit?.admin_charge_percent ?? 0);
    const chargeAmt = Number(profit?.admin_charge_amount ?? 0);
    const net = Number(profit?.net_total ?? gross);
    const available = Number(profit?.available_balance ?? net);
    const paidOut = Number(profit?.paid_out_total ?? 0);
    const pendingPayout = Number(profit?.pending_payout_total ?? 0);
    const hasPendingCashout = payouts.some((r) => String(r.status).toLowerCase() === "pending");
    const paidStudents = rows.filter((b) => b.status === "Confirmed");
    const unpaidStudents = rows.filter((b) => b.status === "Pending" || b.status === "AwaitingPayment");
    const monthRows = Array.isArray(balanceSheet?.months)
      ? (balanceSheet!.months as Record<string, unknown>[])
      : [];
    const inExportRange = (iso: unknown) => {
      if (!iso) return false;
      const t = new Date(String(iso)).getTime();
      if (Number.isNaN(t)) return false;
      const fromT = new Date(`${exportFrom}T00:00:00`).getTime();
      const toT = new Date(`${exportTo}T23:59:59`).getTime();
      return t >= fromT && t <= toT;
    };
    const monthInExportRange = (r: Record<string, unknown>) => {
      const y = Number(r.year);
      const m = Number(r.month);
      if (!y || !m) return true;
      const start = new Date(y, m - 1, 1).getTime();
      const end = new Date(y, m, 0, 23, 59, 59).getTime();
      const fromT = new Date(`${exportFrom}T00:00:00`).getTime();
      const toT = new Date(`${exportTo}T23:59:59`).getTime();
      return start <= toT && end >= fromT;
    };
    const exportMonths = monthRows.filter(monthInExportRange);
    const visibleMonths = monthRows.slice(-5);
    const visiblePayouts = payouts.slice(0, 5);
    const recentPayments = [...paidStudents, ...unpaidStudents].slice(0, 5);
    const exportPayouts = payouts.filter((r) => inExportRange(r.created_at) || inExportRange(r.paid_at));
    const exportPayments = [...paidStudents, ...unpaidStudents].filter((b) => inExportRange(b.created_at));
    const escapeHtml = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const downloadBlob = (filename: string, content: string, mime: string) => {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.rel = "noopener";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
    const openHtmlReport = (html: string) => {
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const win = window.open(url, "_blank");
      if (!win) {
        toast.error("Pop-up blocked — allow pop-ups to export PDF");
        window.location.assign(url);
        return;
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success("PDF opened — use Print → Save as PDF");
    };
    const balanceSheetHtml = (forPrint: boolean) => {
      const body = exportMonths
        .map(
          (r) => `<tr>
          <td>${escapeHtml(String(r.label || ""))}</td>
          <td>${Number(r.bookings || 0)}</td>
          <td>${Number(r.gross || 0).toFixed(2)}</td>
          <td>${Number(r.admin_charge || 0).toFixed(2)}</td>
          <td>${Number(r.net || 0).toFixed(2)}</td>
          <td>${Number(r.cashouts_paid || 0).toFixed(2)}</td>
          <td>${Number(r.opening_balance || 0).toFixed(2)}</td>
          <td>${Number(r.closing_available || r.closing_balance || 0).toFixed(2)}</td>
        </tr>`,
        )
        .join("");
      const payoutBody = exportPayouts
        .map(
          (r) => `<tr>
          <td>${escapeHtml(r.created_at ? new Date(String(r.created_at)).toLocaleString() : "")}</td>
          <td>${Number(r.amount || 0).toFixed(2)}</td>
          <td>${escapeHtml(String(r.status || ""))}</td>
          <td>${escapeHtml(r.paid_at ? new Date(String(r.paid_at)).toLocaleString() : "")}</td>
        </tr>`,
        )
        .join("");
      const payBody = exportPayments
        .map(
          (b) => `<tr>
          <td>${escapeHtml(String(b.student_name || ""))}</td>
          <td>${escapeHtml(String(b.offering || ""))}</td>
          <td>${escapeHtml(b.status === "Confirmed" ? "Paid" : "Unpaid")}</td>
          <td>${escapeHtml(b.created_at ? new Date(String(b.created_at)).toLocaleString() : "")}</td>
        </tr>`,
        )
        .join("");
      return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Tutor balance sheet</title>
<style>
body{font-family:Segoe UI,Arial,sans-serif;padding:24px;color:#111}
table{border-collapse:collapse;width:100%;margin-bottom:18px}
th,td{border:1px solid #ddd;padding:6px;text-align:left;font-size:12px}
h2,h3{margin:0 0 8px}
@media print{body{padding:0}}
</style>
</head><body>
${reportBrandHeaderHtml({ title: "Tutor balance sheet", subtitle: "Finance report" })}
<p>Currency ${escapeHtml(currency)} · Range ${escapeHtml(exportFrom)} → ${escapeHtml(exportTo)} · Generated ${new Date().toLocaleString()}</p>
<p>Wallet: Net ${currency} ${net.toFixed(2)} − Paid out ${currency} ${paidOut.toFixed(2)} − Held pending ${currency} ${pendingPayout.toFixed(2)} = Available ${currency} ${available.toFixed(2)}</p>
<h3>Monthly</h3>
<table>
<tr><th>Month</th><th>Bookings</th><th>Gross</th><th>Admin charge</th><th>Net</th><th>Cashouts paid</th><th>Opening</th><th>Closing available</th></tr>
${body || `<tr><td colspan="8">No months in range</td></tr>`}
</table>
<h3>Cashout transactions</h3>
<table>
<tr><th>Requested</th><th>Amount</th><th>Status</th><th>Paid at</th></tr>
${payoutBody || `<tr><td colspan="4">No cashouts in range</td></tr>`}
</table>
<h3>Student payments</h3>
<table>
<tr><th>Student</th><th>Class</th><th>Payment</th><th>When</th></tr>
${payBody || `<tr><td colspan="4">No payments in range</td></tr>`}
</table>
${
  forPrint
    ? `<script>window.addEventListener("load",function(){setTimeout(function(){window.focus();window.print();},400);});</script>`
    : ""
}
</body></html>`;
    };
    const exportBalanceExcel = () => {
      if (exportFrom > exportTo) {
        toast.error("From date must be before To date");
        return;
      }
      downloadBlob(
        `tutor-balance-${exportFrom}_${exportTo}.xls`,
        `\uFEFF${balanceSheetHtml(false)}`,
        "application/vnd.ms-excel;charset=utf-8",
      );
      toast.success("Balance sheet Excel exported");
    };
    const exportBalancePdf = () => {
      if (exportFrom > exportTo) {
        toast.error("From date must be before To date");
        return;
      }
      openHtmlReport(balanceSheetHtml(true));
    };
    const requestCashOut = async () => {
      const amount = Number(cashOutAmount);
      if (!Number.isFinite(amount) || amount <= 0) {
        toast.error("Enter a valid cash-out amount");
        return;
      }
      if (amount > available + 1e-6) {
        toast.error(`Max available is ${currency} ${available.toFixed(2)}`);
        return;
      }
      setCashOutBusy(true);
      try {
        const res = await fetch(`${API_BASE}/modules/ops/tutor/payout-request`, {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ amount }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const detail =
            typeof data.detail === "string" ? data.detail : data.detail?.message || "Request failed";
          throw new Error(detail);
        }
        toast.success("Cash-out requested — admin will wire and mark paid");
        setCashOutAmount("");
        await load();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Request failed");
      } finally {
        setCashOutBusy(false);
      }
    };
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold">Profit & balance sheet</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Available = net − paid out − held cashout. Admin mark paid increases Paid out.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-muted-foreground">
              From
              <input
                type="date"
                className="mt-1 block rounded-md border px-2 py-1.5 text-sm text-foreground"
                value={exportFrom}
                onChange={(e) => setExportFrom(e.target.value)}
              />
            </label>
            <label className="text-xs text-muted-foreground">
              To
              <input
                type="date"
                className="mt-1 block rounded-md border px-2 py-1.5 text-sm text-foreground"
                value={exportTo}
                onChange={(e) => setExportTo(e.target.value)}
              />
            </label>
            <Button variant="outline" onClick={exportBalanceExcel}>
              <Download className="h-4 w-4" /> Excel
            </Button>
            <Button variant="outline" onClick={exportBalancePdf}>
              <Download className="h-4 w-4" /> PDF
            </Button>
            <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </div>
        </div>
        <KpiGrid
          columns="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
          items={[
            {
              key: "gross",
              label: "Gross",
              value: `${currency} ${gross.toFixed(2)}`,
              hint: "Confirmed booking total",
              icon: Wallet,
              tone: "blue",
            },
            {
              key: "charge",
              label: "Admin charge",
              value: `${chargePct}%`,
              hint: `${currency} ${chargeAmt.toFixed(2)}`,
              icon: Percent,
              tone: "violet",
            },
            {
              key: "net",
              label: "Net earnings",
              value: `${currency} ${net.toFixed(2)}`,
              hint: "After platform cut",
              icon: CircleCheck,
              tone: "emerald",
            },
            {
              key: "paid-out",
              label: "Paid out",
              value: `${currency} ${paidOut.toFixed(2)}`,
              hint: "After admin marks paid",
              icon: Banknote,
              tone: "slate",
            },
            {
              key: "held",
              label: "Held pending",
              value: `${currency} ${pendingPayout.toFixed(2)}`,
              hint: "Cashout waiting for wire",
              icon: Banknote,
              tone: "amber",
            },
            {
              key: "available",
              label: "Available wallet",
              value: `${currency} ${available.toFixed(2)}`,
              hint: `${paidStudents.length} paid · ${unpaidStudents.length} unpaid`,
              icon: Wallet,
              tone: "emerald",
            },
          ]}
        />

        <div className="overflow-x-auto rounded-2xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
            <div className="text-sm font-semibold">Monthly balance sheet</div>
            <div className="text-xs text-muted-foreground">
              Showing last 5 · export uses {exportFrom} → {exportTo}
            </div>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Month</th>
                <th className="px-3 py-2">Bookings</th>
                <th className="px-3 py-2">Gross</th>
                <th className="px-3 py-2">Charge</th>
                <th className="px-3 py-2">Net</th>
                <th className="px-3 py-2">Cashouts paid</th>
                <th className="px-3 py-2">Opening</th>
                <th className="px-3 py-2">Closing avail</th>
              </tr>
            </thead>
            <tbody>
              {visibleMonths.map((r) => (
                <tr key={String(r.label)} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{String(r.label)}</td>
                  <td className="px-3 py-2">{String(r.bookings ?? 0)}</td>
                  <td className="px-3 py-2 tabular-nums">{Number(r.gross || 0).toFixed(2)}</td>
                  <td className="px-3 py-2 tabular-nums">{Number(r.admin_charge || 0).toFixed(2)}</td>
                  <td className="px-3 py-2 tabular-nums">{Number(r.net || 0).toFixed(2)}</td>
                  <td className="px-3 py-2 tabular-nums">{Number(r.cashouts_paid || 0).toFixed(2)}</td>
                  <td className="px-3 py-2 tabular-nums">{Number(r.opening_balance || 0).toFixed(2)}</td>
                  <td className="px-3 py-2 font-semibold tabular-nums">
                    {Number(r.closing_available ?? r.closing_balance ?? 0).toFixed(2)}
                  </td>
                </tr>
              ))}
              {!visibleMonths.length && (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                    No monthly rows yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="max-w-xl space-y-3 rounded-2xl border bg-card p-4">
          <div className="text-sm font-semibold">Request cash-out</div>
          <div className="flex flex-wrap gap-2">
            <input
              className="min-w-[10rem] flex-1 rounded-md border px-3 py-2 text-sm"
              type="number"
              min="0"
              step="0.01"
              max={available}
              placeholder={`Amount (${currency}) · max ${available.toFixed(2)}`}
              value={cashOutAmount}
              onChange={(e) => setCashOutAmount(e.target.value)}
            />
            <Button disabled={cashOutBusy || hasPendingCashout || available <= 0} onClick={() => void requestCashOut()}>
              Request
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {hasPendingCashout
              ? "You already have a pending request — wait for admin to wire it."
              : "Add bank details in Public profile first. Admin marks paid after transfer."}
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border bg-card">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <div className="text-sm font-semibold">Recent cashouts</div>
            <div className="text-xs text-muted-foreground">Last 5</div>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Requested</th>
                <th className="px-3 py-2">Amount</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {visiblePayouts.map((r) => (
                <tr key={String(r.id)} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    {r.created_at ? new Date(String(r.created_at)).toLocaleString() : "—"}
                  </td>
                  <td className="px-3 py-2">
                    {String(r.currency || currency)} {Number(r.amount || 0).toFixed(2)}
                  </td>
                  <td className="px-3 py-2">{String(r.status || "—")}</td>
                </tr>
              ))}
              {!visiblePayouts.length && (
                <tr>
                  <td colSpan={3} className="px-3 py-8 text-center text-muted-foreground">
                    No cashout transactions yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto rounded-2xl border bg-card">
          <div className="flex items-center justify-between border-b px-3 py-2">
            <div className="text-sm font-semibold">Recent student payments</div>
            <div className="text-xs text-muted-foreground">Last 5</div>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">Payment</th>
              </tr>
            </thead>
            <tbody>
              {recentPayments.map((b) => (
                <tr key={String(b.id)} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    <div className="font-medium">{String(b.student_name || "—")}</div>
                    <div className="text-xs text-muted-foreground">{String(b.parent_email || "")}</div>
                  </td>
                  <td className="px-3 py-2">{String(b.offering || "—")}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        b.status === "Confirmed"
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {b.status === "Confirmed" ? "Paid" : "Unpaid"}
                    </span>
                  </td>
                </tr>
              ))}
              {!recentPayments.length && (
                <tr>
                  <td colSpan={3} className="px-3 py-8 text-center text-muted-foreground">
                    No bookings yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">Confirmed</th>
                <th className="px-3 py-2">Amount</th>
              </tr>
            </thead>
            <tbody>
              {by.map((r) => (
                <tr key={String(r.title)} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{String(r.title)}</td>
                  <td className="px-3 py-2">{String(r.confirmed)}</td>
                  <td className="px-3 py-2">{Number(r.amount || 0).toFixed(2)}</td>
                </tr>
              ))}
              {!by.length && (
                <tr>
                  <td colSpan={3} className="px-3 py-8 text-center text-muted-foreground">
                    No confirmed bookings yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (page === "students") {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold">Students</h1>
            <p className="mt-1 text-sm text-muted-foreground">Search, open details, manage homework.</p>
          </div>
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className="w-full rounded-2xl border bg-card py-2.5 pe-3 ps-9 text-sm shadow-sm"
            placeholder="Search student, parent email, or class…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Parent</th>
                <th className="px-3 py-2">Classes</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {students.map((r) => (
                <tr key={String(r.id)} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{r.student_name}</td>
                  <td className="px-3 py-2">{r.parent_email}</td>
                  <td className="px-3 py-2">{(r.classes || [r.offering]).filter(Boolean).join(", ") || "—"}</td>
                  <td className="px-3 py-2">{r.status || "—"}</td>
                  <td className="px-3 py-2 text-end">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <TutorMessageButton email={r.parent_email} studentName={r.student_name} />
                      <Button size="sm" variant="outline" onClick={() => setSelected(r)}>
                        <Eye className="h-3.5 w-3.5" /> Open
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {!students.length && (
                <tr>
                  <td className="px-3 py-8 text-center text-muted-foreground" colSpan={5}>
                    {search ? "No students match your search." : "No students yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
          <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-4 sm:max-w-xl">
            {selected && (
              <>
                <SheetHeader className="space-y-1 text-start">
                  <SheetTitle className="text-xl">{selected.student_name}</SheetTitle>
                  <p className="text-sm text-muted-foreground">{selected.parent_email}</p>
                  <div className="pt-1">
                    <TutorMessageButton email={selected.parent_email} studentName={selected.student_name} />
                  </div>
                </SheetHeader>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: "Confirmed", value: selected.confirmed ?? 0 },
                    { label: "Pending", value: selected.pending ?? 0 },
                    { label: "Present", value: selected.present ?? 0 },
                    { label: "Homework", value: (selected.homework || []).length },
                  ].map((k) => (
                    <div key={k.label} className="rounded-2xl border bg-card p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{k.label}</div>
                      <div className="mt-0.5 text-2xl font-bold">{k.value}</div>
                    </div>
                  ))}
                </div>

                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-2 text-sm font-semibold">Classes</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(selected.classes || []).map((c) => (
                      <span key={c} className="rounded-full border bg-background px-2.5 py-0.5 text-xs font-medium">{c}</span>
                    ))}
                    {!(selected.classes || []).length && <p className="text-sm text-muted-foreground">No classes linked.</p>}
                  </div>
                </section>

                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-2 text-sm font-semibold">Attendance</h3>
                  <div className="mb-2 flex gap-3 text-xs text-muted-foreground">
                    <span>Present {selected.present ?? 0}</span>
                    <span>Absent {selected.absent ?? 0}</span>
                    <span>Late {selected.late ?? 0}</span>
                  </div>
                  <div className="max-h-36 space-y-1 overflow-y-auto">
                    {(selected.attendance || []).slice(0, 12).map((a) => (
                      <div key={String(a.id)} className="flex justify-between gap-2 rounded-lg border bg-background px-2 py-1.5 text-xs">
                        <span>{a.date ? new Date(String(a.date)).toLocaleDateString() : "—"}</span>
                        <span className="font-medium capitalize">{String(a.status)}</span>
                      </div>
                    ))}
                    {!(selected.attendance || []).length && <p className="text-sm text-muted-foreground">No attendance records.</p>}
                  </div>
                </section>

                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-2 text-sm font-semibold">Tutor notes</h3>
                  <div className="space-y-1.5">
                    {(selected.progress || []).map((p) => (
                      <div key={String(p.id)} className="rounded-lg border bg-background px-2.5 py-2 text-sm">
                        <div className="font-medium">{String(p.title)}</div>
                        {p.summary ? <p className="text-xs text-muted-foreground">{String(p.summary)}</p> : null}
                      </div>
                    ))}
                    {(selected.notes || [])
                      .filter((n) => !(selected.progress || []).some((p) => p.summary === n))
                      .map((n, i) => (
                        <div key={`n-${i}`} className="rounded-lg border bg-background px-2.5 py-2 text-sm text-muted-foreground">
                          {n}
                        </div>
                      ))}
                    {!(selected.progress || []).length && !(selected.notes || []).length && (
                      <p className="text-sm text-muted-foreground">No notes yet.</p>
                    )}
                  </div>
                </section>

                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-2 text-sm font-semibold">Homework submitted</h3>
                  <div className="space-y-1.5">
                    {(selected.homework || []).map((h) => (
                      <div key={String(h.id)} className="flex items-start justify-between gap-2 rounded-lg border bg-background px-2.5 py-2 text-sm">
                        <div className="min-w-0">
                          <div className="font-medium">{String(h.title)}</div>
                          <div className="text-xs text-muted-foreground">
                            {h.submitted_at ? new Date(String(h.submitted_at)).toLocaleString() : "—"} · {String(h.status)}
                            {h.file_name ? ` · ${String(h.file_name)}` : ""}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="shrink-0 text-destructive"
                          onClick={() =>
                            setDeleteTarget({
                              kind: "homework",
                              id: Number(h.id),
                              label: String(h.title || "this homework"),
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                    {!(selected.homework || []).length && <p className="text-sm text-muted-foreground">No homework submitted.</p>}
                  </div>
                </section>

                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-2 text-sm font-semibold">Bookings</h3>
                  <div className="space-y-1.5">
                    {(selected.bookings || []).map((b) => (
                      <div key={String(b.id)} className="flex items-start justify-between gap-2 rounded-lg border bg-background px-2.5 py-2 text-sm">
                        <div>
                          <div className="font-medium">{String(b.offering)}</div>
                          <div className="text-xs text-muted-foreground">
                            {String(b.status)} · {String(b.requested_slot || "No slot")}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="shrink-0 text-destructive"
                          onClick={() =>
                            setDeleteTarget({
                              kind: "booking",
                              id: Number(b.id),
                              label: `${String(b.offering)} booking`,
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </section>

                {(selected.meetings || []).length > 0 && (
                  <section className="rounded-2xl border bg-card p-3">
                    <h3 className="mb-2 text-sm font-semibold">Meetings</h3>
                    <div className="space-y-1.5">
                      {(selected.meetings || []).map((m) => (
                        <div key={String(m.id)} className="rounded-lg border bg-background px-2.5 py-2 text-sm">
                          <div className="font-medium">{m.starts_at ? new Date(String(m.starts_at)).toLocaleString() : "—"}</div>
                          <div className="text-xs text-muted-foreground">
                            {String(m.format || "")} · {String(m.status || "")}
                            {m.note ? ` · ${String(m.note)}` : ""}
                          </div>
                          {m.online_url ? (
                            <a className="text-xs font-semibold text-primary" href={String(m.online_url)} target="_blank" rel="noreferrer">
                              Join
                            </a>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </SheetContent>
        </Sheet>

        <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {deleteTarget?.kind === "homework" ? "homework" : "booking"}?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently remove {deleteTarget?.label}. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => void confirmDelete()}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{page === "classes" ? "My classes" : "Bookings"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {page === "classes"
              ? "Create a class, arrange students, then Go live for each session."
              : "Requests — assess or approve. Paid classes send a Madrasti payment link. The student registers after admin confirms payment."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          {page === "classes" ? (
            <Button
              onClick={() => {
                setForm(emptyForm);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Create class
            </Button>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            {page === "classes" && (
              <tr>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">Schedule</th>
                <th className="px-3 py-2">Students</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2" />
              </tr>
            )}
            {page === "bookings" && (
              <tr>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">Slot</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            )}
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={String(r.id ?? i)} className="border-b last:border-0">
                {page === "classes" && (
                  <>
                    <td className="px-3 py-2 font-medium">{String(r.title)}{r.level ? ` · ${r.level}` : ""}</td>
                    <td className="px-3 py-2">
                      <div>{String(r.schedule || "—")}</div>
                      {(r.start_time || r.end_time) && (
                        <div className="text-xs text-muted-foreground">
                          {String(r.start_time || "—")} – {String(r.end_time || "—")}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">{String(r.students ?? 0)}</td>
                    <td className="px-3 py-2">{String(r.status)}</td>
                    <td className="px-3 py-2 space-x-1 text-end">
                      <Button size="sm" disabled={goLiveBusy || String(r.status) === "Archived"} onClick={() => void goLive(Number(r.id), String(r.title || ""))}>
                        <Radio className="h-3.5 w-3.5" /> Go live
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void openClass(Number(r.id))}>
                        <Eye className="h-3.5 w-3.5" /> Open
                      </Button>
                    </td>
                  </>
                )}
                {page === "bookings" && (
                  <>
                    <td className="px-3 py-2">
                      <div className="font-medium">{String(r.student_name)}</div>
                      <div className="text-xs text-muted-foreground">{String(r.parent_email)}</div>
                    </td>
                    <td className="px-3 py-2">{String(r.offering)}</td>
                    <td className="px-3 py-2">{String(r.requested_slot || "—")}</td>
                    <td className="px-3 py-2">{String(r.status)}</td>
                    <td className="px-3 py-2 space-x-1">
                      {r.status === "Pending" && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => openAssess(r)}>
                            Assess
                          </Button>
                          <Button size="sm" onClick={() => openApprove(r)}>Approve</Button>
                          <Button size="sm" variant="ghost" onClick={() => void setBookingStatus(Number(r.id), "Cancelled").catch((e) => toast.error(String(e)))}>Cancel</Button>
                        </>
                      )}
                      {r.status === "AwaitingPayment" && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => openApprove(r)}>Resend payment link</Button>
                          <Button size="sm" variant="ghost" onClick={() => void setBookingStatus(Number(r.id), "Cancelled").catch((e) => toast.error(String(e)))}>Cancel</Button>
                        </>
                      )}
                      {r.status === "Confirmed" && (
                        <Button size="sm" variant="outline" onClick={() => openApprove(r)}>Arrange</Button>
                      )}
                    </td>
                  </>
                )}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td className="px-3 py-8 text-center text-muted-foreground" colSpan={5}>Nothing here yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Sheet open={createOpen} onOpenChange={setCreateOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>Create class</SheetTitle>
          </SheetHeader>
          <label className="text-sm font-semibold">
            Title
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Qur’an beginners" />
          </label>
          <label className="text-sm font-semibold">
            Level
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} placeholder="Beginner" />
          </label>
          <label className="text-sm font-semibold">
            Days
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.days_of_week} onChange={(e) => setForm({ ...form, days_of_week: e.target.value })} placeholder="Mon,Wed,Fri" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm font-semibold">
              Start
              <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
            </label>
            <label className="text-sm font-semibold">
              End
              <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm font-semibold">
              Price £
              <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.price_gbp} onChange={(e) => setForm({ ...form, price_gbp: e.target.value })} />
            </label>
            <label className="text-sm font-semibold">
              Capacity
              <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
            </label>
          </div>
          <label className="text-sm font-semibold">
            Notes
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button disabled={!form.title.trim()} onClick={() => void createOffering(false)}>
              Create class
            </Button>
            <Button variant="outline" disabled={!form.title.trim() || goLiveBusy} onClick={() => void createOffering(true)}>
              <Radio className="h-4 w-4" /> Create & start now
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={!!assessOpen} onOpenChange={(o) => !o && setAssessOpen(null)}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>Assessment meeting</SheetTitle>
          </SheetHeader>
          <p className="text-sm text-muted-foreground">
            {String(assessOpen?.student_name || "")} · {String(assessOpen?.parent_email || "")}
          </p>
          <p className="text-xs text-muted-foreground">
            The family gets the time and join link. You approve the class after the assessment.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm font-semibold">
              Date
              <input
                className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
                type="date"
                value={assessForm.date}
                onChange={(e) => setAssessForm({ ...assessForm, date: e.target.value })}
              />
            </label>
            <label className="text-sm font-semibold">
              Time
              <input
                className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
                type="time"
                value={assessForm.time}
                onChange={(e) => setAssessForm({ ...assessForm, time: e.target.value })}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm font-semibold">
              Duration (min)
              <input
                className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
                type="number"
                min={10}
                step={5}
                value={assessForm.duration_min}
                onChange={(e) => setAssessForm({ ...assessForm, duration_min: e.target.value })}
              />
            </label>
            <label className="text-sm font-semibold">
              Format
              <select
                className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
                value={assessForm.format}
                onChange={(e) => setAssessForm({ ...assessForm, format: e.target.value })}
              >
                <option value="online">Online</option>
                <option value="in_person">In person</option>
              </select>
            </label>
          </div>
          <label className="text-sm font-semibold">
            Note
            <input
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              value={assessForm.note}
              onChange={(e) => setAssessForm({ ...assessForm, note: e.target.value })}
            />
          </label>
          <Button disabled={assessBusy} onClick={() => void inviteAssessment()}>
            Send for parent to confirm
          </Button>
        </SheetContent>
      </Sheet>

      <Sheet open={!!approveOpen} onOpenChange={(o) => !o && setApproveOpen(null)}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>Approve into class</SheetTitle>
          </SheetHeader>
          <p className="text-sm text-muted-foreground">
            {String(approveOpen?.student_name || "")} · {String(approveOpen?.parent_email || "")}
          </p>
          <label className="text-sm font-semibold">
            Class
            <select
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              value={approveForm.offering_id}
              onChange={(e) => setApproveForm({ ...approveForm, offering_id: e.target.value })}
            >
              <option value="">Select</option>
              {classOptions.map((c) => (
                <option key={String(c.id)} value={String(c.id)}>
                  #{String(c.id)} · {String(c.title)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            Assessed level
            <input
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              value={approveForm.assessed_level}
              onChange={(e) => setApproveForm({ ...approveForm, assessed_level: e.target.value })}
              placeholder="e.g. Qaida · level 2"
            />
          </label>
          <label className="text-sm font-semibold">
            Assessment notes
            <textarea
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              rows={3}
              value={approveForm.assessment_notes}
              onChange={(e) => setApproveForm({ ...approveForm, assessment_notes: e.target.value })}
            />
          </label>
          <Button disabled={assessBusy || !approveForm.offering_id} onClick={() => void saveApprove()}>
            {String(approveOpen?.status) === "AwaitingPayment" ? "Resend payment link" : "Approve student"}
          </Button>
        </SheetContent>
      </Sheet>

      <Sheet open={!!classOpen} onOpenChange={(open) => !open && setClassOpen(null)}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-xl">
          {classOpen && (
            <>
              <SheetHeader className="space-y-1 text-start">
                <SheetTitle className="text-xl">{classOpen.title}</SheetTitle>
                <p className="text-sm text-muted-foreground">
                  Class #{classOpen.id} · {classOpen.level || "—"} · {classOpen.mode || "online"} · {classOpen.status}
                </p>
              </SheetHeader>
              <div className="flex flex-wrap gap-2">
                <Button disabled={goLiveBusy || classOpen.status === "Archived"} onClick={() => void goLive(classOpen.id, classOpen.title)}>
                  <Radio className="h-4 w-4" /> Go live
                </Button>
                {classOpen.status !== "Archived" ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setCancelReason("");
                      setCancelOpen(true);
                    }}
                  >
                    Cancel class
                  </Button>
                ) : null}
                <Button variant="outline" onClick={() => setDeleteClassOpen(true)}>
                  <Trash2 className="h-4 w-4" /> Delete / archive
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: "Students", value: classOpen.students ?? 0, icon: Users, tone: "bg-sky-50 text-sky-700" },
                  { label: "Confirmed", value: classOpen.confirmed ?? 0, icon: Users, tone: "bg-emerald-50 text-emerald-700" },
                  { label: "Start", value: classOpen.start_time || "—", icon: Clock, tone: "bg-amber-50 text-amber-800" },
                  { label: "End", value: classOpen.end_time || "—", icon: Clock, tone: "bg-violet-50 text-violet-700" },
                ].map((k) => (
                  <div key={k.label} className={`rounded-2xl border p-3 ${k.tone}`}>
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide opacity-80">
                      <k.icon className="h-3.5 w-3.5" /> {k.label}
                    </div>
                    <div className="mt-1 text-xl font-bold">{k.value}</div>
                  </div>
                ))}
              </div>

              <TutorClassEditor
                cls={classOpen}
                onChanged={async () => {
                  await openClass(classOpen.id);
                  await load().catch(() => undefined);
                }}
              />

              <TutorClassRoster
                cls={classOpen}
                classOptions={classOptions}
                onChanged={async () => {
                  await openClass(classOpen.id);
                  await load().catch(() => undefined);
                }}
              />

              <section className="rounded-2xl border bg-card p-3 space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <AlertTriangle className="h-4 w-4 text-amber-600" /> Notify this class only
                </h3>
                <p className="text-xs text-muted-foreground">
                  Email + in-app + push to parents on this class (pending & confirmed) — not other classes.
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: "cancelled", label: "Class cancelled" },
                    { id: "emergency", label: "Emergency" },
                    { id: "general", label: "General update" },
                  ].map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setNotify((n) => ({ ...n, kind: k.id }))}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                        notify.kind === k.id ? "border-primary bg-primary text-primary-foreground" : "bg-background"
                      }`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
                <input
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  placeholder="Notification title"
                  value={notify.title}
                  onChange={(e) => setNotify((n) => ({ ...n, title: e.target.value }))}
                />
                <textarea
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  rows={3}
                  placeholder="Message to parents in this class…"
                  value={notify.message}
                  onChange={(e) => setNotify((n) => ({ ...n, message: e.target.value }))}
                />
                <Button disabled={notifyBusy} onClick={() => void sendClassNotify()}>
                  <Send className="h-4 w-4" /> {notifyBusy ? "Sending…" : "Send to this class"}
                </Button>
              </section>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={cancelOpen} onOpenChange={setCancelOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>Cancel class</SheetTitle>
          </SheetHeader>
          <p className="text-sm text-muted-foreground">
            Reason is sent only to students/parents in <strong>{classOpen?.title}</strong>. Class is archived; confirmed students stay until you move or refund them.
          </p>
          <label className="text-sm font-semibold">
            Reason
            <textarea
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              rows={4}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Tutor unavailable this term — please move to Wednesday class"
            />
          </label>
          <Button disabled={cancelBusy} onClick={() => void cancelClass()}>
            Cancel & notify this class
          </Button>
        </SheetContent>
      </Sheet>

      <AlertDialog open={deleteClassOpen} onOpenChange={setDeleteClassOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete or archive class?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  <strong className="text-foreground">{classOpen?.title}</strong>
                  {classOpen?.paid_class ? " · paid class" : ""}
                </p>
                {classOpen?.delete_blockers?.length ? (
                  <ul className="list-disc space-y-1 ps-4">
                    {classOpen.delete_blockers.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                ) : (
                  <p>No enrolled blockers — you can delete permanently.</p>
                )}
                <p>Archive keeps history. Delete only when students are moved/removed (and refunded if paid).</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row">
            <AlertDialogCancel>Back</AlertDialogCancel>
            <Button variant="outline" disabled={deleteClassBusy} onClick={() => void archiveOrDeleteClass("archive")}>
              Archive
            </Button>
            <Button
              variant="destructive"
              disabled={deleteClassBusy || classOpen?.can_delete === false}
              title={classOpen?.can_delete === false ? (classOpen.delete_blockers || []).join("; ") : "Delete permanently"}
              onClick={() => void archiveOrDeleteClass("delete")}
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

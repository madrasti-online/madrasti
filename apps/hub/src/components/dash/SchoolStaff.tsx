import { useEffect, useRef, useState } from "react";
import { Ban, Camera, Eye, FileUp, ImagePlus, MailPlus, Plus, QrCode, RefreshCw, Save, Send, Snowflake, Sun, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { SchoolLocationPicker } from "@/components/site/SchoolLocationPicker";
import { postalField } from "@/lib/postal";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tt } from "@/lib/tutor-tools-api";
import { tx, useLang } from "@/lib/i18n";

type Page = "staff" | "settings" | "messages";

function headers(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

type SettingsState = {
  name: string;
  name_ar: string;
  description: string;
  description_ar: string;
  city: string;
  address: string;
  postcode: string;
  country_code: string;
  currency: string;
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
  is_trusted: boolean;
  is_listed: boolean;
  approval_status: string;
  approval_note: string;
  slug: string;
  join_code: string;
  teaching: { subject_code: string; days: string[] }[];
};

const WEEKDAYS = [
  ["mon", "Mon", "الاثنين"],
  ["tue", "Tue", "الثلاثاء"],
  ["wed", "Wed", "الأربعاء"],
  ["thu", "Thu", "الخميس"],
  ["fri", "Fri", "الجمعة"],
  ["sat", "Sat", "السبت"],
  ["sun", "Sun", "الأحد"],
] as const;

const emptySettings: SettingsState = {
  name: "",
  name_ar: "",
  description: "",
  description_ar: "",
  city: "",
  address: "",
  postcode: "",
  country_code: "GB",
  currency: "gbp",
  phone: "",
  email: "",
  website: "",
  logo_url: "",
  cover_image_url: "",
  gallery: [],
  latitude: "",
  longitude: "",
  place_id: "",
  company_registered_name: "",
  company_number: "",
  ico_number: "",
  is_trusted: false,
  is_listed: false,
  approval_status: "approved",
  approval_note: "",
  slug: "",
  join_code: "",
  teaching: [],
};

const CURRENCY_OPTIONS = [
  { code: "usd", label: "USD — US Dollar", labelAr: "USD — الدولار الأمريكي" },
  { code: "cad", label: "CAD — Canadian Dollar", labelAr: "CAD — الدولار الكندي" },
  { code: "eur", label: "EUR — Euro", labelAr: "EUR — اليورو" },
  { code: "gbp", label: "GBP — British Pound", labelAr: "GBP — الجنيه الإسترليني" },
  { code: "sek", label: "SEK — Swedish Krona", labelAr: "SEK — الكرونة السويدية" },
  { code: "nok", label: "NOK — Norwegian Krone", labelAr: "NOK — الكرونة النرويجية" },
];

type StaffDoc = { id?: string; label?: string; url?: string; filename?: string; uploaded_at?: string };

type StaffDetail = {
  membership_id: number;
  user_id: number;
  email?: string | null;
  full_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
  address?: string | null;
  country?: string | null;
  date_of_birth?: string | null;
  title?: string | null;
  notes?: string | null;
  photo_url?: string | null;
  role: string;
  is_active?: boolean | null;
  frozen?: boolean | null;
  linked_teacher_user_id?: number | null;
  linked_teacher_name?: string | null;
  assistant_tasks?: string[];
  docs?: StaffDoc[];
};

const ASSISTANT_TASK_OPTIONS = [
  { code: "attendance", label: "Attendance", labelAr: "الحضور" },
  { code: "homework", label: "Homework", labelAr: "الواجبات" },
  { code: "students", label: "Students", labelAr: "الطلاب" },
  { code: "announcements", label: "Announcements", labelAr: "الإعلانات" },
  { code: "parent_messages", label: "Parent messages", labelAr: "رسائل أولياء الأمور" },
  { code: "fees_finance", label: "Fees", labelAr: "الرسوم" },
] as const;

const emptyStaffForm = {
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  address: "",
  country: "",
  date_of_birth: "",
  title: "",
  notes: "",
  role: "teacher",
  password: "Password123!",
  send_join_qr: true,
  linked_teacher_user_id: "" as string,
  assistant_tasks: ["attendance", "homework"] as string[],
  class_group_id: "" as string,
};

function roleLabel(role: string): string {
  switch (role) {
    case "teacher":
      return tx("Teacher", "معلم");
    case "assistant":
      return tx("Assistant", "مساعد");
    case "school_manager":
      return tx("Manager", "مدير");
    case "accountant":
      return tx("Accountant", "محاسب");
    case "school_admin":
      return tx("School admin", "مدير المدرسة");
    default:
      return role.replace(/_/g, " ");
  }
}

function assistantTaskLabel(code: string): string {
  const normalized = code === "homework_check" ? "homework" : code;
  const opt = ASSISTANT_TASK_OPTIONS.find((item) => item.code === normalized);
  if (opt) return tx(opt.label, opt.labelAr);
  return code.replace(/_/g, " ");
}

function postalCopy(country: string): { label: string; placeholder: string } {
  const field = postalField(country);
  const labels: Record<string, string> = {
    "ZIP code": "الرمز البريدي",
    Postcode: "الرمز البريدي",
    Eircode: "الرمز البريدي الأيرلندي",
    "PIN code": "رمز PIN",
    "Postal code": "الرمز البريدي",
  };
  return {
    label: tx(field.label, labels[field.label] || field.label),
    placeholder: field.placeholder === "Postal code" ? tx("Postal code", "الرمز البريدي") : field.placeholder,
  };
}

function localeTag(lang: string): string | undefined {
  return lang === "ar" ? "ar" : undefined;
}

export function SchoolStaff({ page }: { page: Page }) {
  const { lang } = useLang();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [settings, setSettings] = useState<SettingsState>(emptySettings);
  const [busy, setBusy] = useState(false);
  const [staffForm, setStaffForm] = useState(emptyStaffForm);
  const [addOpen, setAddOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [detail, setDetail] = useState<StaffDetail | null>(null);
  const [pendingDocs, setPendingDocs] = useState<{ title: string; file: File }[]>([]);
  const [pendingDocTitle, setPendingDocTitle] = useState("");
  const [pendingDocFile, setPendingDocFile] = useState<File | null>(null);
  const [detailDocTitle, setDetailDocTitle] = useState("");
  const [detailDocFile, setDetailDocFile] = useState<File | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [invites, setInvites] = useState<Record<string, unknown>[]>([]);
  const [joinPreview, setJoinPreview] = useState<Record<string, unknown> | null>(null);
  const [needConfirm, setNeedConfirm] = useState(false);
  const [confMap, setConfMap] = useState<Record<string, { requires?: boolean; confirmed?: boolean; confirmed_at?: string | null; note?: string | null }>>({});
  const [msg, setMsg] = useState({
    recipient_email: "",
    subject: "",
    body: "",
    send_email: true,
    send_push: true,
  });
  const [parents, setParents] = useState<{ full_name: string; email: string }[]>([]);
  const [classOptions, setClassOptions] = useState<{ id: number; name: string }[]>([]);
  const [composeOpen, setComposeOpen] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [subjects, setSubjects] = useState<{ code: string; label: string; label_ar?: string | null }[]>([]);

  const teacherOptions = rows
    .filter((r) => String(r.role) === "teacher")
    .map((r) => ({
      user_id: Number(r.user_id),
      full_name: String(r.full_name || r.email || `${tx("Teacher", "معلم")} #${r.user_id}`),
    }));

  const load = async () => {
    if (page === "settings") {
      const res = await fetch(`${API_BASE}/modules/ops/school/settings`, { headers: headers() });
      if (!res.ok) throw new Error(tx(`Settings failed (${res.status})`, `فشل تحميل الإعدادات (${res.status})`));
      const s = (await res.json()) as Record<string, unknown>;
      setSettings({
        name: String(s.name || ""),
        name_ar: String(s.name_ar || ""),
        description: String(s.description || ""),
        description_ar: String(s.description_ar || ""),
        city: String(s.city || ""),
        address: String(s.address || ""),
        postcode: String(s.postcode || ""),
        country_code: String(s.country_code || "GB"),
        currency: String(s.currency || "gbp").toLowerCase(),
        phone: String(s.phone || ""),
        email: String(s.email || ""),
        website: String(s.website || ""),
        logo_url: String(s.logo_url || ""),
        cover_image_url: String(s.cover_image_url || ""),
        gallery: Array.isArray(s.gallery) ? (s.gallery as string[]) : [],
        latitude: s.latitude != null ? String(s.latitude) : "",
        longitude: s.longitude != null ? String(s.longitude) : "",
        place_id: String(s.place_id || ""),
        company_registered_name: String(s.company_registered_name || ""),
        company_number: String(s.company_number || ""),
        ico_number: String(s.ico_number || ""),
        is_trusted: Boolean(s.is_trusted),
        is_listed: Boolean(s.is_listed),
        approval_status: String(s.approval_status || "approved"),
        approval_note: String(s.approval_note || ""),
        slug: String(s.slug || ""),
        join_code: String(s.join_code || ""),
        teaching: Array.isArray(s.teaching) ? (s.teaching as { subject_code: string; days: string[] }[]) : [],
      });
      const catalog = await fetch(`${API_BASE}/modules/directory/teaching-options?category=subject`);
      if (catalog.ok) {
        const data = (await catalog.json()) as { options?: { subject?: { code: string; label: string; label_ar?: string | null }[] } };
        setSubjects(data.options?.subject || []);
      }
      return;
    }
    if (page === "messages") {
      const [res, pRes] = await Promise.all([
        fetch(`${API_BASE}/modules/ops/messages`, { headers: headers() }),
        fetch(`${API_BASE}/modules/ops/school/parents`, { headers: headers() }),
      ]);
      if (!res.ok) throw new Error(tx(`Messages failed (${res.status})`, `فشل تحميل الرسائل (${res.status})`));
      setRows((await res.json()) as Record<string, unknown>[]);
      void tt<Record<string, { requires?: boolean; confirmed?: boolean; confirmed_at?: string | null; note?: string | null }>>("/messages/status")
        .then(setConfMap)
        .catch(() => undefined);
      if (pRes.ok) {
        const list = (await pRes.json()) as { full_name: string; email: string }[];
        setParents(list.map((p) => ({ full_name: p.full_name, email: p.email })));
      } else {
        setParents([]);
      }
      return;
    }
    const res = await fetch(`${API_BASE}/modules/ops/school/staff`, { headers: headers() });
    if (!res.ok) throw new Error(tx(`Staff failed (${res.status})`, `فشل تحميل الطاقم (${res.status})`));
    setRows((await res.json()) as Record<string, unknown>[]);
    const inv = await fetch(`${API_BASE}/modules/academic/teacher-invites`, { headers: headers() });
    if (inv.ok) setInvites((await inv.json()) as Record<string, unknown>[]);
    const cls = await fetch(`${API_BASE}/modules/academic/classes`, { headers: headers() });
    if (cls.ok) {
      const list = (await cls.json()) as { id: number; name: string }[];
      setClassOptions(list.map((c) => ({ id: c.id, name: c.name })));
    } else {
      setClassOptions([]);
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
  }, [page]);

  const saveSettings = async () => {
    if (settings.teaching.some((row) => !row.days.length)) {
      throw new Error(tx("Choose at least one day for each subject", "اختر يومًا واحدًا على الأقل لكل مادة"));
    }
    const res = await fetch(`${API_BASE}/modules/ops/school/settings`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({
        name: settings.name,
        name_ar: settings.name_ar || null,
        description: settings.description || null,
        description_ar: settings.description_ar || null,
        city: settings.city || null,
        address: settings.address || null,
        postcode: settings.postcode || null,
        country_code: settings.country_code || null,
        currency: settings.currency || "gbp",
        phone: settings.phone || null,
        email: settings.email || null,
        website: settings.website || null,
        logo_url: settings.logo_url || null,
        cover_image_url: settings.cover_image_url || null,
        gallery: settings.gallery,
        latitude: settings.latitude ? Number(settings.latitude) : null,
        longitude: settings.longitude ? Number(settings.longitude) : null,
        place_id: settings.place_id || null,
        company_registered_name: settings.company_registered_name || null,
        company_number: settings.company_number || null,
        ico_number: settings.ico_number || null,
        teaching: settings.teaching,
      }),
    });
    if (!res.ok) throw new Error(tx("Save failed", "فشل الحفظ"));
    toast.success(tx("School settings saved", "تم حفظ إعدادات المدرسة"));
  };

  const submitApproval = async () => {
    if (!termsAccepted) throw new Error(tx("Accept the Terms & Conditions before submitting for approval", "وافق على الشروط والأحكام قبل الإرسال للموافقة"));
    await saveSettings();
    const res = await fetch(`${API_BASE}/modules/ops/school/submit-approval`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ terms_accepted: true }),
    });
    const data = (await res.json().catch(() => ({}))) as { detail?: string };
    if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : tx("Submit failed", "فشل الإرسال"));
    setSettings((prev) => ({ ...prev, approval_status: "pending", approval_note: "" }));
    toast.success(tx("Submitted for approval", "أُرسل للموافقة"));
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
        const res = await fetch(`${API_BASE}/modules/ops/school/media?kind=${kind}`, {
          method: "POST",
          headers: headers(false),
          body: fd,
        });
        if (!res.ok) throw new Error((await res.json()).detail || tx(`Upload failed (${res.status})`, `فشل الرفع (${res.status})`));
        const data = (await res.json()) as { logo_url?: string; cover_image_url?: string; gallery?: string[] };
        setSettings((s) => ({
          ...s,
          logo_url: data.logo_url || s.logo_url,
          cover_image_url: data.cover_image_url || s.cover_image_url,
          gallery: data.gallery || s.gallery,
        }));
        added += 1;
      }
      toast.success(
        kind === "cover"
          ? tx("Cover updated", "تم تحديث الغلاف")
          : kind === "logo"
            ? tx("Logo updated", "تم تحديث الشعار")
            : added === 1
              ? tx("Gallery photo added", "أُضيفت صورة إلى المعرض")
              : tx(`${added} gallery photos added`, `أُضيفت ${added} صور إلى المعرض`),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Upload failed", "فشل الرفع"));
    } finally {
      setBusy(false);
    }
  };

  const openStaff = async (userId: number) => {
    const res = await fetch(`${API_BASE}/modules/ops/school/staff/${userId}`, { headers: headers() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || tx(`Failed (${res.status})`, `فشل (${res.status})`));
    setJoinPreview(null);
    setDetail(data as StaffDetail);
  };

  const resendInvite = async (id: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/teacher-invites/${id}/resend`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx(`Resend failed (${res.status})`, `فشل إعادة الإرسال (${res.status})`));
      const code = String(data.short_code || "");
      toast.success(code ? tx(`Resent ${code}`, `أُعيد إرسال ${code}`) : tx("Resent invite", "أُعيد إرسال الدعوة"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Resend failed", "فشل إعادة الإرسال"));
    } finally {
      setBusy(false);
    }
  };

  const revokeInvite = async (id: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/teacher-invites/${id}/revoke`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx(`Revoke failed (${res.status})`, `فشل الإلغاء (${res.status})`));
      toast.success(tx("Invite revoked", "تم إلغاء الدعوة"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Revoke failed", "فشل الإلغاء"));
    } finally {
      setBusy(false);
    }
  };

  const uploadStaffDoc = async (userId: number, file: File, label = "Certificate") => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(
      `${API_BASE}/modules/ops/school/staff/${userId}/docs?label=${encodeURIComponent(label)}`,
      { method: "POST", headers: headers(false), body: fd },
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || tx("Upload failed", "فشل الرفع"));
    return data;
  };

  const uploadStaffPhoto = async (userId: number, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/modules/ops/school/staff/${userId}/photo`, {
      method: "POST",
      headers: headers(false),
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || tx("Photo upload failed", "فشل رفع الصورة"));
    return data;
  };

  const addStaff = async () => {
    if (!staffForm.first_name.trim() && !staffForm.last_name.trim()) {
      toast.error(tx("First or last name is required", "الاسم الأول أو اسم العائلة مطلوب"));
      return;
    }
    if (!staffForm.email.trim()) {
      toast.error(tx("Email is required", "البريد مطلوب"));
      return;
    }
    if (staffForm.role === "assistant" && !staffForm.linked_teacher_user_id) {
      toast.error(tx("Link a teacher for this assistant", "اربط معلمًا بهذا المساعد"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/school/staff`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          email: staffForm.email.trim(),
          first_name: staffForm.first_name.trim() || undefined,
          last_name: staffForm.last_name.trim() || undefined,
          phone: staffForm.phone.trim() || undefined,
          address: staffForm.address.trim() || undefined,
          country: staffForm.country.trim() || undefined,
          date_of_birth: staffForm.date_of_birth || undefined,
          title: staffForm.title.trim() || undefined,
          notes: staffForm.notes.trim() || undefined,
          role: staffForm.role,
          password: staffForm.password || "Password123!",
          send_join_qr: staffForm.send_join_qr,
          linked_teacher_user_id:
            staffForm.role === "assistant" && staffForm.linked_teacher_user_id
              ? Number(staffForm.linked_teacher_user_id)
              : undefined,
          assistant_tasks: staffForm.role === "assistant" ? staffForm.assistant_tasks : undefined,
          class_group_id:
            staffForm.role === "teacher" && staffForm.class_group_id
              ? Number(staffForm.class_group_id)
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Add failed", "فشلت الإضافة"));
      const userId = Number(data.user_id);
      if (pendingPhoto && userId) await uploadStaffPhoto(userId, pendingPhoto);
      for (const doc of pendingDocs) {
        if (userId) await uploadStaffDoc(userId, doc.file, doc.title || doc.file.name);
      }
      const roleEn = staffForm.role.replace(/_/g, " ");
      toast.success(tx(`${roleEn} registered`, `تم تسجيل ${roleLabel(staffForm.role)}`));
      if (data.join) {
        setJoinPreview(data.join as Record<string, unknown>);
        toast.success(tx(`Join QR sent to ${staffForm.email.trim()}`, `أُرسل رمز الانضمام إلى ${staffForm.email.trim()}`));
      }
      setStaffForm(emptyStaffForm);
      setPendingDocs([]);
      setPendingDocTitle("");
      setPendingDocFile(null);
      setPendingPhoto(null);
      setAddOpen(false);
      await load();
      if (userId) await openStaff(userId);
      if (data.join) setJoinPreview(data.join as Record<string, unknown>);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Add failed", "فشلت الإضافة"));
    } finally {
      setBusy(false);
    }
  };

  const sendJoinQr = async (userId: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/school/staff/${userId}/send-join`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ send_email: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx(`Send failed (${res.status})`, `فشل الإرسال (${res.status})`));
      setJoinPreview(data as Record<string, unknown>);
      toast.success(tx(`Join QR sent to ${String(data.email || "staff")}`, `أُرسل رمز الانضمام إلى ${String(data.email || tx("staff", "الموظف"))}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Send failed", "فشل الإرسال"));
    } finally {
      setBusy(false);
    }
  };

  const saveAssistantLink = async () => {
    if (!detail || detail.role !== "assistant") return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/school/staff/${detail.user_id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({
          linked_teacher_user_id: detail.linked_teacher_user_id || null,
          assistant_tasks: detail.assistant_tasks || [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Save failed", "فشل الحفظ"));
      setDetail(data as StaffDetail);
      toast.success(tx("Assistant link saved", "تم حفظ ارتباط المساعد"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "فشل الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  const toggleAssistantTask = (code: string, on: boolean, target: "form" | "detail") => {
    if (target === "form") {
      setStaffForm((f) => ({
        ...f,
        assistant_tasks: on
          ? Array.from(new Set([...f.assistant_tasks, code]))
          : f.assistant_tasks.filter((t) => t !== code),
      }));
      return;
    }
    setDetail((d) =>
      d
        ? {
            ...d,
            assistant_tasks: on
              ? Array.from(new Set([...(d.assistant_tasks || []), code]))
              : (d.assistant_tasks || []).filter((t) => t !== code),
          }
        : d,
    );
  };

  const freezeStaff = async (userId: number, freeze: boolean) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/school/staff/${userId}/freeze`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ freeze }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Failed", "فشل"));
      toast.success(freeze ? tx("Staff frozen", "تم تجميد الموظف") : tx("Staff unfrozen", "أُلغي تجميد الموظف"));
      await openStaff(userId);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Failed", "فشل"));
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async () => {
    if (!msg.recipient_email || !msg.subject.trim() || !msg.body.trim()) {
      throw new Error(tx("Pick a parent and write subject + message", "اختر ولي أمر واكتب الموضوع والرسالة"));
    }
    if (!msg.send_email && !msg.send_push) {
      throw new Error(tx("Choose email and/or push", "اختر البريد و/أو الإشعار"));
    }
    const res = await fetch(`${API_BASE}/modules/ops/messages`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        recipient_email: msg.recipient_email,
        subject: msg.subject.trim(),
        body: msg.body.trim(),
        send_email: msg.send_email,
        send_push: msg.send_push,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || tx("Send failed", "فشل الإرسال"));
    if (needConfirm && data.id) {
      await tt(`/messages/${data.id}/request-confirmation`, { method: "POST" }).catch(() => undefined);
    }
    setNeedConfirm(false);
    toast.success(needConfirm ? tx("Message sent — waiting for the parent to confirm", "أُرسلت الرسالة — بانتظار تأكيد ولي الأمر") : data.message || tx("Message sent", "أُرسلت الرسالة"));
    setMsg({ recipient_email: "", subject: "", body: "", send_email: true, send_push: true });
    setComposeOpen(false);
    await load();
  };

  const postal = postalCopy(settings.country_code);

  if (page === "settings") {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold">{tx("School profile", "ملف المدرسة")}</h1>
          <p className="text-sm text-muted-foreground">
            {tx("Slug", "المعرّف")}: {settings.slug || "—"} · {tx("Join code", "رمز الانضمام")}: {settings.join_code || "—"} · {tx("Top image = Cover (banner)", "الصورة العلوية = الغلاف")}
          </p>
        </div>

        <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadMedia("logo", f); e.target.value = ""; }} />
        <input ref={coverRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadMedia("cover", f); e.target.value = ""; }} />
        <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const files = Array.from(e.target.files || []); if (files.length) void uploadMedia("gallery", files); e.target.value = ""; }} />

        <section className="grid gap-3 rounded-3xl border border-[#d7ebe3] bg-[#f4faf7] p-4 md:grid-cols-2 md:p-5">
          <h2 className="text-base font-semibold md:col-span-2">{tx("School name and address", "اسم المدرسة والعنوان")}</h2>
          <label className="text-sm">{tx("Name", "الاسم")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.name} onChange={(e) => setSettings({ ...settings, name: e.target.value })} /></label>
          <label className="text-sm">{tx("Arabic name", "الاسم بالعربية")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.name_ar} onChange={(e) => setSettings({ ...settings, name_ar: e.target.value })} /></label>
          <label className="text-sm md:col-span-2">{tx("Address", "العنوان")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.address} onChange={(e) => setSettings({ ...settings, address: e.target.value })} /></label>
          <label className="text-sm">{tx("City", "المدينة")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.city} onChange={(e) => setSettings({ ...settings, city: e.target.value })} /></label>
          <label className="text-sm">{tx("Country", "الدولة")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.country_code} onChange={(e) => setSettings({ ...settings, country_code: e.target.value })} /></label>
          <label className="text-sm">{postal.label}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" placeholder={postal.placeholder} value={settings.postcode} onChange={(e) => setSettings({ ...settings, postcode: e.target.value })} /></label>
          <label className="text-sm">
            {tx("Currency", "العملة")}
            <select
              className="mt-1 w-full rounded-md border bg-white px-3 py-2"
              value={settings.currency}
              onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
            >
              {CURRENCY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {tx(c.label, c.labelAr)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">{tx("Phone", "الهاتف")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.phone} onChange={(e) => setSettings({ ...settings, phone: e.target.value })} /></label>
          <label className="text-sm">{tx("Email", "البريد")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.email} onChange={(e) => setSettings({ ...settings, email: e.target.value })} /></label>
          <label className="text-sm md:col-span-2">{tx("Website", "الموقع")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.website} onChange={(e) => setSettings({ ...settings, website: e.target.value })} /></label>
          <label className="text-sm">{tx("Latitude", "خط العرض")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" inputMode="decimal" value={settings.latitude} onChange={(e) => setSettings({ ...settings, latitude: e.target.value })} /></label>
          <label className="text-sm">{tx("Longitude", "خط الطول")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" inputMode="decimal" value={settings.longitude} onChange={(e) => setSettings({ ...settings, longitude: e.target.value })} /></label>
          <SchoolLocationPicker
            latitude={settings.latitude}
            longitude={settings.longitude}
            query={[settings.address, settings.postcode, settings.city, settings.country_code].filter(Boolean).join(", ")}
            onPick={(place) =>
              setSettings((prev) => ({
                ...prev,
                latitude: String(place.latitude),
                longitude: String(place.longitude),
                postcode: place.postcode || prev.postcode,
                city: prev.city || place.city || "",
                country_code: place.country_code || prev.country_code,
              }))
            }
          />
          <label className="text-sm md:col-span-2">{tx("Google Place ID", "معرّف مكان Google")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2 font-mono text-xs" value={settings.place_id} onChange={(e) => setSettings({ ...settings, place_id: e.target.value })} /></label>
        </section>

        <section className="grid gap-3 rounded-3xl border border-[#d9e3f2] bg-[#f4f7fc] p-4 md:grid-cols-2 md:p-5">
          <h2 className="text-base font-semibold md:col-span-2">{tx("Registered company", "الشركة المسجّلة")}</h2>
          <label className="text-sm md:col-span-2">{tx("Company registered name", "الاسم المسجّل للشركة")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.company_registered_name} onChange={(e) => setSettings({ ...settings, company_registered_name: e.target.value })} /></label>
          <label className="text-sm">{tx("Company number", "رقم الشركة")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.company_number} onChange={(e) => setSettings({ ...settings, company_number: e.target.value })} /></label>
          <label className="text-sm">{tx("ICO number", "رقم ICO")}<input className="mt-1 w-full rounded-md border bg-white px-3 py-2" value={settings.ico_number} onChange={(e) => setSettings({ ...settings, ico_number: e.target.value })} /></label>
          {settings.is_trusted ? (
            <p className="text-sm font-medium text-emerald-800 md:col-span-2">{tx("Trusted badge is on because this approved school has an ICO number.", "شارة الموثوقية مفعّلة لأن هذه المدرسة المعتمدة لديها رقم ICO.")}</p>
          ) : (
            <p className="text-sm text-muted-foreground md:col-span-2">{tx("Add an ICO number. After approval, the school shows a Trusted badge.", "أضف رقم ICO. بعد الموافقة تظهر للمدرسة شارة الموثوقية.")}</p>
          )}
        </section>

        <section className="grid gap-3 rounded-3xl border border-[#efe4d2] bg-[#fbf8f2] p-4 md:p-5">
          <h2 className="text-base font-semibold">{tx("Description", "الوصف")}</h2>
          <label className="text-sm">{tx("Description (English)", "الوصف (الإنجليزية)")}<textarea className="mt-1 w-full rounded-md border bg-white px-3 py-2" rows={4} value={settings.description} onChange={(e) => setSettings({ ...settings, description: e.target.value })} /></label>
          <label className="text-sm">{tx("Description (Arabic)", "الوصف (العربية)")}<textarea className="mt-1 w-full rounded-md border bg-white px-3 py-2" rows={4} dir="rtl" lang="ar" value={settings.description_ar} onChange={(e) => setSettings({ ...settings, description_ar: e.target.value })} /></label>
        </section>

        <section className="space-y-3 rounded-3xl border border-[#dce8df] bg-[#f4faf6] p-4 md:p-5">
          <h2 className="text-base font-semibold">{tx("What this school teaches", "ما تدرّسه هذه المدرسة")}</h2>
          {subjects.map((subject) => {
            const current = settings.teaching.find((row) => row.subject_code === subject.code);
            const on = Boolean(current);
            return (
              <div key={subject.code} className="rounded-2xl border bg-white p-3">
                <label className="flex items-center justify-between gap-3 text-sm font-medium">
                  <span>{lang === "ar" && subject.label_ar ? subject.label_ar : subject.label}</span>
                  <Switch
                    checked={on}
                    onCheckedChange={(value) =>
                      setSettings({
                        ...settings,
                        teaching: value
                          ? [...settings.teaching.filter((row) => row.subject_code !== subject.code), { subject_code: subject.code, days: [] }]
                          : settings.teaching.filter((row) => row.subject_code !== subject.code),
                      })
                    }
                  />
                </label>
                {on ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {WEEKDAYS.map(([key, label, labelAr]) => {
                      const days = current?.days || [];
                      const active = days.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`rounded-full border px-3 py-1 text-xs font-semibold ${active ? "border-primary bg-primary text-primary-foreground" : "bg-white"}`}
                          onClick={() =>
                            setSettings({
                              ...settings,
                              teaching: settings.teaching.map((row) =>
                                row.subject_code === subject.code
                                  ? { ...row, days: active ? row.days.filter((day) => day !== key) : [...row.days, key] }
                                  : row,
                              ),
                            })
                          }
                        >
                          {tx(label, labelAr)}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>

        <section className="space-y-3 rounded-3xl border border-[#e6ddf0] bg-[#f8f5fb] p-4 md:p-5">
          <h2 className="text-base font-semibold">{tx("Images", "الصور")}</h2>
          <div className="overflow-hidden rounded-2xl border bg-white">
            <div className="relative h-44 bg-gradient-to-br from-teal-800 to-slate-900 md:h-56">
              {settings.cover_image_url ? (
                <img src={settings.cover_image_url} alt="" className="h-full w-full object-cover opacity-80" />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
              <div className="absolute end-4 top-4 flex gap-2">
                <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => coverRef.current?.click()}>
                  <ImagePlus className="h-4 w-4" /> {tx("Change cover", "تغيير الغلاف")}
                </Button>
                <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => logoRef.current?.click()}>
                  <Upload className="h-4 w-4" /> {tx("Change logo", "تغيير الشعار")}
                </Button>
              </div>
              <div className="absolute bottom-4 start-4 flex items-end gap-3 text-white">
                {settings.logo_url ? (
                  <img src={settings.logo_url} alt="" className="h-14 w-14 rounded-2xl border-2 border-white/40 object-cover" />
                ) : (
                  <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/20 font-bold">
                    {(settings.name || "?").slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-xl font-bold">{settings.name || tx("School", "المدرسة")}</div>
                  <div className="text-sm opacity-90">{[settings.city, settings.country_code].filter(Boolean).join(", ")}</div>
                </div>
              </div>
            </div>
          </div>
          <Button type="button" variant="outline" disabled={busy} onClick={() => galleryRef.current?.click()}>
            <ImagePlus className="h-4 w-4" /> {tx("Add gallery photos", "إضافة صور للمعرض")}
          </Button>
          {settings.gallery.length > 0 && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {settings.gallery.map((g, i) => (
                <div key={`${g}-${i}`} className="relative overflow-hidden rounded-lg border bg-white">
                  <img src={g} alt="" className="aspect-square w-full object-cover" />
                  <button
                    type="button"
                    aria-label={tx("Remove photo", "إزالة الصورة")}
                    className="absolute end-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-xs font-bold text-white hover:bg-black"
                    onClick={() => setSettings({ ...settings, gallery: settings.gallery.filter((_, idx) => idx !== i) })}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="rounded-2xl border bg-card px-3 py-2 text-sm">
          {settings.is_listed
            ? tx("Published in the public directory", "منشورة في الدليل العام")
            : settings.approval_status === "pending"
              ? tx("Waiting for admin approval", "بانتظار موافقة الإدارة")
              : settings.approval_status === "approved"
                ? tx("Approved. Add classes and opening hours, then publish from the top of the dashboard. You can unpublish at any time.", "معتمدة. أضف الصفوف وساعات العمل، ثم انشر من أعلى لوحة التحكم. يمكنك إلغاء النشر في أي وقت.")
                : settings.approval_status === "rejected"
                  ? `${tx("Rejected", "مرفوضة")}${settings.approval_note ? `: ${settings.approval_note}` : ""}`
                  : tx("Not published. Submit this profile for approval when it is ready.", "غير منشورة. أرسل هذا الملف للموافقة عندما يكون جاهزًا.")}
        </div>
        {settings.approval_status === "draft" || settings.approval_status === "rejected" ? (
          <label className="flex items-center justify-between gap-3 rounded-2xl border bg-[#f8f5fb] px-4 py-3 text-sm">
            <span>
              {tx("I agree to the", "أوافق على")}{" "}
              <a href="/terms" className="font-semibold text-primary" target="_blank" rel="noreferrer">
                {tx("Terms & Conditions", "الشروط والأحكام")}
              </a>{" "}
              {tx("and", "و")}{" "}
              <a href="/privacy" className="font-semibold text-primary" target="_blank" rel="noreferrer">
                {tx("Privacy Policy", "سياسة الخصوصية")}
              </a>
              {tx(".", ".")}
            </span>
            <Switch checked={termsAccepted} onCheckedChange={setTermsAccepted} />
          </label>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void saveSettings().catch((e) => toast.error(String(e)))}>
            <Save className="h-4 w-4" /> {tx("Save", "حفظ")}
          </Button>
          {settings.approval_status === "draft" || settings.approval_status === "rejected" ? (
            <Button variant="outline" disabled={!termsAccepted} onClick={() => void submitApproval().catch((e) => toast.error(e instanceof Error ? e.message : String(e)))}>
              <Send className="h-4 w-4" /> {tx("Submit for approval", "إرسال للموافقة")}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{page === "staff" ? tx("Staff", "الطاقم") : tx("Messages", "الرسائل")}</h1>
        </div>
        <div className="flex items-center gap-2">
          {page === "staff" ? <GuideButton onClick={() => setGuideOpen(true)} /> : null}
          {page === "staff" ? (
            <Button
              type="button"
              onClick={() => {
                setPendingDocs([]);
                setPendingPhoto(null);
                setStaffForm(emptyStaffForm);
                setAddOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> {tx("Create staff", "إضافة موظف")}
            </Button>
          ) : null}
          {page === "messages" ? (
            <Button
              onClick={() => {
                setMsg({ recipient_email: "", subject: "", body: "", send_email: true, send_push: true });
                setComposeOpen(true);
              }}
            >
              <Send className="h-4 w-4" /> {tx("Send a message", "إرسال رسالة")}
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
          </Button>
        </div>
      </div>

      {page === "staff" ? (
        <GuideDrawer
          open={guideOpen}
          onOpenChange={setGuideOpen}
          title={tx("Staff guide", "دليل الطاقم")}
          description={tx("Register staff, send join QR, and link assistants to teachers for delegated tasks.", "سجّل الموظفين، وأرسل رمز الانضمام، واربط المساعدين بالمعلمين للمهام المفوضة.")}
        >
          <ol className="list-decimal space-y-2 ps-4 text-sm text-muted-foreground">
            <li>{tx("Click Create staff and choose role (teacher, assistant, manager, accountant, school admin).", "اضغط إضافة موظف واختر الدور (معلم، مساعد، مدير، محاسب، مدير المدرسة).")}</li>
            <li>{tx("For assistants, pick a linked teacher and toggle tasks (attendance, homework check). Teachers can use these later for delegation.", "للمساعدين، اختر المعلم المرتبط وفعّل المهام (الحضور، مراجعة الواجبات). يمكن للمعلمين استخدامها لاحقًا للتفويض.")}</li>
            <li>{tx("Enable Send join QR so the person can link their account via email / QR (same flow as teacher invite).", "فعّل إرسال رمز الانضمام ليتمكّن الشخص من ربط حسابه عبر البريد أو الرمز (نفس مسار دعوة المعلم).")}</li>
            <li>{tx("Open a staff row to resend QR, edit assistant link/tasks, add docs, or freeze login.", "افتح صف الموظف لإعادة إرسال الرمز، أو تعديل ارتباط المساعد والمهام، أو إضافة المستندات، أو تجميد الدخول.")}</li>
          </ol>
        </GuideDrawer>
      ) : null}

      {page === "staff" && (
        <>
          {invites.filter((r) => String(r.status) === "pending").length ? (
            <div className="overflow-x-auto rounded-2xl border bg-card">
              <table className="w-full min-w-[560px] text-start text-sm">
                <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">{tx("Pending invite", "دعوة معلّقة")}</th>
                    <th className="px-3 py-2">{tx("Role", "الدور")}</th>
                    <th className="px-3 py-2">{tx("Code", "الرمز")}</th>
                    <th className="px-3 py-2">{tx("Actions", "الإجراءات")}</th>
                  </tr>
                </thead>
                <tbody>
                  {invites
                    .filter((r) => String(r.status) === "pending")
                    .map((r) => (
                    <tr key={String(r.id)} className="border-b last:border-0">
                      <td className="px-3 py-2">
                        <div className="font-medium">{String(r.teacher_name || "—")}</div>
                        <div className="text-xs text-muted-foreground">{String(r.email)}</div>
                      </td>
                      <td className="px-3 py-2">{roleLabel(String(r.role || "teacher"))}</td>
                      <td className="px-3 py-2 font-mono text-xs">{String(r.short_code || "—")}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void resendInvite(Number(r.id))}>
                            <MailPlus className="h-3.5 w-3.5" /> {tx("Resend", "إعادة الإرسال")}
                          </Button>
                          <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => void revokeInvite(Number(r.id))}>
                            <Ban className="h-3.5 w-3.5" /> {tx("Revoke", "إلغاء")}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}

      {page === "messages" ? (
        <Sheet open={composeOpen} onOpenChange={setComposeOpen}>
          <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
            <SheetHeader className="text-start">
              <SheetTitle>{tx("Send a message", "إرسال رسالة")}</SheetTitle>
            </SheetHeader>
            <label className="text-sm font-medium">
              {tx("Parent", "ولي الأمر")}
              <select
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={msg.recipient_email}
                onChange={(e) => setMsg((m) => ({ ...m, recipient_email: e.target.value }))}
              >
                <option value="">{tx("Select parent…", "اختر ولي الأمر…")}</option>
                {parents.map((p) => (
                  <option key={p.email} value={p.email}>
                    {p.full_name} · {p.email}
                  </option>
                ))}
              </select>
            </label>
            <input
              className="rounded-md border px-3 py-2 text-sm"
              placeholder={tx("Subject", "الموضوع")}
              value={msg.subject}
              onChange={(e) => setMsg((m) => ({ ...m, subject: e.target.value }))}
            />
            <textarea
              className="min-h-28 rounded-md border px-3 py-2 text-sm"
              placeholder={tx("Write your message…", "اكتب رسالتك…")}
              value={msg.body}
              onChange={(e) => setMsg((m) => ({ ...m, body: e.target.value }))}
            />
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <Switch
                  checked={msg.send_email}
                  onCheckedChange={(v) => setMsg((m) => ({ ...m, send_email: v }))}
                />
                {tx("Email", "البريد")}
              </label>
              <label className="flex items-center gap-2">
                <Switch
                  checked={msg.send_push}
                  onCheckedChange={(v) => setMsg((m) => ({ ...m, send_push: v }))}
                />
                {tx("Push", "إشعار")}
              </label>
            </div>
            <label className="flex items-start justify-between gap-3 rounded-md border bg-amber-50 p-3 text-sm text-amber-950">
              <span>
                <b>{tx("Ask the parent to confirm", "اطلب من وليّ الأمر التأكيد")}</b>
                <span className="block text-xs">{tx("They get a Confirm button and you see here when they confirmed.", "يصلهم زر تأكيد، وتظهر هنا متى أكّدوا.")}</span>
              </span>
              <Switch checked={needConfirm} onCheckedChange={setNeedConfirm} />
            </label>
            <Button onClick={() => void sendMessage().catch((e) => toast.error(String(e)))}>
              <Send className="h-4 w-4" /> {tx("Send", "إرسال")}
            </Button>
          </SheetContent>
        </Sheet>
      ) : null}

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[640px] text-start text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            {page === "staff" ? (
              <tr>
                <th className="px-3 py-2">{tx("Name", "الاسم")}</th>
                <th className="px-3 py-2">{tx("Email", "البريد")}</th>
                <th className="px-3 py-2">{tx("Role", "الدور")}</th>
                <th className="px-3 py-2">{tx("Linked / tasks", "الارتباط والمهام")}</th>
                <th className="px-3 py-2">{tx("Status", "الحالة")}</th>
                <th className="px-3 py-2" />
              </tr>
            ) : (
              <tr>
                <th className="px-3 py-2">{tx("To", "إلى")}</th>
                <th className="px-3 py-2">{tx("Subject", "الموضوع")}</th>
                <th className="px-3 py-2">{tx("Message", "الرسالة")}</th>
                <th className="px-3 py-2">{tx("When", "الوقت")}</th>
                <th className="px-3 py-2">{tx("Confirmation", "التأكيد")}</th>
              </tr>
            )}
          </thead>
          <tbody>
            {page === "staff"
              ? rows.map((r) => (
                  <tr key={String(r.user_id || r.membership_id)} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {r.photo_url ? (
                          <img src={String(r.photo_url)} alt="" className="h-8 w-8 rounded-full object-cover" />
                        ) : (
                          <span className="grid h-8 w-8 place-items-center rounded-full bg-muted text-xs font-semibold">
                            {String(r.full_name || "?").slice(0, 1)}
                          </span>
                        )}
                        <div>
                          <div className="font-medium">{String(r.full_name)}</div>
                          {r.title ? <div className="text-xs text-muted-foreground">{String(r.title)}</div> : null}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">{String(r.email)}</td>
                    <td className="px-3 py-2">{roleLabel(String(r.role))}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {String(r.role) === "assistant" ? (
                        <div>
                          <div>{r.linked_teacher_name ? `${tx("Teacher", "المعلم")}: ${String(r.linked_teacher_name)}` : tx("No teacher linked", "لا يوجد معلم مرتبط")}</div>
                          {Array.isArray(r.assistant_tasks) && (r.assistant_tasks as string[]).length ? (
                            <div className="mt-0.5">{(r.assistant_tasks as string[]).map((t) => assistantTaskLabel(t)).join(" · ")}</div>
                          ) : null}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2">{r.is_active ? tx("Active", "نشط") : tx("Frozen", "مجمّد")}</td>
                    <td className="px-3 py-2 text-end">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void openStaff(Number(r.user_id)).catch((e) => toast.error(String(e)))}
                      >
                        <Eye className="h-3.5 w-3.5" /> {tx("Open", "فتح")}
                      </Button>
                    </td>
                  </tr>
                ))
              : rows.map((r) => (
                  <tr key={String(r.id)} className="border-b last:border-0">
                    <td className="px-3 py-2">{String(r.recipient_email)}</td>
                    <td className="px-3 py-2 font-medium">{String(r.subject)}</td>
                    <td className="px-3 py-2 max-w-[280px] truncate text-muted-foreground">{String(r.body || "")}</td>
                    <td className="px-3 py-2 text-xs">
                      {r.created_at ? new Date(String(r.created_at)).toLocaleString(localeTag(lang)) : "—"}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {confMap[String(r.id)]?.requires ? (
                        confMap[String(r.id)]?.confirmed ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                            {tx("Confirmed", "تم التأكيد")} {confMap[String(r.id)]?.confirmed_at ? new Date(String(confMap[String(r.id)]?.confirmed_at)).toLocaleDateString(localeTag(lang)) : ""}
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">{tx("Waiting", "بانتظار")}</span>
                        )
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
            {!rows.length && (
              <tr>
                <td className="px-3 py-8 text-center text-muted-foreground" colSpan={page === "staff" ? 6 : 5}>
                  {page === "messages" ? tx("No messages sent yet", "لم تُرسل رسائل بعد") : tx("No rows yet.", "لا توجد صفوف بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Sheet open={addOpen} onOpenChange={setAddOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-xl">
          <SheetHeader className="text-start">
            <SheetTitle>{tx("Create staff", "إضافة موظف")}</SheetTitle>
          </SheetHeader>
          <div className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
            <label className="text-sm">
              {tx("Role *", "الدور *")}
              <select
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={staffForm.role}
                onChange={(e) =>
                  setStaffForm({
                    ...staffForm,
                    role: e.target.value,
                    linked_teacher_user_id: e.target.value === "assistant" ? staffForm.linked_teacher_user_id : "",
                  })
                }
              >
                <option value="teacher">{tx("Teacher", "معلم")}</option>
                <option value="assistant">{tx("Assistant", "مساعد")}</option>
                <option value="school_manager">{tx("Manager", "مدير")}</option>
                <option value="accountant">{tx("Accountant", "محاسب")}</option>
                <option value="school_admin">{tx("School admin", "مدير المدرسة")}</option>
              </select>
            </label>
            <label className="text-sm">
              {tx("Title / job", "المسمى الوظيفي")}
              <input className="mt-1 w-full rounded-md border px-3 py-2" value={staffForm.title} onChange={(e) => setStaffForm({ ...staffForm, title: e.target.value })} />
            </label>
            {staffForm.role === "teacher" ? (
              <label className="text-sm md:col-span-2">
                {tx("Assign to class (optional)", "تعيين إلى صف (اختياري)")}
                <select
                  className="mt-1 w-full rounded-md border px-3 py-2"
                  value={staffForm.class_group_id}
                  onChange={(e) => setStaffForm({ ...staffForm, class_group_id: e.target.value })}
                >
                  <option value="">{tx("No class yet", "لا صف بعد")}</option>
                  {classOptions.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {staffForm.role === "assistant" ? (
              <>
                <label className="text-sm md:col-span-2">
                  {tx("Linked teacher *", "المعلم المرتبط *")}
                  <select
                    className="mt-1 w-full rounded-md border px-3 py-2"
                    value={staffForm.linked_teacher_user_id}
                    onChange={(e) => setStaffForm({ ...staffForm, linked_teacher_user_id: e.target.value })}
                  >
                    <option value="">{tx("Select teacher…", "اختر المعلم…")}</option>
                    {teacherOptions.map((t) => (
                      <option key={t.user_id} value={String(t.user_id)}>
                        {t.full_name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="space-y-2 rounded-xl border bg-background p-3 md:col-span-2">
                  <div className="text-sm font-semibold">{tx("Assistant tasks", "مهام المساعد")}</div>
                  {ASSISTANT_TASK_OPTIONS.map((opt) => (
                    <label key={opt.code} className="flex items-center justify-between gap-3 text-sm">
                      <span>{tx(opt.label, opt.labelAr)}</span>
                      <Switch
                        checked={staffForm.assistant_tasks.includes(opt.code)}
                        onCheckedChange={(v) => toggleAssistantTask(opt.code, v, "form")}
                      />
                    </label>
                  ))}
                </div>
              </>
            ) : null}
            <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm md:col-span-2">
              <span>{tx("Send join QR by email", "إرسال رمز الانضمام بالبريد")}</span>
              <Switch
                checked={staffForm.send_join_qr}
                onCheckedChange={(v) => setStaffForm({ ...staffForm, send_join_qr: v })}
              />
            </label>
            <label className="text-sm">
              {tx("First name *", "الاسم الأول *")}
              <input className="mt-1 w-full rounded-md border px-3 py-2" value={staffForm.first_name} onChange={(e) => setStaffForm({ ...staffForm, first_name: e.target.value })} />
            </label>
            <label className="text-sm">
              {tx("Last name *", "اسم العائلة *")}
              <input className="mt-1 w-full rounded-md border px-3 py-2" value={staffForm.last_name} onChange={(e) => setStaffForm({ ...staffForm, last_name: e.target.value })} />
            </label>
            <label className="text-sm md:col-span-2">
              {tx("Email *", "البريد *")}
              <input type="email" className="mt-1 w-full rounded-md border px-3 py-2" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} />
            </label>
            <label className="text-sm">
              {tx("Phone", "الهاتف")}
              <input className="mt-1 w-full rounded-md border px-3 py-2" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} />
            </label>
            <label className="text-sm">
              {tx("Date of birth", "تاريخ الميلاد")}
              <input type="date" className="mt-1 w-full rounded-md border px-3 py-2" value={staffForm.date_of_birth} onChange={(e) => setStaffForm({ ...staffForm, date_of_birth: e.target.value })} />
            </label>
            <label className="text-sm md:col-span-2">
              {tx("Address", "العنوان")}
              <input className="mt-1 w-full rounded-md border px-3 py-2" value={staffForm.address} onChange={(e) => setStaffForm({ ...staffForm, address: e.target.value })} />
            </label>
            <label className="text-sm">
              {tx("Country", "الدولة")}
              <input className="mt-1 w-full rounded-md border px-3 py-2" value={staffForm.country} onChange={(e) => setStaffForm({ ...staffForm, country: e.target.value })} />
            </label>
            <label className="text-sm">
              {tx("Temp password", "كلمة مرور مؤقتة")}
              <input className="mt-1 w-full rounded-md border px-3 py-2" value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} />
            </label>
            <label className="text-sm md:col-span-2">
              {tx("Notes", "ملاحظات")}
              <textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={2} value={staffForm.notes} onChange={(e) => setStaffForm({ ...staffForm, notes: e.target.value })} />
            </label>
            <div className="md:col-span-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium">
                <Camera className="h-3.5 w-3.5" />
                {pendingPhoto ? pendingPhoto.name : tx("Add photo", "إضافة صورة")}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { setPendingPhoto(e.target.files?.[0] || null); e.target.value = ""; }} />
              </label>
            </div>
            <div className="space-y-2 rounded-2xl border bg-background p-3 md:col-span-2">
              <div className="text-sm font-semibold">{tx("Documents", "المستندات")}</div>
              <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                <input
                  className="rounded-md border px-3 py-2 text-sm"
                  placeholder={tx("Document title (e.g. DBS, certificate)", "عنوان المستند (مثل شهادة)")}
                  value={pendingDocTitle}
                  onChange={(e) => setPendingDocTitle(e.target.value)}
                />
                <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2 text-xs font-medium">
                  <FileUp className="h-3.5 w-3.5" />
                  {pendingDocFile ? pendingDocFile.name.slice(0, 18) : tx("Choose file", "اختر ملفًا")}
                  <input
                    type="file"
                    accept="image/*,.pdf,.doc,.docx"
                    className="hidden"
                    onChange={(e) => {
                      setPendingDocFile(e.target.files?.[0] || null);
                      e.target.value = "";
                    }}
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!pendingDocFile}
                  onClick={() => {
                    if (!pendingDocFile) return;
                    setPendingDocs((d) => [
                      ...d,
                      { title: pendingDocTitle.trim() || pendingDocFile.name, file: pendingDocFile },
                    ]);
                    setPendingDocTitle("");
                    setPendingDocFile(null);
                  }}
                >
                  {tx("Add", "إضافة")}
                </Button>
              </div>
              {pendingDocs.length ? (
                <ul className="space-y-1.5">
                  {pendingDocs.map((d, i) => (
                    <li key={`${d.title}-${i}`} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                      <div>
                        <div className="font-medium">{d.title}</div>
                        <div className="text-xs text-muted-foreground">{d.file.name}</div>
                      </div>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setPendingDocs((list) => list.filter((_, idx) => idx !== i))}>
                        {tx("Remove", "إزالة")}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">{tx("Add a title, choose a file, then Add.", "أضف عنوانًا، واختر ملفًا، ثم اضغط إضافة.")}</p>
              )}
            </div>
          </div>
          <Button disabled={busy} onClick={() => void addStaff()}>
            <Plus className="h-4 w-4" /> {busy ? tx("Saving…", "جارٍ الحفظ…") : tx("Save staff", "حفظ الموظف")}
          </Button>
        </SheetContent>
      </Sheet>

      <Sheet open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-xl">
          {detail && (
            <>
              <SheetHeader className="text-start">
                <SheetTitle>{detail.full_name || tx("Staff", "الطاقم")}</SheetTitle>
              </SheetHeader>
              <div className="flex items-center gap-4 rounded-2xl border bg-card p-4">
                <div className="relative h-20 w-20 overflow-hidden rounded-2xl border bg-muted">
                  {detail.photo_url ? (
                    <img src={detail.photo_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full place-items-center text-xs text-muted-foreground">{tx("No photo", "لا توجد صورة")}</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-muted-foreground">{roleLabel(detail.role)} · {detail.frozen ? tx("Frozen", "مجمّد") : tx("Active", "نشط")}</div>
                  <div className="mt-1 text-sm break-all">{detail.email}</div>
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium">
                    <Camera className="h-3.5 w-3.5" /> {tx("Update photo", "تحديث الصورة")}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        void uploadStaffPhoto(detail.user_id, f)
                          .then(() => openStaff(detail.user_id))
                          .catch((err) => toast.error(String(err)));
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>

              <section className="rounded-2xl border bg-card p-3 space-y-2">
                <h3 className="text-sm font-semibold">{tx("Details", "التفاصيل")}</h3>
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <div className="rounded-xl border bg-background px-3 py-2">
                    <div className="text-xs text-muted-foreground">{tx("First name", "الاسم الأول")}</div>
                    <div className="font-medium">{detail.first_name || "—"}</div>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2">
                    <div className="text-xs text-muted-foreground">{tx("Last name", "اسم العائلة")}</div>
                    <div className="font-medium">{detail.last_name || "—"}</div>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2">
                    <div className="text-xs text-muted-foreground">{tx("Phone", "الهاتف")}</div>
                    <div className="font-medium">{detail.phone || "—"}</div>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2">
                    <div className="text-xs text-muted-foreground">{tx("DOB", "تاريخ الميلاد")}</div>
                    <div className="font-medium">{detail.date_of_birth ? new Date(detail.date_of_birth).toLocaleDateString(localeTag(lang)) : "—"}</div>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2">
                    <div className="text-xs text-muted-foreground">{tx("Country", "الدولة")}</div>
                    <div className="font-medium">{detail.country || "—"}</div>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2">
                    <div className="text-xs text-muted-foreground">{tx("Title", "المسمى")}</div>
                    <div className="font-medium">{detail.title || "—"}</div>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2 sm:col-span-2">
                    <div className="text-xs text-muted-foreground">{tx("Address", "العنوان")}</div>
                    <div className="font-medium">{detail.address || "—"}</div>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border bg-card p-3 space-y-3">
                <h3 className="text-sm font-semibold">{tx("Documents & certificates", "المستندات والشهادات")}</h3>
                <div className="space-y-2">
                  {(detail.docs || []).map((d) => (
                    <div key={d.id || d.url} className="flex items-center justify-between gap-2 rounded-xl border bg-background px-3 py-2 text-sm">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{d.label || tx("Document", "مستند")}</div>
                        <div className="text-xs text-muted-foreground truncate">{d.filename || ""}</div>
                      </div>
                      {d.url ? (
                        <a
                          href={d.url}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 rounded-full border px-3 py-1 text-xs font-semibold hover:border-primary"
                        >
                          {tx("View", "عرض")}
                        </a>
                      ) : null}
                    </div>
                  ))}
                  {!(detail.docs || []).length && <p className="text-sm text-muted-foreground">{tx("No documents yet.", "لا توجد مستندات بعد.")}</p>}
                </div>
                <div className="grid gap-2 rounded-xl border border-dashed bg-background p-3 sm:grid-cols-[1fr_auto_auto]">
                  <input
                    className="rounded-md border px-3 py-2 text-sm"
                    placeholder={tx("Title for new document", "عنوان المستند الجديد")}
                    value={detailDocTitle}
                    onChange={(e) => setDetailDocTitle(e.target.value)}
                  />
                  <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2 text-xs font-medium">
                    <FileUp className="h-3.5 w-3.5" />
                    {detailDocFile ? detailDocFile.name.slice(0, 16) : tx("File", "ملف")}
                    <input
                      type="file"
                      accept="image/*,.pdf,.doc,.docx"
                      className="hidden"
                      onChange={(e) => {
                        setDetailDocFile(e.target.files?.[0] || null);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !detailDocFile}
                    onClick={() => {
                      if (!detailDocFile) return;
                      const title = detailDocTitle.trim() || detailDocFile.name;
                      setBusy(true);
                      void uploadStaffDoc(detail.user_id, detailDocFile, title)
                        .then(() => openStaff(detail.user_id))
                        .then(() => {
                          toast.success(tx("Document uploaded", "تم رفع المستند"));
                          setDetailDocTitle("");
                          setDetailDocFile(null);
                        })
                        .catch((err) => toast.error(String(err)))
                        .finally(() => setBusy(false));
                    }}
                  >
                    {tx("Upload", "رفع")}
                  </Button>
                </div>
              </section>

              {detail.notes ? (
                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-1 text-sm font-semibold">{tx("Notes", "ملاحظات")}</h3>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap">{detail.notes}</p>
                </section>
              ) : null}

              {detail.role === "assistant" ? (
                <section className="space-y-3 rounded-2xl border bg-card p-3">
                  <h3 className="text-sm font-semibold">{tx("Assistant link", "ارتباط المساعد")}</h3>
                  <label className="block text-sm">
                    {tx("Linked teacher", "المعلم المرتبط")}
                    <select
                      className="mt-1 w-full rounded-md border px-3 py-2"
                      value={detail.linked_teacher_user_id ? String(detail.linked_teacher_user_id) : ""}
                      onChange={(e) =>
                        setDetail({
                          ...detail,
                          linked_teacher_user_id: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                    >
                      <option value="">{tx("Select teacher…", "اختر المعلم…")}</option>
                      {teacherOptions.map((t) => (
                        <option key={t.user_id} value={String(t.user_id)}>
                          {t.full_name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="space-y-2">
                    {ASSISTANT_TASK_OPTIONS.map((opt) => (
                      <label key={opt.code} className="flex items-center justify-between gap-3 text-sm">
                        <span>{tx(opt.label, opt.labelAr)}</span>
                        <Switch
                          checked={(detail.assistant_tasks || []).includes(opt.code)}
                          onCheckedChange={(v) => toggleAssistantTask(opt.code, v, "detail")}
                        />
                      </label>
                    ))}
                  </div>
                  <Button type="button" variant="outline" disabled={busy} onClick={() => void saveAssistantLink()}>
                    <Save className="h-4 w-4" /> {tx("Save assistant link", "حفظ ارتباط المساعد")}
                  </Button>
                </section>
              ) : null}

              <section className="space-y-3 rounded-2xl border bg-card p-3">
                <h3 className="text-sm font-semibold">{tx("Join QR", "رمز الانضمام")}</h3>
                <Button disabled={busy || !detail.email} onClick={() => void sendJoinQr(detail.user_id)}>
                  <Send className="h-4 w-4" /> {busy ? tx("Sending…", "جارٍ الإرسال…") : tx("Send QR to staff", "إرسال الرمز إلى الموظف")}
                </Button>
                {joinPreview ? (
                  <div className="rounded-xl border bg-background p-3 text-sm">
                    {joinPreview.qr_image_url ? (
                      <img
                        src={String(joinPreview.qr_image_url)}
                        alt={tx("Staff join QR", "رمز انضمام الموظف")}
                        className="mx-auto mb-2 h-40 w-40 rounded-lg bg-white p-2"
                      />
                    ) : (
                      <div className="mb-2 flex items-center justify-center gap-2 text-muted-foreground">
                        <QrCode className="h-5 w-5" /> {tx("QR ready", "الرمز جاهز")}
                      </div>
                    )}
                    <div className="break-all text-xs text-muted-foreground">{String(joinPreview.join_url || "")}</div>
                    <div className="mt-1 font-mono text-sm font-semibold">
                      {tx("Code", "الرمز")}: {String(joinPreview.invite_code || joinPreview.join_code || "")}
                    </div>
                  </div>
                ) : null}
              </section>

              <Button
                variant={detail.frozen ? "default" : "destructive"}
                disabled={busy}
                onClick={() => void freezeStaff(detail.user_id, !detail.frozen)}
              >
                {detail.frozen ? <Sun className="h-4 w-4" /> : <Snowflake className="h-4 w-4" />}
                {detail.frozen ? tx("Unfreeze account", "إلغاء تجميد الحساب") : tx("Freeze account", "تجميد الحساب")}
              </Button>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Ban, Camera, CheckCircle2, Eye, MailPlus, Plus, QrCode, RefreshCw, Save, Search, Send, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Page = "classes" | "students" | "attendance";

const CLASS_CARD_TONES = [
  "border-sky-200/80 bg-sky-50 hover:bg-sky-100/80",
  "border-emerald-200/80 bg-emerald-50 hover:bg-emerald-100/80",
  "border-amber-200/80 bg-amber-50 hover:bg-amber-100/80",
  "border-rose-200/80 bg-rose-50 hover:bg-rose-100/80",
  "border-violet-200/80 bg-violet-50 hover:bg-violet-100/80",
  "border-teal-200/80 bg-teal-50 hover:bg-teal-100/80",
  "border-orange-200/80 bg-orange-50 hover:bg-orange-100/80",
  "border-indigo-200/80 bg-indigo-50 hover:bg-indigo-100/80",
] as const;

type ClassRow = {
  id: number;
  name: string;
  academic_year_id?: number | null;
  year_label?: string | null;
  description?: string | null;
  teacher_name?: string | null;
  teacher_user_id?: number | null;
  assistant_name?: string | null;
  assistant_user_id?: number | null;
  room?: string | null;
  capacity?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  semester_fees?: number[];
  semester_count?: number;
  status: string;
  student_count: number;
};

type SemesterRow = {
  id: number;
  academic_year_id: number;
  name: string;
  start_date?: string | null;
  end_date?: string | null;
  sort_order: number;
};

type HolidayRow = {
  id: number;
  academic_year_id: number;
  name: string;
  start_date: string;
  end_date: string;
  notes?: string | null;
};

type AcademicYearRow = {
  id: number;
  code: string;
  label: string;
  start_date?: string | null;
  end_date?: string | null;
  is_current: boolean;
  status: string;
  semesters: SemesterRow[];
  holidays: HolidayRow[];
};

type ClassStudent = {
  student_id: number;
  id?: number;
  full_name: string;
  year_label?: string | null;
  guardian_name?: string | null;
  guardian_email?: string | null;
  photo_url?: string | null;
  status?: string;
};

type ClassDetail = ClassRow & {
  students?: ClassStudent[];
};

type StaffRow = { user_id: number; full_name: string; email: string; role: string };

type StudentRow = {
  id: number;
  full_name: string;
  first_name?: string | null;
  last_name?: string | null;
  address?: string | null;
  country?: string | null;
  year_label?: string | null;
  guardian_name?: string | null;
  guardian_email?: string | null;
  guardian_phone?: string | null;
  status: string;
  class_name?: string | null;
  attendance_rate?: string | null;
  photo_url?: string | null;
  notes?: string | null;
  date_of_birth?: string | null;
  user_id?: number | null;
  has_login?: boolean;
};

type StudentDetail = StudentRow & {
  classes?: {
    class_id: number;
    class_name: string;
    teacher_name?: string | null;
    room?: string | null;
    status: string;
  }[];
  teacher_name?: string | null;
  present?: number;
  absent?: number;
  late?: number;
  absences?: { id: number; date?: string | null; status: string; reason?: string | null; note?: string | null }[];
  last_fee?: {
    id: number;
    invoice_no?: string;
    amount?: number;
    currency?: string;
    status: string;
    paid: boolean;
    due_on?: string | null;
    paid_at?: string | null;
    description?: string;
  } | null;
  parent?: { name?: string | null; email?: string | null; phone?: string | null };
};

type AttendanceSummary = {
  class_id: number;
  class_name: string;
  present: number;
  absent: number;
  late: number;
  rate: string;
  session_date?: string | null;
  status?: string;
};

type RosterRow = { student_id: number; full_name: string };

export function SchoolOps({ page, canEdit = false }: { page: Page; canEdit?: boolean }) {
  const { lang } = useLang();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [studentQuery, setStudentQuery] = useState("");
  const [studentGrade, setStudentGrade] = useState("");
  const [studentClass, setStudentClass] = useState("");
  const [studentStatus, setStudentStatus] = useState("");
  const [studentSort, setStudentSort] = useState<"full_name" | "year_label" | "class_name" | "guardian_name" | "attendance_rate" | "status">("full_name");
  const [studentSortDir, setStudentSortDir] = useState<"asc" | "desc">("asc");
  const [parentChoices, setParentChoices] = useState<{ full_name: string; email: string; phone?: string | null }[]>([]);
  const [parentQuery, setParentQuery] = useState("");
  const [summary, setSummary] = useState<AttendanceSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [years, setYears] = useState<AcademicYearRow[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<number | null>(null);
  const [newYearCode, setNewYearCode] = useState("");
  const [holidayForm, setHolidayForm] = useState({ name: "", start_date: "", end_date: "" });
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [currency, setCurrency] = useState("GBP");
  const emptyClassForm = {
    name: "",
    year_label: "",
    description: "",
    teacher_name: "",
    teacher_user_id: "",
    assistant_user_id: "",
    room: "",
    capacity: "",
    start_date: "",
    end_date: "",
    semester_fees: [] as string[],
  };
  const [classForm, setClassForm] = useState(emptyClassForm);
  const [teachers, setTeachers] = useState<StaffRow[]>([]);
  const [assistants, setAssistants] = useState<StaffRow[]>([]);
  const [classDetail, setClassDetail] = useState<ClassDetail | null>(null);
  const [classEdit, setClassEdit] = useState({
    teacher_user_id: "",
    assistant_user_id: "",
    room: "",
    capacity: "",
    year_label: "",
    description: "",
    start_date: "",
    end_date: "",
    semester_fees: [] as string[],
  });
  const [classGuideOpen, setClassGuideOpen] = useState(false);
  const emptyStudentForm = {
    first_name: "",
    last_name: "",
    address: "",
    country: "",
    year_label: "",
    guardian_name: "",
    guardian_email: "",
    guardian_phone: "",
    class_group_id: "",
    date_of_birth: "",
    notes: "",
    send_join_qr: true,
  };
  const [studentForm, setStudentForm] = useState(emptyStudentForm);
  const [studentEdit, setStudentEdit] = useState({
    first_name: "",
    last_name: "",
    date_of_birth: "",
    year_label: "",
    address: "",
    country: "",
    notes: "",
    guardian_name: "",
    guardian_phone: "",
    guardian_email: "",
  });
  const [addOpen, setAddOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [absencesOpen, setAbsencesOpen] = useState(false);
  const [joinPreview, setJoinPreview] = useState<Record<string, unknown> | null>(null);
  const [studentLoginEmail, setStudentLoginEmail] = useState("");
  const [studentLoginPreview, setStudentLoginPreview] = useState<Record<string, unknown> | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [pendingPhotoPreview, setPendingPhotoPreview] = useState<string | null>(null);
  const [takeClassId, setTakeClassId] = useState("");
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [marks, setMarks] = useState<Record<number, "present" | "absent" | "late">>({});
  const [markNotes, setMarkNotes] = useState<Record<number, string>>({});
  const [attendanceGuideOpen, setAttendanceGuideOpen] = useState(false);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const authOnly = (): HeadersInit => {
    const h: Record<string, string> = {};
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const selectedYear = useMemo(
    () => years.find((y) => y.id === selectedYearId) || null,
    [years, selectedYearId],
  );

  const yearSemesters = selectedYear?.semesters || [];

  const money = (amount: number | null | undefined) => {
    if (amount == null || Number.isNaN(Number(amount))) return "—";
    return `${currency} ${Number(amount).toFixed(2)}`;
  };

  const feesForClass = (c: ClassRow) => {
    const fees = c.semester_fees || [];
    return yearSemesters.map((sem, i) => ({
      name: sem.name,
      amount: fees[i] != null ? Number(fees[i]) : null,
    }));
  };

  const blankFeeInputs = (count: number, existing?: Array<number | string | null | undefined>) =>
    Array.from({ length: Math.max(count, 0) }, (_, i) =>
      existing?.[i] != null && existing[i] !== "" ? String(existing[i]) : "",
    );

  const loadYears = async () => {
    const yRes = await fetch(`${API_BASE}/modules/academic/academic-years`, { headers: headers() });
    if (!yRes.ok) throw new Error(`Years failed (${yRes.status})`);
    const yList = (await yRes.json()) as AcademicYearRow[];
    setYears(yList);
    setSelectedYearId((prev) => {
      if (prev && yList.some((y) => y.id === prev)) return prev;
      const current = yList.find((y) => y.is_current);
      return current?.id ?? yList[0]?.id ?? null;
    });
    return yList;
  };

  const load = async (yearId?: number | null) => {
    const activeYearId = yearId === undefined ? selectedYearId : yearId;
    const classUrl =
      activeYearId != null
        ? `${API_BASE}/modules/academic/classes?academic_year_id=${activeYearId}&include_unassigned=true`
        : `${API_BASE}/modules/academic/classes`;
    const [cRes, sRes, aRes, staffRes, settingsRes] = await Promise.all([
      fetch(classUrl, { headers: headers() }),
      fetch(`${API_BASE}/modules/academic/students`, { headers: headers() }),
      fetch(`${API_BASE}/modules/academic/attendance/summary`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/school/staff`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/school/settings`, { headers: headers() }),
    ]);
    if (!cRes.ok) throw new Error(`Classes failed (${cRes.status}) — sign in as school staff`);
    if (!sRes.ok) throw new Error(`Students failed (${sRes.status})`);
    if (!aRes.ok) throw new Error(`Attendance failed (${aRes.status})`);
    const cList = (await cRes.json()) as ClassRow[];
    setClasses(cList);
    setStudents((await sRes.json()) as StudentRow[]);
    const aList = (await aRes.json()) as AttendanceSummary[];
    const classIds = new Set(cList.map((c) => c.id));
    setSummary(activeYearId != null ? aList.filter((a) => classIds.has(a.class_id)) : aList);
    if (staffRes.ok) {
      const staff = (await staffRes.json()) as StaffRow[];
      setTeachers(staff.filter((s) => s.role === "teacher" && s.user_id));
      setAssistants(staff.filter((s) => s.role === "assistant" && s.user_id));
    }
    if (settingsRes.ok) {
      const settings = (await settingsRes.json()) as { currency?: string };
      setCurrency(String(settings.currency || "GBP").toUpperCase());
    }
    if (!takeClassId && cList[0]) setTakeClassId(String(cList[0].id));
    else if (takeClassId && !cList.some((c) => String(c.id) === takeClassId) && cList[0]) {
      setTakeClassId(String(cList[0].id));
    }
  };

  const refresh = async () => {
    try {
      const yList = await loadYears();
      const current = yList.find((y) => y.is_current);
      const yid = selectedYearId && yList.some((y) => y.id === selectedYearId)
        ? selectedYearId
        : current?.id ?? yList[0]?.id ?? null;
      await load(yid);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Load failed");
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  useEffect(() => {
    if (page !== "students" || !canEdit) return;
    void fetch(`${API_BASE}/modules/ops/school/parents`, { headers: headers() })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { full_name: string; email: string; phone?: string | null }[];
        setParentChoices(data);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, canEdit]);

  useEffect(() => {
    if (selectedYearId == null) return;
    void (async () => {
      try {
        await load(selectedYearId);
        const y = years.find((row) => row.id === selectedYearId);
        if (y) {
          setClassForm((f) => ({
            ...f,
            start_date: f.start_date || y.start_date || "",
            end_date: f.end_date || y.end_date || "",
            year_label: f.year_label || y.label || "",
            semester_fees: blankFeeInputs(y.semesters.length, f.semester_fees),
          }));
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Load failed");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYearId]);

  useEffect(() => {
    if (!takeClassId) return;
    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/modules/academic/classes/${takeClassId}/roster`, {
          headers: headers(),
        });
        if (!res.ok) return;
        const rows = (await res.json()) as RosterRow[];
        setRoster(rows);
        setMarks(Object.fromEntries(rows.map((r) => [r.student_id, "present" as const])));
        setMarkNotes({});
      } catch {
        /* ignore */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [takeClassId]);

  const studentGrades = useMemo(
    () => [...new Set(students.map((s) => (s.year_label || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [students],
  );
  const studentClasses = useMemo(
    () => [...new Set(students.map((s) => (s.class_name || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [students],
  );
  const visibleStudents = useMemo(() => {
    const term = studentQuery.trim().toLowerCase();
    const filtered = students.filter((s) => {
      if (studentGrade && (s.year_label || "") !== studentGrade) return false;
      if (studentClass && (s.class_name || "") !== studentClass) return false;
      if (studentStatus && (s.status || "") !== studentStatus) return false;
      if (!term) return true;
      return [s.full_name, s.year_label, s.class_name, s.guardian_name, s.guardian_email, s.guardian_phone].some((v) =>
        (v || "").toLowerCase().includes(term),
      );
    });
    const dir = studentSortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => String(a[studentSort] || "").localeCompare(String(b[studentSort] || ""), undefined, { sensitivity: "base" }) * dir);
  }, [students, studentQuery, studentGrade, studentClass, studentStatus, studentSort, studentSortDir]);

  const parentMatches = useMemo(() => {
    const term = parentQuery.trim().toLowerCase();
    if (!term) return [];
    return parentChoices
      .filter((p) => [p.full_name, p.email, p.phone].some((v) => (v || "").toLowerCase().includes(term)))
      .slice(0, 8);
  }, [parentChoices, parentQuery]);

  const toggleStudentSort = (key: typeof studentSort) => {
    if (studentSort === key) setStudentSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setStudentSort(key);
      setStudentSortDir("asc");
    }
  };

  const title = useMemo(() => {
    if (page === "classes") return tx("Classes", "الصفوف");
    if (page === "students") return tx("Students", "الطلاب");
    return tx("Attendance", "الحضور");
  }, [page, lang]);

  const openClass = async (classId: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/academic/classes/${classId}`, { headers: headers() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      const detail = data as ClassDetail;
      setClassDetail(detail);
      setClassEdit({
        teacher_user_id: detail.teacher_user_id ? String(detail.teacher_user_id) : "",
        assistant_user_id: detail.assistant_user_id ? String(detail.assistant_user_id) : "",
        room: detail.room || "",
        capacity: detail.capacity != null ? String(detail.capacity) : "",
        year_label: detail.year_label || "",
        description: detail.description || "",
        start_date: detail.start_date || "",
        end_date: detail.end_date || "",
        semester_fees: blankFeeInputs(yearSemesters.length || detail.semester_fees?.length || 0, detail.semester_fees),
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Load failed");
    }
  };

  const saveClassAssignment = async () => {
    if (!classDetail) return;
    if (!classEdit.teacher_user_id) {
      toast.error(tx("Assign a teacher from the school staff list", "عيّن معلمًا من قائمة طاقم المدرسة"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/classes/${classDetail.id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({
          year_label: classEdit.year_label.trim() || null,
          academic_year_id: selectedYearId,
          description: classEdit.description.trim() || null,
          start_date: classEdit.start_date || null,
          end_date: classEdit.end_date || null,
          semester_fees: classEdit.semester_fees.map((v) => (v.trim() === "" ? 0 : Number(v))),
          teacher_user_id: classEdit.teacher_user_id ? Number(classEdit.teacher_user_id) : null,
          teacher_name: classEdit.teacher_user_id
            ? teachers.find((t) => String(t.user_id) === classEdit.teacher_user_id)?.full_name || null
            : null,
          assistant_user_id: classEdit.assistant_user_id ? Number(classEdit.assistant_user_id) : null,
          assistant_name: classEdit.assistant_user_id
            ? assistants.find((a) => String(a.user_id) === classEdit.assistant_user_id)?.full_name || null
            : null,
          room: classEdit.room.trim() || null,
          capacity: classEdit.capacity ? Number(classEdit.capacity) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(tx("Class updated", "تم تحديث الصف"));
      await load(selectedYearId);
      await openClass(classDetail.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const createClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classForm.teacher_user_id) {
      toast.error(tx("Assign a teacher from the school staff list", "عيّن معلمًا من قائمة طاقم المدرسة"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/classes`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          name: classForm.name.trim(),
          academic_year_id: selectedYearId,
          year_label: classForm.year_label.trim() || selectedYear?.label || undefined,
          description: classForm.description.trim() || undefined,
          start_date: classForm.start_date || selectedYear?.start_date || undefined,
          end_date: classForm.end_date || selectedYear?.end_date || undefined,
          semester_fees: classForm.semester_fees.map((v) => (v.trim() === "" ? 0 : Number(v))),
          teacher_user_id: classForm.teacher_user_id ? Number(classForm.teacher_user_id) : null,
          teacher_name:
            teachers.find((t) => String(t.user_id) === classForm.teacher_user_id)?.full_name ||
            undefined,
          assistant_user_id: classForm.assistant_user_id ? Number(classForm.assistant_user_id) : null,
          assistant_name: classForm.assistant_user_id
            ? assistants.find((a) => String(a.user_id) === classForm.assistant_user_id)?.full_name || undefined
            : undefined,
          room: classForm.room.trim() || undefined,
          capacity: classForm.capacity ? Number(classForm.capacity) : undefined,
          status: "Active",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(`Created ${data.name}`);
      setClassForm({
        ...emptyClassForm,
        start_date: selectedYear?.start_date || "",
        end_date: selectedYear?.end_date || "",
        year_label: selectedYear?.label || "",
        semester_fees: blankFeeInputs(yearSemesters.length),
      });
      await load(selectedYearId);
      if (data.id) await openClass(Number(data.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const openStudent = async (id: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/academic/students/${id}`, { headers: headers() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      const next = data as StudentDetail;
      setDetail(next);
      setStudentEdit({
        first_name: next.first_name || "",
        last_name: next.last_name || "",
        date_of_birth: next.date_of_birth || "",
        year_label: next.year_label || "",
        address: next.address || "",
        country: next.country || "",
        notes: next.notes || "",
        guardian_name: next.parent?.name || next.guardian_name || "",
        guardian_phone: next.parent?.phone || next.guardian_phone || "",
        guardian_email: next.parent?.email || next.guardian_email || "",
      });
      setJoinPreview(null);
      setParentQuery("");
      setStudentLoginPreview(null);
      setStudentLoginEmail("");
      setAbsencesOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Load failed");
    }
  };

  const saveStudent = async () => {
    if (!detail) return;
    if (!studentEdit.first_name.trim() && !studentEdit.last_name.trim()) {
      toast.error(tx("First or last name is required", "الاسم الأول أو اسم العائلة مطلوب"));
      return;
    }
    if (!studentEdit.guardian_email.trim()) {
      toast.error(tx("Parent email is required", "بريد ولي الأمر مطلوب"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/students/${detail.id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({
          first_name: studentEdit.first_name.trim(),
          last_name: studentEdit.last_name.trim(),
          full_name: `${studentEdit.first_name.trim()} ${studentEdit.last_name.trim()}`.trim(),
          date_of_birth: studentEdit.date_of_birth || null,
          year_label: studentEdit.year_label.trim() || null,
          address: studentEdit.address.trim() || null,
          country: studentEdit.country.trim() || null,
          notes: studentEdit.notes.trim() || null,
          guardian_name: studentEdit.guardian_name.trim() || null,
          guardian_phone: studentEdit.guardian_phone.trim() || null,
          guardian_email: studentEdit.guardian_email.trim(),
          status: detail.status || "Active",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const detailMsg = typeof data.detail === "string"
          ? data.detail
          : Array.isArray(data.detail) && typeof data.detail[0]?.msg === "string"
            ? data.detail[0].msg
            : tx("Save failed", "فشل الحفظ");
        throw new Error(detailMsg);
      }
      toast.success(tx("Student saved", "تم حفظ الطالب"));
      await openStudent(detail.id);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tx("Save failed", "فشل الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  const createStudent = async () => {
    if (!studentForm.first_name.trim() && !studentForm.last_name.trim()) {
      toast.error(tx("First or last name is required", "الاسم الأول أو اسم العائلة مطلوب"));
      return;
    }
    if (!studentForm.guardian_email.trim()) {
      toast.error(tx("Parent email is required to send the join QR", "بريد ولي الأمر مطلوب لإرسال رمز الانضمام"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/students`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          first_name: studentForm.first_name.trim() || undefined,
          last_name: studentForm.last_name.trim() || undefined,
          address: studentForm.address.trim() || undefined,
          country: studentForm.country.trim() || undefined,
          year_label: studentForm.year_label.trim() || undefined,
          guardian_name: studentForm.guardian_name.trim() || undefined,
          guardian_email: studentForm.guardian_email.trim() || undefined,
          guardian_phone: studentForm.guardian_phone.trim() || undefined,
          class_group_id: studentForm.class_group_id ? Number(studentForm.class_group_id) : undefined,
          date_of_birth: studentForm.date_of_birth || undefined,
          notes: studentForm.notes.trim() || undefined,
          status: "Active",
          send_join_qr: studentForm.send_join_qr,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(
        data.join
          ? `Added ${data.full_name} · join QR emailed to parent`
          : `Added ${data.full_name}`,
      );
      if (data.join) setJoinPreview(data.join as Record<string, unknown>);
      const createdId = data.id ? Number(data.id) : null;
      const photoFile = pendingPhoto;
      setStudentForm(emptyStudentForm);
      setPendingPhoto(null);
      setPendingPhotoPreview(null);
      setAddOpen(false);
      if (createdId && photoFile) {
        await uploadStudentPhoto(createdId, photoFile);
      }
      await load();
      if (createdId) await openStudent(createdId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const uploadStudentPhoto = async (studentId: number, file: File) => {
    setPhotoBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${API_BASE}/modules/academic/students/${studentId}/photo`, {
        method: "POST",
        headers: authOnly(),
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Upload failed (${res.status})`);
      toast.success(tx("Photo updated", "تم تحديث الصورة"));
      await openStudent(studentId);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setPhotoBusy(false);
    }
  };

  const sendStudentLogin = async (studentId: number) => {
    const email = studentLoginEmail.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      toast.error(tx("Enter the student email for their login", "أدخل بريد الطالب لحساب الدخول"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/student-invites`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: studentId, email, send_email: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Invite failed (${res.status})`);
      setStudentLoginPreview(data as Record<string, unknown>);
      toast.success(tx("Student login invite sent", "تم إرسال دعوة دخول الطالب"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Invite failed");
    } finally {
      setBusy(false);
    }
  };

  const resendStudentLogin = async () => {
    const id = Number(studentLoginPreview?.id);
    if (!id) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/student-invites/${id}/resend`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Resend failed (${res.status})`);
      setStudentLoginPreview((prev) => ({ ...(prev || {}), ...data, id }));
      toast.success(`Resent ${data.short_code || "invite"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Resend failed");
    } finally {
      setBusy(false);
    }
  };

  const revokeStudentLogin = async () => {
    const id = Number(studentLoginPreview?.id);
    if (!id) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/student-invites/${id}/revoke`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Revoke failed (${res.status})`);
      setStudentLoginPreview(null);
      toast.success(tx("Invite revoked", "تم إلغاء الدعوة"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Revoke failed");
    } finally {
      setBusy(false);
    }
  };

  const sendJoinQr = async (studentId: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/students/${studentId}/send-join`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ send_email: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Send failed (${res.status})`);
      setJoinPreview(data as Record<string, unknown>);
      toast.success(`Join QR sent to ${String(data.email || "parent")}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Send failed");
    } finally {
      setBusy(false);
    }
  };

  const takeAttendance = async () => {
    if (!takeClassId) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/attendance/take`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          class_group_id: Number(takeClassId),
          marks: roster.map((r) => ({
            student_id: r.student_id,
            status: marks[r.student_id] || "present",
            note: (markNotes[r.student_id] || "").trim() || undefined,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(data.message || "Attendance saved");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const attendanceCounts = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    for (const r of roster) {
      const s = marks[r.student_id] || "present";
      if (s === "late") late += 1;
      else if (s === "absent") absent += 1;
      else present += 1;
    }
    return { present, late, absent, total: roster.length };
  }, [roster, marks]);

  const setMarkStatus = (studentId: number, status: "present" | "absent" | "late") => {
    setMarks((m) => ({ ...m, [studentId]: status }));
    if (status === "present") {
      setMarkNotes((n) => {
        const next = { ...n };
        delete next[studentId];
        return next;
      });
    }
  };

  const markAllPresent = () => {
    setMarks(Object.fromEntries(roster.map((r) => [r.student_id, "present" as const])));
    setMarkNotes({});
  };

  const createAcademicYear = async () => {
    const code = newYearCode.trim();
    if (!code) {
      toast.error(tx("Enter a year code e.g. 2027", "أدخل رمز السنة مثل 2027"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/academic-years`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ code, is_current: false, with_default_semesters: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(`Opened year ${data.label}`);
      setNewYearCode("");
      await loadYears();
      setSelectedYearId(Number(data.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create year failed");
    } finally {
      setBusy(false);
    }
  };

  const setCurrentYear = async (yearId: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/academic-years/${yearId}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ is_current: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(`${data.label} is now current`);
      await loadYears();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };

  const saveSemester = async (semester: SemesterRow, patch: Partial<SemesterRow>) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/semesters/${semester.id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(`${data.name} saved`);
      await loadYears();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const addHoliday = async () => {
    if (!selectedYearId) return;
    if (!holidayForm.name.trim() || !holidayForm.start_date || !holidayForm.end_date) {
      toast.error(tx("Holiday name and dates required", "اسم الإجازة والتواريخ مطلوبة"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/academic-years/${selectedYearId}/holidays`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          name: holidayForm.name.trim(),
          start_date: holidayForm.start_date,
          end_date: holidayForm.end_date,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(`Added ${data.name}`);
      setHolidayForm({ name: "", start_date: "", end_date: "" });
      await loadYears();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Add holiday failed");
    } finally {
      setBusy(false);
    }
  };

  const removeHoliday = async (holidayId: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/holidays/${holidayId}`, {
        method: "DELETE",
        headers: headers(),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { detail?: string }).detail || `Failed (${res.status})`);
      }
      toast.success(tx("Holiday removed", "تم حذف الإجازة"));
      await loadYears();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{title}</h1>
        </div>
        <div className="flex items-center gap-2">
          {page === "students" ? <GuideButton onClick={() => setGuideOpen(true)} /> : null}
          {page === "classes" ? <GuideButton onClick={() => setClassGuideOpen(true)} /> : null}
          {page === "attendance" ? <GuideButton onClick={() => setAttendanceGuideOpen(true)} /> : null}
          <Button variant="outline" onClick={() => void refresh()}>
            <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
          </Button>
        </div>
      </div>

      {page === "students" ? (
        <GuideDrawer
          open={guideOpen}
          onOpenChange={setGuideOpen}
          title={tx("Students guide", "دليل الطلاب")}
          description={tx("Add pupils, attach parent contact, and invite parents with a join QR.", "أضف الطلاب، واربط ولي الأمر، وادعُ أولياء الأمور برمز الانضمام.")}
        >
          <ol className="list-decimal space-y-2 ps-4 text-sm text-muted-foreground">
            <li>{tx("Click Add student and fill student and parent name and email.", "اضغط إضافة طالب وأدخل اسم الطالب وولي الأمر والبريد.")}</li>
            <li>{tx("Parent email must match the email they use to sign in.", "يجب أن يطابق بريد ولي الأمر البريد الذي يسجّل به الدخول.")}</li>
            <li>{tx("Leave Email join QR on to send the school join link when you save.", "اترك إرسال رمز الانضمام مفعّلاً ليصل الرابط عند الحفظ.")}</li>
            <li>{tx("Search, sort, and filter by grade, class, or status.", "ابحث ورتّب وصفِّ حسب الصف أو الفصل أو الحالة.")}</li>
            <li>{tx("Use Open on a row for the full student record. Search for a parent to connect the student.", "استخدم فتح في الصف لعرض ملف الطالب كاملاً. ابحث عن ولي أمر لربط الطالب.")}</li>
          </ol>
        </GuideDrawer>
      ) : null}

      {page === "classes" ? (
        <>
          <GuideDrawer
            open={classGuideOpen}
            onOpenChange={setClassGuideOpen}
            title={tx("Classes guide", "دليل الصفوف")}
            description={tx("Pick an academic year, set semesters and holidays, then create classes.", "اختر السنة الدراسية، وحدّد الفصول والإجازات، ثم أنشئ الصفوف.")}
          >
            <ol className="list-decimal space-y-2 ps-4 text-sm text-muted-foreground">
              <li>{tx("Pick a year, then open School holidays to edit semesters and holidays.", "اختر السنة ثم افتح إجازات المدرسة لتعديل الفصول والإجازات.")}</li>
              <li>{tx("Each class card shows the semester count and fee. Click to open details.", "تعرض بطاقة الصف عدد الفصول والرسوم. اضغط لفتح التفاصيل.")}</li>
              <li>{tx("Use Add class for the name, dates, teacher, and semester fees.", "استخدم إضافة صف للاسم والتواريخ والمعلم ورسوم الفصل.")}</li>
              <li>{tx("Open an older year anytime to review that year’s classes.", "افتح سنة سابقة في أي وقت لمراجعة صفوفها.")}</li>
            </ol>
          </GuideDrawer>

          <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3">
            {years.map((y) => (
              <Button
                key={y.id}
                size="sm"
                variant={selectedYearId === y.id ? "default" : "outline"}
                onClick={() => setSelectedYearId(y.id)}
              >
                {y.label}
                {y.is_current ? tx(" · current", " · الحالية") : ""}
              </Button>
            ))}
            <div className="ms-auto flex flex-wrap items-center gap-2">
              <input
                className="w-28 rounded-md border bg-background px-3 py-2 text-sm"
                placeholder="2027"
                value={newYearCode}
                onChange={(e) => setNewYearCode(e.target.value)}
              />
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void createAcademicYear()}>
                <Plus className="h-3.5 w-3.5" /> {tx("Open year", "فتح سنة")}
              </Button>
              {selectedYear && !selectedYear.is_current ? (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void setCurrentYear(selectedYear.id)}>
                  {tx("Set current", "تعيين كحالية")}
                </Button>
              ) : null}
            </div>
          </div>

          {selectedYear ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3">
                <div>
                  <h2 className="text-base font-semibold">{tx("School holidays", "إجازات المدرسة")} · {selectedYear.label}</h2>
                  <p className="text-xs text-muted-foreground">
                    {selectedYear.semesters.length} {tx("semesters", "فصول")} · {selectedYear.holidays.length} {tx("holidays", "إجازات")}
                    {selectedYear.start_date || selectedYear.end_date
                      ? ` · ${[selectedYear.start_date, selectedYear.end_date].filter(Boolean).join(" → ")}`
                      : ""}
                  </p>
                </div>
                <Button size="sm" onClick={() => setHolidaysOpen(true)}>
                  {tx("Open", "فتح")}
                </Button>
              </div>

              <Sheet open={holidaysOpen} onOpenChange={setHolidaysOpen}>
                <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-lg">
                  <SheetHeader className="text-start">
                    <SheetTitle>{tx("School holidays", "إجازات المدرسة")} · {selectedYear.label}</SheetTitle>
                  </SheetHeader>
                  <p className="text-sm text-muted-foreground">
                    {tx("Set semester dates and school holidays for this year.", "حدّد تواريخ الفصول وإجازات المدرسة لهذه السنة.")}
                  </p>

                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold">{tx("Semesters", "الفصول الدراسية")}</h3>
                    <div className="space-y-2">
                      {selectedYear.semesters.map((sem) => (
                        <div key={sem.id} className="rounded-2xl border bg-muted/20 p-3">
                          <div className="text-sm font-medium">{sem.name}</div>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            <label className="text-xs text-muted-foreground">
                              {tx("Start", "البداية")}
                              <input
                                type="date"
                                className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm text-foreground"
                                defaultValue={sem.start_date || ""}
                                onBlur={(e) => {
                                  if (e.target.value !== (sem.start_date || "")) {
                                    void saveSemester(sem, { start_date: e.target.value || null });
                                  }
                                }}
                              />
                            </label>
                            <label className="text-xs text-muted-foreground">
                              {tx("End", "النهاية")}
                              <input
                                type="date"
                                className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm text-foreground"
                                defaultValue={sem.end_date || ""}
                                onBlur={(e) => {
                                  if (e.target.value !== (sem.end_date || "")) {
                                    void saveSemester(sem, { end_date: e.target.value || null });
                                  }
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                      {selectedYear.semesters.length === 0 ? (
                        <p className="text-sm text-muted-foreground">{tx("No semesters yet", "لا توجد فصول بعد")}</p>
                      ) : null}
                    </div>
                  </section>

                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold">{tx("Holidays", "الإجازات")}</h3>
                    <div className="space-y-2">
                      {selectedYear.holidays.map((h) => (
                        <div
                          key={h.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-background px-3 py-2 text-sm"
                        >
                          <div>
                            <div className="font-medium">{h.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {h.start_date} → {h.end_date}
                            </div>
                          </div>
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => void removeHoliday(h.id)}>
                            {tx("Remove", "حذف")}
                          </Button>
                        </div>
                      ))}
                      {selectedYear.holidays.length === 0 ? (
                        <p className="text-sm text-muted-foreground">{tx("No holidays yet", "لا توجد إجازات بعد")}</p>
                      ) : null}
                    </div>
                    <div className="grid gap-2">
                      <input
                        className="rounded-md border bg-background px-3 py-2 text-sm"
                        placeholder={tx("Holiday name", "اسم الإجازة")}
                        value={holidayForm.name}
                        onChange={(e) => setHolidayForm((f) => ({ ...f, name: e.target.value }))}
                      />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input
                          type="date"
                          className="rounded-md border bg-background px-3 py-2 text-sm"
                          value={holidayForm.start_date}
                          onChange={(e) => setHolidayForm((f) => ({ ...f, start_date: e.target.value }))}
                        />
                        <input
                          type="date"
                          className="rounded-md border bg-background px-3 py-2 text-sm"
                          value={holidayForm.end_date}
                          onChange={(e) => setHolidayForm((f) => ({ ...f, end_date: e.target.value }))}
                        />
                      </div>
                      <Button disabled={busy} onClick={() => void addHoliday()}>
                        <Plus className="h-3.5 w-3.5" /> {tx("Add holiday", "إضافة إجازة")}
                      </Button>
                    </div>
                  </section>
                </SheetContent>
              </Sheet>
            </>
          ) : null}

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{tx("Classes", "الصفوف")}</h2>
              <span className="text-xs text-muted-foreground">
                {classes.length} {tx("in", "في")} {selectedYear?.label || tx("this year", "هذا العام")} · {tx("click a class to open", "اضغط على الصف لفتحه")}
              </span>
            </div>

            <form onSubmit={createClass} className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-3 lg:grid-cols-6">
              <input
                className="rounded-md border bg-background px-3 py-2"
                placeholder={tx("Class name * e.g. Class A", "اسم الصف * مثال: الصف الثالث")}
                required
                value={classForm.name}
                onChange={(e) => setClassForm((f) => ({ ...f, name: e.target.value }))}
              />
              <input
                type="date"
                className="rounded-md border bg-background px-3 py-2"
                title={tx("Start date", "تاريخ البداية")}
                value={classForm.start_date}
                onChange={(e) => setClassForm((f) => ({ ...f, start_date: e.target.value }))}
              />
              <input
                type="date"
                className="rounded-md border bg-background px-3 py-2"
                title={tx("End date", "تاريخ النهاية")}
                value={classForm.end_date}
                onChange={(e) => setClassForm((f) => ({ ...f, end_date: e.target.value }))}
              />
              <input
                className="rounded-md border bg-background px-3 py-2 md:col-span-2 lg:col-span-2"
                placeholder={tx("Short description (public)", "وصف قصير يظهر للعامة")}
                value={classForm.description}
                onChange={(e) => setClassForm((f) => ({ ...f, description: e.target.value }))}
              />
              <select
                className="rounded-md border bg-background px-3 py-2"
                value={classForm.teacher_user_id}
                onChange={(e) => setClassForm((f) => ({ ...f, teacher_user_id: e.target.value }))}
              >
                <option value="">{tx("Assign teacher", "تعيين معلم")}</option>
                {teachers.map((t) => (
                  <option key={t.user_id} value={t.user_id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
              <select
                className="rounded-md border bg-background px-3 py-2"
                value={classForm.assistant_user_id}
                onChange={(e) => setClassForm((f) => ({ ...f, assistant_user_id: e.target.value }))}
              >
                <option value="">{tx("Assign assistant", "تعيين مساعد")}</option>
                {assistants.map((a) => (
                  <option key={a.user_id} value={a.user_id}>
                    {a.full_name}
                  </option>
                ))}
              </select>
              <input
                className="rounded-md border bg-background px-3 py-2"
                placeholder={tx("Room", "القاعة")}
                value={classForm.room}
                onChange={(e) => setClassForm((f) => ({ ...f, room: e.target.value }))}
              />
              {yearSemesters.map((sem, i) => (
                <input
                  key={`fee-new-${sem.id}`}
                  type="number"
                  min={0}
                  step="0.01"
                  className="rounded-md border bg-background px-3 py-2"
                  placeholder={`${sem.name} ${tx("fee", "الرسوم")} (${currency})`}
                  value={classForm.semester_fees[i] || ""}
                  onChange={(e) =>
                    setClassForm((f) => {
                      const next = [...f.semester_fees];
                      while (next.length < yearSemesters.length) next.push("");
                      next[i] = e.target.value;
                      return { ...f, semester_fees: next };
                    })
                  }
                />
              ))}
              <Button type="submit" disabled={busy || !selectedYearId}>
                <Plus className="h-4 w-4" /> {tx("Add class", "إضافة صف")}
              </Button>
            </form>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {classes.map((c, idx) => {
                const tone = CLASS_CARD_TONES[idx % CLASS_CARD_TONES.length];
                const feeRows = feesForClass(c);
                const semesterCount = yearSemesters.length || feeRows.length || c.semester_count || 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void openClass(c.id)}
                    className={`rounded-2xl border p-4 text-start transition ${tone}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-lg font-semibold tracking-tight">{c.name}</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {c.year_label || selectedYear?.label || "—"}
                          {c.room ? ` · ${tx("Room", "القاعة")} ${c.room}` : ""}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-xs font-medium text-foreground/80">
                        {c.student_count}
                        {c.capacity ? `/${c.capacity}` : ""} {tx("pupils", "طلاب")}
                      </span>
                    </div>
                    {c.description ? (
                      <p className="mt-2 line-clamp-2 text-sm text-foreground/80">{c.description}</p>
                    ) : null}
                    <div className="mt-3 rounded-xl bg-white/55 px-3 py-2">
                      <div className="text-xs font-semibold text-foreground/80">
                        {semesterCount} {semesterCount === 1 ? tx("semester", "فصل دراسي") : tx("semesters", "فصول دراسية")}
                      </div>
                      <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                        {feeRows.length ? (
                          feeRows.map((row) => (
                            <div key={row.name} className="flex items-center justify-between gap-2">
                              <span>{row.name}</span>
                              <span className="font-medium text-foreground/80">{money(row.amount)}</span>
                            </div>
                          ))
                        ) : (
                          <div>{tx("Set semester fees in class details", "حدّد رسوم الفصل من تفاصيل الصف")}</div>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{tx("Teacher", "المعلم")}: {c.teacher_name || "—"}</span>
                      <span>{tx("Assistant", "المساعد")}: {c.assistant_name || "—"}</span>
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {[c.start_date, c.end_date].filter(Boolean).join(" → ") || tx("Dates not set", "التواريخ غير محددة")}
                    </div>
                  </button>
                );
              })}
            </div>
            {classes.length === 0 ? (
              <div className="rounded-2xl border border-dashed bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
                {tx("No classes in this year yet.", "لا توجد صفوف في هذه السنة بعد.")}
              </div>
            ) : null}
          </section>

          <Sheet open={!!classDetail} onOpenChange={(open) => !open && setClassDetail(null)}>
            <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-xl">
              {classDetail ? (
                <>
                  <SheetHeader className="text-start">
                    <SheetTitle>{classDetail.name}</SheetTitle>
                  </SheetHeader>
                  <div className="text-sm text-muted-foreground">
                    {classDetail.student_count} {tx("enrolled", "مسجّلون")}
                    {classDetail.capacity ? ` · ${tx("capacity", "السعة")} ${classDetail.capacity}` : ""} · {classDetail.status === "Active" ? tx("Active", "نشط") : classDetail.status}
                  </div>

                  <section className="space-y-3 rounded-2xl border bg-card p-3">
                    <h3 className="text-sm font-semibold">{tx("Assignment", "التعيين")}</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-sm">
                        {tx("Teacher", "المعلم")}
                        <select
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.teacher_user_id}
                          onChange={(e) => setClassEdit((f) => ({ ...f, teacher_user_id: e.target.value }))}
                        >
                          <option value="">{tx("Unassigned", "غير معيّن")}</option>
                          {teachers.map((t) => (
                            <option key={t.user_id} value={String(t.user_id)}>
                              {t.full_name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm">
                        {tx("Assistant", "المساعد")}
                        <select
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.assistant_user_id}
                          onChange={(e) => setClassEdit((f) => ({ ...f, assistant_user_id: e.target.value }))}
                        >
                          <option value="">{tx("Unassigned", "غير معيّن")}</option>
                          {assistants.map((a) => (
                            <option key={a.user_id} value={String(a.user_id)}>
                              {a.full_name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm">
                        {tx("Year label", "المرحلة")}
                        <input
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.year_label}
                          onChange={(e) => setClassEdit((f) => ({ ...f, year_label: e.target.value }))}
                        />
                      </label>
                      <label className="text-sm">
                        {tx("Room", "القاعة")}
                        <input
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.room}
                          onChange={(e) => setClassEdit((f) => ({ ...f, room: e.target.value }))}
                        />
                      </label>
                      <label className="text-sm">
                        {tx("Start date", "تاريخ البداية")}
                        <input
                          type="date"
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.start_date}
                          onChange={(e) => setClassEdit((f) => ({ ...f, start_date: e.target.value }))}
                        />
                      </label>
                      <label className="text-sm">
                        {tx("End date", "تاريخ النهاية")}
                        <input
                          type="date"
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.end_date}
                          onChange={(e) => setClassEdit((f) => ({ ...f, end_date: e.target.value }))}
                        />
                      </label>
                      <label className="text-sm sm:col-span-2">
                        {tx("Public description", "الوصف العام")}
                        <textarea
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          rows={2}
                          value={classEdit.description}
                          onChange={(e) => setClassEdit((f) => ({ ...f, description: e.target.value }))}
                          placeholder={tx("Shown on the public school page", "يظهر في صفحة المدرسة العامة")}
                        />
                      </label>
                      <label className="text-sm sm:col-span-2">
                        {tx("Capacity", "السعة")}
                        <input
                          type="number"
                          min={1}
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.capacity}
                          onChange={(e) => setClassEdit((f) => ({ ...f, capacity: e.target.value }))}
                        />
                      </label>
                    </div>
                    {yearSemesters.length ? (
                      <div className="space-y-2 rounded-xl border bg-muted/20 p-3">
                        <div className="text-sm font-semibold">
                          {tx("Semester fees", "رسوم الفصول")} · {yearSemesters.length} {tx("semesters", "فصول")}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {yearSemesters.map((sem, i) => (
                            <label key={sem.id} className="text-sm">
                              {sem.name} ({currency})
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                                value={classEdit.semester_fees[i] || ""}
                                onChange={(e) =>
                                  setClassEdit((f) => {
                                    const next = [...f.semester_fees];
                                    while (next.length < yearSemesters.length) next.push("");
                                    next[i] = e.target.value;
                                    return { ...f, semester_fees: next };
                                  })
                                }
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    <Button type="button" disabled={busy} onClick={() => void saveClassAssignment()}>
                      <Save className="h-4 w-4" /> {busy ? tx("Saving…", "جارٍ الحفظ…") : tx("Save assignment", "حفظ التعيين")}
                    </Button>
                  </section>

                  <section className="space-y-3 rounded-2xl border bg-card p-3">
                    <h3 className="text-sm font-semibold">{tx("Enrolled students", "الطلاب المسجّلون")}</h3>
                    <div className="space-y-2">
                      {(classDetail.students || []).map((s) => (
                        <div
                          key={s.student_id}
                          className="flex items-center justify-between gap-2 rounded-xl border bg-background px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {s.photo_url ? (
                              <img src={s.photo_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                            ) : (
                              <span className="grid h-8 w-8 place-items-center rounded-full bg-muted text-xs font-semibold">
                                {s.full_name.slice(0, 1)}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="truncate font-medium text-sm">{s.full_name}</div>
                              <div className="truncate text-xs text-muted-foreground">
                                {[s.year_label, s.guardian_name].filter(Boolean).join(" · ") || "—"}
                              </div>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void openStudent(s.student_id || s.id || 0)}
                          >
                            <Eye className="h-3.5 w-3.5" /> {tx("Open", "فتح")}
                          </Button>
                        </div>
                      ))}
                      {!(classDetail.students || []).length ? (
                        <p className="text-sm text-muted-foreground">{tx("No students enrolled yet.", "لا يوجد طلاب مسجّلون بعد.")}</p>
                      ) : null}
                    </div>
                  </section>
                </>
              ) : null}
            </SheetContent>
          </Sheet>
        </>
      ) : null}

      {page === "students" ? (
        <>
          <div className="flex justify-end">
            <Button
              type="button"
              onClick={() => {
                setJoinPreview(null);
                setPendingPhoto(null);
                setPendingPhotoPreview(null);
                setAddOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> {tx("Add student", "إضافة طالب")}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                className="w-full rounded-md border bg-background py-2 pe-3 ps-8 text-sm"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder={tx("Search student, parent, or email", "ابحث عن طالب أو ولي أمر أو بريد")}
              />
            </label>
            <select className="rounded-md border bg-background px-3 py-2 text-sm" value={studentGrade} onChange={(e) => setStudentGrade(e.target.value)}>
              <option value="">{tx("All grades", "كل الصفوف")}</option>
              {studentGrades.map((grade) => (
                <option key={grade} value={grade}>{grade}</option>
              ))}
            </select>
            <select className="rounded-md border bg-background px-3 py-2 text-sm" value={studentClass} onChange={(e) => setStudentClass(e.target.value)}>
              <option value="">{tx("All classes", "كل الفصول")}</option>
              {studentClasses.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <select className="rounded-md border bg-background px-3 py-2 text-sm" value={studentStatus} onChange={(e) => setStudentStatus(e.target.value)}>
              <option value="">{tx("All statuses", "كل الحالات")}</option>
              <option value="Active">{tx("Active", "نشط")}</option>
              <option value="Inactive">{tx("Inactive", "غير نشط")}</option>
            </select>
          </div>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  {(
                    [
                      ["full_name", tx("Student", "الطالب")],
                      ["year_label", tx("Year", "السنة")],
                      ["class_name", tx("Class", "الصف")],
                      ["guardian_name", tx("Parent", "ولي الأمر")],
                      ["attendance_rate", tx("Attendance", "الحضور")],
                      ["status", tx("Status", "الحالة")],
                    ] as [typeof studentSort, string][]
                  ).map(([key, label]) => (
                    <th key={key} className="px-3 py-2">
                      <button type="button" className="inline-flex items-center gap-1" onClick={() => toggleStudentSort(key)}>
                        {label}
                        {studentSort === key ? (studentSortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : null}
                      </button>
                    </th>
                  ))}
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {visibleStudents.map((s) => (
                  <tr key={s.id} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {s.photo_url ? (
                          <img src={s.photo_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                        ) : (
                          <span className="grid h-8 w-8 place-items-center rounded-full bg-muted text-xs font-semibold">
                            {s.full_name.slice(0, 1)}
                          </span>
                        )}
                        <span className="font-medium">{s.full_name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2">{s.year_label || "—"}</td>
                    <td className="px-3 py-2">{s.class_name || "—"}</td>
                    <td className="px-3 py-2">
                      <div>{s.guardian_name || "—"}</div>
                      <div className="text-xs text-muted-foreground">{s.guardian_email || ""}</div>
                    </td>
                    <td className="px-3 py-2">{s.attendance_rate || "—"}</td>
                    <td className="px-3 py-2">{s.status === "Active" ? tx("Active", "نشط") : s.status}</td>
                    <td className="px-3 py-2 text-end">
                      <Button size="sm" variant="outline" onClick={() => void openStudent(s.id)}>
                        <Eye className="h-3.5 w-3.5" /> {tx("Open", "فتح")}
                      </Button>
                    </td>
                  </tr>
                ))}
                {visibleStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                      {students.length === 0 ? tx("No students yet", "لا يوجد طلاب بعد") : tx("No students match", "لا يوجد طلاب مطابقون")}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <Sheet open={addOpen} onOpenChange={setAddOpen}>
            <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-xl">
              <SheetHeader className="text-start">
                <SheetTitle>{tx("Add student", "إضافة طالب")}</SheetTitle>
              </SheetHeader>
              <div className="grid flex-1 gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
                <div className="flex items-center gap-3 md:col-span-2">
                  <div className="relative h-16 w-16 overflow-hidden rounded-2xl border bg-muted">
                    {pendingPhotoPreview ? (
                      <img src={pendingPhotoPreview} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="grid h-full place-items-center text-[10px] text-muted-foreground">{tx("Photo", "صورة")}</div>
                    )}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium">
                    <Camera className="h-3.5 w-3.5" />
                    {pendingPhoto ? tx("Change photo", "تغيير الصورة") : tx("Add photo", "إضافة صورة")}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setPendingPhoto(f);
                        setPendingPhotoPreview(f ? URL.createObjectURL(f) : null);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                <label className="text-sm">
                  {tx("First name *", "الاسم الأول *")}
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.first_name} onChange={(e) => setStudentForm((f) => ({ ...f, first_name: e.target.value }))} />
                </label>
                <label className="text-sm">
                  {tx("Last name *", "اسم العائلة *")}
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.last_name} onChange={(e) => setStudentForm((f) => ({ ...f, last_name: e.target.value }))} />
                </label>
                <label className="text-sm">
                  {tx("Date of birth", "تاريخ الميلاد")}
                  <input type="date" className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.date_of_birth} onChange={(e) => setStudentForm((f) => ({ ...f, date_of_birth: e.target.value }))} />
                </label>
                <label className="text-sm">
                  {tx("Year / grade", "السنة / الصف")}
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.year_label} onChange={(e) => setStudentForm((f) => ({ ...f, year_label: e.target.value }))} />
                </label>
                <label className="text-sm md:col-span-2">
                  {tx("Address", "العنوان")}
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.address} onChange={(e) => setStudentForm((f) => ({ ...f, address: e.target.value }))} />
                </label>
                <label className="text-sm md:col-span-2">
                  {tx("Country", "الدولة")}
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.country} onChange={(e) => setStudentForm((f) => ({ ...f, country: e.target.value }))} />
                </label>
                <label className="text-sm md:col-span-2">
                  {tx("Class", "الصف")}
                  <select className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.class_group_id} onChange={(e) => setStudentForm((f) => ({ ...f, class_group_id: e.target.value }))}>
                    <option value="">{tx("Select class", "اختر الصف")}</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}{c.teacher_name ? ` · ${c.teacher_name}` : ""}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  {tx("Parent name *", "اسم ولي الأمر *")}
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.guardian_name} onChange={(e) => setStudentForm((f) => ({ ...f, guardian_name: e.target.value }))} />
                </label>
                <label className="text-sm">
                  {tx("Parent phone", "هاتف ولي الأمر")}
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.guardian_phone} onChange={(e) => setStudentForm((f) => ({ ...f, guardian_phone: e.target.value }))} />
                </label>
                <label className="text-sm md:col-span-2">
                  {tx("Parent email * (must match parent login)", "بريد ولي الأمر * (يجب أن يطابق حسابه)")}
                  <input type="email" className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.guardian_email} onChange={(e) => setStudentForm((f) => ({ ...f, guardian_email: e.target.value }))} />
                </label>
                <label className="text-sm md:col-span-2">
                  {tx("Notes", "ملاحظات")}
                  <textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={2} value={studentForm.notes} onChange={(e) => setStudentForm((f) => ({ ...f, notes: e.target.value }))} />
                </label>
                <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm md:col-span-2">
                  <span>{tx("Email join QR to parent after save", "إرسال رمز الانضمام لولي الأمر بعد الحفظ")}</span>
                  <Switch checked={studentForm.send_join_qr} onCheckedChange={(v) => setStudentForm((f) => ({ ...f, send_join_qr: v }))} />
                </label>
              </div>
              <Button disabled={busy} onClick={() => void createStudent()}>
                <Users className="h-4 w-4" /> {busy ? tx("Saving…", "جارٍ الحفظ…") : tx("Save student", "حفظ الطالب")}
              </Button>
            </SheetContent>
          </Sheet>
        </>
      ) : null}

      {(page === "students" || page === "classes") ? (
        <>
          <Sheet open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
            <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-xl">
              {detail && (
                <>
                  <SheetHeader className="text-start">
                    <SheetTitle>{detail.full_name}</SheetTitle>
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
                      <div className="text-sm text-muted-foreground">{detail.year_label || "—"} · {detail.status === "Active" ? tx("Active", "نشط") : detail.status}</div>
                      <div className="mt-1 text-sm">{detail.class_name || tx("No class", "بدون صف")}{detail.teacher_name ? ` · ${detail.teacher_name}` : ""}</div>
                      <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium">
                        <Camera className="h-3.5 w-3.5" />
                        {photoBusy ? tx("Uploading…", "جارٍ الرفع…") : tx("Update photo", "تحديث الصورة")}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={photoBusy}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void uploadStudentPhoto(detail.id, f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <section className="rounded-2xl border bg-card p-3 space-y-2">
                    <h3 className="text-sm font-semibold">{tx("Student details", "بيانات الطالب")}</h3>
                    {canEdit ? (
                      <div className="grid gap-2 text-sm sm:grid-cols-2">
                        <label>
                          {tx("First name", "الاسم الأول")}
                          <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={studentEdit.first_name} onChange={(e) => setStudentEdit((f) => ({ ...f, first_name: e.target.value }))} />
                        </label>
                        <label>
                          {tx("Last name", "اسم العائلة")}
                          <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={studentEdit.last_name} onChange={(e) => setStudentEdit((f) => ({ ...f, last_name: e.target.value }))} />
                        </label>
                        <label>
                          {tx("Date of birth", "تاريخ الميلاد")}
                          <input type="date" className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={studentEdit.date_of_birth} onChange={(e) => setStudentEdit((f) => ({ ...f, date_of_birth: e.target.value }))} />
                        </label>
                        <label>
                          {tx("Year / grade", "السنة / الصف")}
                          <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={studentEdit.year_label} onChange={(e) => setStudentEdit((f) => ({ ...f, year_label: e.target.value }))} />
                        </label>
                        <label className="sm:col-span-2">
                          {tx("Address", "العنوان")}
                          <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={studentEdit.address} onChange={(e) => setStudentEdit((f) => ({ ...f, address: e.target.value }))} />
                        </label>
                        <label className="sm:col-span-2">
                          {tx("Country", "الدولة")}
                          <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={studentEdit.country} onChange={(e) => setStudentEdit((f) => ({ ...f, country: e.target.value }))} />
                        </label>
                        <label className="sm:col-span-2">
                          {tx("Notes", "ملاحظات")}
                          <textarea className="mt-1 w-full rounded-md border bg-background px-3 py-2" rows={2} value={studentEdit.notes} onChange={(e) => setStudentEdit((f) => ({ ...f, notes: e.target.value }))} />
                        </label>
                      </div>
                    ) : (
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
                          <div className="text-xs text-muted-foreground">{tx("Date of birth", "تاريخ الميلاد")}</div>
                          <div className="font-medium">{detail.date_of_birth ? new Date(detail.date_of_birth).toLocaleDateString() : "—"}</div>
                        </div>
                        <div className="rounded-xl border bg-background px-3 py-2">
                          <div className="text-xs text-muted-foreground">{tx("Country", "الدولة")}</div>
                          <div className="font-medium">{detail.country || "—"}</div>
                        </div>
                        <div className="rounded-xl border bg-background px-3 py-2 sm:col-span-2">
                          <div className="text-xs text-muted-foreground">{tx("Address", "العنوان")}</div>
                          <div className="font-medium">{detail.address || "—"}</div>
                        </div>
                      </div>
                    )}
                  </section>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: tx("Present", "حاضر"), value: detail.present ?? 0 },
                      { label: tx("Absent", "غائب"), value: detail.absent ?? 0 },
                      { label: tx("Late", "متأخر"), value: detail.late ?? 0 },
                    ].map((k) => (
                      <div key={k.label} className="rounded-2xl border bg-card p-3">
                        <div className="text-[10px] font-semibold uppercase text-muted-foreground">{k.label}</div>
                        <div className="text-xl font-bold">{k.value}</div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between rounded-2xl border bg-card px-3 py-2">
                    <div>
                      <div className="text-sm font-semibold">{tx("Attendance", "الحضور")}</div>
                      <div className="text-xs text-muted-foreground">{detail.absent ?? 0} {tx("absent", "غائب")} · {detail.late ?? 0} {tx("late", "متأخر")}</div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setAbsencesOpen(true)}>
                      <Eye className="h-3.5 w-3.5" /> {tx("Open", "فتح")}
                    </Button>
                  </div>

                  <section className="rounded-2xl border bg-card p-3 space-y-2">
                    <h3 className="text-sm font-semibold">{tx("Last fee", "آخر رسوم")}</h3>
                    {detail.last_fee ? (
                      <div className="rounded-xl border bg-background px-3 py-2 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{detail.last_fee.invoice_no || tx("Invoice", "فاتورة")}</span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${detail.last_fee.paid ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
                            {detail.last_fee.paid ? tx("Paid", "مدفوعة") : detail.last_fee.status === "Due" ? tx("Due", "مستحقة") : detail.last_fee.status || tx("Unpaid", "غير مدفوعة")}
                          </span>
                        </div>
                        <div className="mt-1 text-muted-foreground">
                          {detail.last_fee.amount != null ? `${detail.last_fee.amount} ${(detail.last_fee.currency || "").toUpperCase()}` : "—"}
                          {detail.last_fee.description ? ` · ${detail.last_fee.description}` : ""}
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">{tx("No fee invoice linked yet.", "لا توجد فاتورة مرتبطة بعد.")}</p>
                    )}
                  </section>

                  <section className="rounded-2xl border bg-card p-3 space-y-2">
                    <h3 className="text-sm font-semibold">{tx("Parent details", "بيانات ولي الأمر")}</h3>
                    {canEdit ? (
                      <div className="grid gap-2 text-sm sm:grid-cols-2">
                        <label>
                          {tx("Name", "الاسم")}
                          <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={studentEdit.guardian_name} onChange={(e) => setStudentEdit((f) => ({ ...f, guardian_name: e.target.value }))} />
                        </label>
                        <label>
                          {tx("Phone", "الهاتف")}
                          <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={studentEdit.guardian_phone} onChange={(e) => setStudentEdit((f) => ({ ...f, guardian_phone: e.target.value }))} />
                        </label>
                        <label className="sm:col-span-2">
                          {tx("Find parent", "ابحث عن ولي الأمر")}
                          <span className="relative mt-1 block">
                            <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <input
                              className="w-full rounded-md border bg-background py-2 pe-3 ps-8"
                              value={parentQuery}
                              onChange={(e) => setParentQuery(e.target.value)}
                              placeholder={tx("Search parent name, email, or phone", "ابحث باسم ولي الأمر أو البريد أو الهاتف")}
                            />
                          </span>
                        </label>
                        {parentQuery.trim() ? (
                          <div className="overflow-hidden rounded-md border sm:col-span-2">
                            {parentMatches.length ? (
                              parentMatches.map((parent) => (
                                <button
                                  key={parent.email}
                                  type="button"
                                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm hover:bg-muted/50"
                                  onClick={() => {
                                    setStudentEdit((f) => ({
                                      ...f,
                                      guardian_name: parent.full_name || f.guardian_name,
                                      guardian_email: parent.email,
                                      guardian_phone: parent.phone || f.guardian_phone,
                                    }));
                                    setParentQuery("");
                                  }}
                                >
                                  <span>{parent.full_name}</span>
                                  <span className="text-xs text-muted-foreground">{parent.email}</span>
                                </button>
                              ))
                            ) : (
                              <p className="px-3 py-2 text-sm text-muted-foreground">{tx("No parent matches", "لا يوجد ولي أمر مطابق")}</p>
                            )}
                          </div>
                        ) : null}
                        <label className="sm:col-span-2">
                          {tx("Email", "البريد")}
                          <input type="email" className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={studentEdit.guardian_email} onChange={(e) => setStudentEdit((f) => ({ ...f, guardian_email: e.target.value }))} />
                        </label>
                        <p className="text-xs text-muted-foreground sm:col-span-2">
                          {tx("The parent email links this student to that family. It does not change the parent's sign-in email.", "بريد ولي الأمر يربط هذا الطالب بتلك العائلة. وهو لا يغيّر بريد تسجيل دخول ولي الأمر.")}
                        </p>
                        <Button className="sm:col-span-2" disabled={busy} onClick={() => void saveStudent()}>
                          {busy ? tx("Saving…", "جارٍ الحفظ…") : tx("Save student", "حفظ الطالب")}
                        </Button>
                      </div>
                    ) : (
                      <div className="grid gap-2 text-sm sm:grid-cols-2">
                        <div className="rounded-xl border bg-background px-3 py-2">
                          <div className="text-xs text-muted-foreground">{tx("Name", "الاسم")}</div>
                          <div className="font-medium">{detail.parent?.name || detail.guardian_name || "—"}</div>
                        </div>
                        <div className="rounded-xl border bg-background px-3 py-2">
                          <div className="text-xs text-muted-foreground">{tx("Phone", "الهاتف")}</div>
                          <div className="font-medium">{detail.parent?.phone || detail.guardian_phone || "—"}</div>
                        </div>
                        <div className="rounded-xl border bg-background px-3 py-2 sm:col-span-2">
                          <div className="text-xs text-muted-foreground">{tx("Email", "البريد")}</div>
                          <div className="font-medium break-all">{detail.parent?.email || detail.guardian_email || "—"}</div>
                        </div>
                      </div>
                    )}
                  </section>

                  <section className="rounded-2xl border bg-card p-3 space-y-2">
                    <h3 className="text-sm font-semibold">{tx("Classes and teacher", "الصفوف والمعلم")}</h3>
                    {(detail.classes || []).map((c) => (
                      <div key={c.class_id} className="rounded-xl border bg-background px-3 py-2 text-sm">
                        <div className="font-medium">{c.class_name}</div>
                        <div className="text-xs text-muted-foreground">
                          {tx("Teacher", "المعلم")}: {c.teacher_name || "—"} · {tx("Room", "القاعة")}: {c.room || "—"} · {c.status === "Active" ? tx("Active", "نشط") : c.status}
                        </div>
                      </div>
                    ))}
                    {!(detail.classes || []).length && <p className="text-sm text-muted-foreground">{tx("Not enrolled in a class yet.", "غير مسجّل في صف بعد.")}</p>}
                  </section>

                  {detail.notes ? (
                    <section className="rounded-2xl border bg-card p-3">
                      <h3 className="mb-1 text-sm font-semibold">{tx("Notes", "ملاحظات")}</h3>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap">{detail.notes}</p>
                    </section>
                  ) : null}

                  <section className="rounded-2xl border bg-card p-3 space-y-3">
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                      <Send className="h-4 w-4" /> {tx("Student login", "دخول الطالب")}
                    </h3>
                    {detail.has_login || detail.user_id ? (
                      <p className="text-sm text-muted-foreground">
                        {tx("This pupil already has a login.", "هذا الطالب لديه حساب دخول بالفعل.")}
                      </p>
                    ) : (
                      <>
                        <p className="text-xs text-muted-foreground">
                          {tx("Sends an invite so the pupil can open school homework and live classes with their own account.", "يرسل دعوة ليتمكن الطالب من فتح الواجبات والحصص المباشرة بحسابه.")}
                        </p>
                        <input
                          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                          type="email"
                          placeholder="student@email.com"
                          value={studentLoginEmail}
                          onChange={(e) => setStudentLoginEmail(e.target.value)}
                        />
                        <Button disabled={busy || !studentLoginEmail.trim()} onClick={() => void sendStudentLogin(detail.id)}>
                          <Send className="h-4 w-4" /> {busy ? tx("Sending…", "جارٍ الإرسال…") : tx("Send student login invite", "إرسال دعوة دخول الطالب")}
                        </Button>
                        {studentLoginPreview ? (
                          <div className="rounded-xl border bg-background p-3 text-sm space-y-2">
                            <div className="break-all text-xs text-muted-foreground">
                              {String(studentLoginPreview.invite_url || "")}
                            </div>
                            <div className="font-mono text-sm font-semibold">
                              {tx("Code", "الرمز")}: {String(studentLoginPreview.short_code || "")}
                            </div>
                            {studentLoginPreview.id ? (
                              <div className="flex flex-wrap gap-2">
                                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void resendStudentLogin()}>
                                  <MailPlus className="h-3.5 w-3.5" /> {tx("Resend", "إعادة الإرسال")}
                                </Button>
                                <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => void revokeStudentLogin()}>
                                  <Ban className="h-3.5 w-3.5" /> {tx("Revoke", "إلغاء")}
                                </Button>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </>
                    )}
                  </section>

                  <section className="rounded-2xl border bg-card p-3 space-y-3">
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                      <QrCode className="h-4 w-4" /> {tx("Parent join QR", "رمز انضمام ولي الأمر")}
                    </h3>
                    <Button disabled={busy || !detail.guardian_email} onClick={() => void sendJoinQr(detail.id)}>
                      <Send className="h-4 w-4" /> {busy ? tx("Sending…", "جارٍ الإرسال…") : tx("Send QR to parent", "إرسال الرمز لولي الأمر")}
                    </Button>
                    {joinPreview && (
                      <div className="rounded-xl border bg-background p-3 text-sm">
                        {joinPreview.qr_image_url ? (
                          <img src={String(joinPreview.qr_image_url)} alt="Join QR" className="mx-auto mb-2 h-40 w-40 rounded-lg bg-white p-2" />
                        ) : null}
                        <div className="break-all text-xs text-muted-foreground">{String(joinPreview.join_url || "")}</div>
                        <div className="mt-1 font-mono text-sm font-semibold">{tx("Code", "الرمز")}: {String(joinPreview.join_code || "")}</div>
                      </div>
                    )}
                  </section>
                </>
              )}
            </SheetContent>
          </Sheet>

          <Sheet open={absencesOpen} onOpenChange={setAbsencesOpen}>
            <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-xl">
              <SheetHeader className="text-start">
                <SheetTitle>{tx("Absences", "الغياب")}{detail ? ` — ${detail.full_name}` : ""}</SheetTitle>
              </SheetHeader>
              <div className="overflow-x-auto rounded-2xl border bg-card">
                <table className="w-full min-w-[420px] text-left text-sm">
                  <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">{tx("Date", "التاريخ")}</th>
                      <th className="px-3 py-2">{tx("Status", "الحالة")}</th>
                      <th className="px-3 py-2">{tx("Reason", "السبب")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detail?.absences || []).map((a) => (
                      <tr key={a.id} className="border-b last:border-0">
                        <td className="px-3 py-2">{a.date ? new Date(a.date).toLocaleDateString() : "—"}</td>
                        <td className="px-3 py-2 capitalize font-medium">{a.status}</td>
                        <td className="px-3 py-2 text-muted-foreground">{a.reason || a.note || "—"}</td>
                      </tr>
                    ))}
                    {!(detail?.absences || []).length ? (
                      <tr>
                        <td colSpan={3} className="px-3 py-8 text-center text-muted-foreground">
                          {tx("No absences recorded", "لا يوجد غياب مسجّل")}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </SheetContent>
          </Sheet>
        </>
      ) : null}

      {page === "attendance" ? (
        <>
          <GuideDrawer
            open={attendanceGuideOpen}
            onOpenChange={setAttendanceGuideOpen}
            title={tx("Attendance guide", "دليل الحضور")}
            description={tx("Mark today’s register for a class, then review rates by class.", "سجّل حضور اليوم للصف، ثم راجع النسب حسب الصف.")}
          >
            <ol className="list-decimal space-y-2 ps-4 text-sm text-muted-foreground">
              <li>{tx("Choose a class below.", "اختر صفًا من الأسفل.")}</li>
              <li>{tx("Mark each student present, late, or absent.", "علّم كل طالب حاضرًا أو متأخرًا أو غائبًا.")}</li>
              <li>{tx("Use Mark all present, then adjust absences.", "استخدم تعليم الكل حاضر ثم عدّل الغياب.")}</li>
              <li>{tx("Save today’s register. Class summaries update underneath.", "احفظ سجل اليوم. تتحدّث ملخصات الصفوف في الأسفل.")}</li>
            </ol>
          </GuideDrawer>

          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <CheckCircle2 className="h-5 w-5 text-primary" /> {tx("Today’s register", "سجل اليوم")}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {new Date().toLocaleDateString(undefined, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={!roster.length} onClick={markAllPresent}>
                  {tx("Mark all present", "تعليم الكل حاضر")}
                </Button>
                <Button type="button" disabled={busy || !roster.length} onClick={() => void takeAttendance()}>
                  <Save className="h-4 w-4" /> {tx("Save today’s register", "حفظ سجل اليوم")}
                </Button>
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 text-sm font-medium">{tx("Class", "الصف")}</div>
              <div className="flex flex-wrap gap-2">
                {classes.map((c) => {
                  const active = String(c.id) === takeClassId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setTakeClassId(String(c.id))}
                      className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-background hover:border-primary"
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
                {classes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{tx("Create a class first, then take attendance here.", "أنشئ صفًا أولًا ثم سجّل الحضور هنا.")}</p>
                ) : null}
              </div>
            </div>

            {roster.length ? (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:max-w-md">
                <div className="rounded-xl bg-emerald-50 px-3 py-2 text-center">
                  <div className="text-xs font-medium text-emerald-800">{tx("Present", "حاضر")}</div>
                  <div className="text-xl font-bold tabular-nums text-emerald-900">{attendanceCounts.present}</div>
                </div>
                <div className="rounded-xl bg-amber-50 px-3 py-2 text-center">
                  <div className="text-xs font-medium text-amber-800">{tx("Late", "متأخر")}</div>
                  <div className="text-xl font-bold tabular-nums text-amber-900">{attendanceCounts.late}</div>
                </div>
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-center">
                  <div className="text-xs font-medium text-rose-800">{tx("Absent", "غائب")}</div>
                  <div className="text-xl font-bold tabular-nums text-rose-900">{attendanceCounts.absent}</div>
                </div>
              </div>
            ) : null}

            <div className="mt-4 divide-y rounded-2xl border">
              {roster.map((r) => {
                const status = marks[r.student_id] || "present";
                return (
                  <div key={r.student_id} className="space-y-2 px-3 py-3 sm:px-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="font-medium">{r.full_name}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            ["present", tx("Present", "حاضر"), "border-emerald-600 bg-emerald-600 text-white"],
                            ["late", tx("Late", "متأخر"), "border-amber-600 bg-amber-600 text-white"],
                            ["absent", tx("Absent", "غائب"), "border-rose-600 bg-rose-600 text-white"],
                          ] as const
                        ).map(([value, label, activeCls]) => {
                          const on = status === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              onClick={() => setMarkStatus(r.student_id, value)}
                              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                                on ? activeCls : "bg-background hover:border-foreground/40"
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {status === "absent" || status === "late" ? (
                      <input
                        className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                        placeholder={tx("Reason (optional)", "السبب (اختياري)")}
                        value={markNotes[r.student_id] || ""}
                        onChange={(e) => setMarkNotes((n) => ({ ...n, [r.student_id]: e.target.value }))}
                      />
                    ) : null}
                  </div>
                );
              })}
              {takeClassId && roster.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">{tx("No students enrolled in this class yet.", "لا يوجد طلاب مسجّلون في هذا الصف بعد.")}</p>
              ) : null}
            </div>
          </div>

          <div>
            <h2 className="mb-3 text-lg font-semibold">{tx("Class summary", "ملخص الصف")}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {summary.map((row) => (
                <button
                  key={row.class_id}
                  type="button"
                  onClick={() => setTakeClassId(String(row.class_id))}
                  className={`rounded-2xl border bg-card p-4 text-start shadow-sm transition hover:border-primary ${
                    String(row.class_id) === takeClassId ? "border-primary ring-1 ring-primary/30" : ""
                  }`}
                >
                  <div className="font-semibold">{row.class_name}</div>
                  <div className="mt-1 text-sm text-muted-foreground">
                    {tx("Last session", "آخر حصة")} · {row.session_date || tx("not taken yet", "لم يُسجَّل بعد")}
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                    <div>
                      <div className="font-bold tabular-nums text-emerald-700">{row.present}</div>
                      <div className="text-muted-foreground">{tx("Present", "حاضر")}</div>
                    </div>
                    <div>
                      <div className="font-bold tabular-nums text-amber-700">{row.late}</div>
                      <div className="text-muted-foreground">{tx("Late", "متأخر")}</div>
                    </div>
                    <div>
                      <div className="font-bold tabular-nums text-rose-700">{row.absent}</div>
                      <div className="text-muted-foreground">{tx("Absent", "غائب")}</div>
                    </div>
                    <div>
                      <div className="font-bold tabular-nums">{row.rate}</div>
                      <div className="text-muted-foreground">{tx("Rate", "النسبة")}</div>
                    </div>
                  </div>
                </button>
              ))}
              {summary.length === 0 ? (
                <div className="rounded-2xl border border-dashed px-4 py-8 text-sm text-muted-foreground sm:col-span-2 xl:col-span-3">
                  {tx("No attendance saved yet. Take today’s register above.", "لا يوجد حضور محفوظ بعد. سجّل حضور اليوم أعلاه.")}
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

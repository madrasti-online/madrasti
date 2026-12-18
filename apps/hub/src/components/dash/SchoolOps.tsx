import { useEffect, useMemo, useState } from "react";
import { Ban, Camera, CheckCircle2, Eye, MailPlus, Plus, QrCode, RefreshCw, Save, Send, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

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

export function SchoolOps({ page }: { page: Page }) {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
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

  const title = useMemo(() => {
    if (page === "classes") return "Classes";
    if (page === "students") return "Students";
    return "Attendance";
  }, [page]);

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
      toast.error("Assign a teacher from the school staff list");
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
      toast.success("Class updated");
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
      toast.error("Assign a teacher from the school staff list");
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
      setDetail(data as StudentDetail);
      setJoinPreview(null);
      setStudentLoginPreview(null);
      setStudentLoginEmail("");
      setAbsencesOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Load failed");
    }
  };

  const createStudent = async () => {
    if (!studentForm.first_name.trim() && !studentForm.last_name.trim()) {
      toast.error("First or last name is required");
      return;
    }
    if (!studentForm.guardian_email.trim()) {
      toast.error("Parent email is required to send the join QR");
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
      toast.success("Photo updated");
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
      toast.error("Enter the student email for their login");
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
      toast.success("Student login invite sent");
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
      toast.success("Invite revoked");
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
      toast.error("Enter a year code e.g. 2027");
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
      toast.error("Holiday name and dates required");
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
      toast.success("Holiday removed");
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
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {page === "students" ? (
        <GuideDrawer
          open={guideOpen}
          onOpenChange={setGuideOpen}
          title="Students guide"
          description="Add pupils, attach parent contact, and invite parents with a join QR."
        >
          <ol className="list-decimal space-y-2 ps-4 text-sm text-muted-foreground">
            <li>Click <strong>Add student</strong> and fill student + parent name/email (and optional photo, class, DOB).</li>
            <li>Parent email must match the email they use to sign in — that links the child to their parent account.</li>
            <li>Leave <strong>Email join QR</strong> on to send the school join link + QR when you save, or open the student later and click <strong>Send QR to parent</strong>.</li>
            <li>Use <strong>Open</strong> on a row for full student, parent, class/teacher, attendance, photo, and QR preview.</li>
          </ol>
        </GuideDrawer>
      ) : null}

      {page === "classes" ? (
        <>
          <GuideDrawer
            open={classGuideOpen}
            onOpenChange={setClassGuideOpen}
            title="Classes guide"
            description="Pick an academic year, set semesters and holidays, then create classes with start/end dates."
          >
            <ol className="list-decimal space-y-2 ps-4 text-sm text-muted-foreground">
              <li>Pick a year, then open <strong>School holidays</strong> to edit semesters and holidays in a drawer.</li>
              <li>Each class card shows semester count and fee per semester — click to open details.</li>
              <li>Use <strong>Add class</strong> for name, dates, teacher, and semester fees.</li>
              <li>Open an older year anytime to review that year’s classes.</li>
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
                {y.is_current ? " · current" : ""}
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
                <Plus className="h-3.5 w-3.5" /> Open year
              </Button>
              {selectedYear && !selectedYear.is_current ? (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void setCurrentYear(selectedYear.id)}>
                  Set current
                </Button>
              ) : null}
            </div>
          </div>

          {selectedYear ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3">
                <div>
                  <h2 className="text-base font-semibold">School holidays · {selectedYear.label}</h2>
                  <p className="text-xs text-muted-foreground">
                    {selectedYear.semesters.length} semesters · {selectedYear.holidays.length} holidays
                    {selectedYear.start_date || selectedYear.end_date
                      ? ` · ${[selectedYear.start_date, selectedYear.end_date].filter(Boolean).join(" → ")}`
                      : ""}
                  </p>
                </div>
                <Button size="sm" onClick={() => setHolidaysOpen(true)}>
                  Open
                </Button>
              </div>

              <Sheet open={holidaysOpen} onOpenChange={setHolidaysOpen}>
                <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-lg">
                  <SheetHeader className="text-start">
                    <SheetTitle>School holidays · {selectedYear.label}</SheetTitle>
                  </SheetHeader>
                  <p className="text-sm text-muted-foreground">
                    Set semester dates and school holidays for this year.
                  </p>

                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold">Semesters</h3>
                    <div className="space-y-2">
                      {selectedYear.semesters.map((sem) => (
                        <div key={sem.id} className="rounded-2xl border bg-muted/20 p-3">
                          <div className="text-sm font-medium">{sem.name}</div>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            <label className="text-xs text-muted-foreground">
                              Start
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
                              End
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
                        <p className="text-sm text-muted-foreground">No semesters yet</p>
                      ) : null}
                    </div>
                  </section>

                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold">Holidays</h3>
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
                            Remove
                          </Button>
                        </div>
                      ))}
                      {selectedYear.holidays.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No holidays yet</p>
                      ) : null}
                    </div>
                    <div className="grid gap-2">
                      <input
                        className="rounded-md border bg-background px-3 py-2 text-sm"
                        placeholder="Holiday name"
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
                        <Plus className="h-3.5 w-3.5" /> Add holiday
                      </Button>
                    </div>
                  </section>
                </SheetContent>
              </Sheet>
            </>
          ) : null}

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Classes</h2>
              <span className="text-xs text-muted-foreground">
                {classes.length} in {selectedYear?.label || "this year"} · click a class to open
              </span>
            </div>

            <form onSubmit={createClass} className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-3 lg:grid-cols-6">
              <input
                className="rounded-md border bg-background px-3 py-2"
                placeholder="Class name * e.g. Class A"
                required
                value={classForm.name}
                onChange={(e) => setClassForm((f) => ({ ...f, name: e.target.value }))}
              />
              <input
                type="date"
                className="rounded-md border bg-background px-3 py-2"
                title="Start date"
                value={classForm.start_date}
                onChange={(e) => setClassForm((f) => ({ ...f, start_date: e.target.value }))}
              />
              <input
                type="date"
                className="rounded-md border bg-background px-3 py-2"
                title="End date"
                value={classForm.end_date}
                onChange={(e) => setClassForm((f) => ({ ...f, end_date: e.target.value }))}
              />
              <input
                className="rounded-md border bg-background px-3 py-2 md:col-span-2 lg:col-span-2"
                placeholder="Short description (public)"
                value={classForm.description}
                onChange={(e) => setClassForm((f) => ({ ...f, description: e.target.value }))}
              />
              <select
                className="rounded-md border bg-background px-3 py-2"
                value={classForm.teacher_user_id}
                onChange={(e) => setClassForm((f) => ({ ...f, teacher_user_id: e.target.value }))}
              >
                <option value="">Assign teacher</option>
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
                <option value="">Assign assistant</option>
                {assistants.map((a) => (
                  <option key={a.user_id} value={a.user_id}>
                    {a.full_name}
                  </option>
                ))}
              </select>
              <input
                className="rounded-md border bg-background px-3 py-2"
                placeholder="Room"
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
                  placeholder={`${sem.name} fee (${currency})`}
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
                <Plus className="h-4 w-4" /> Add class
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
                          {c.room ? ` · Room ${c.room}` : ""}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-xs font-medium text-foreground/80">
                        {c.student_count}
                        {c.capacity ? `/${c.capacity}` : ""} pupils
                      </span>
                    </div>
                    {c.description ? (
                      <p className="mt-2 line-clamp-2 text-sm text-foreground/80">{c.description}</p>
                    ) : null}
                    <div className="mt-3 rounded-xl bg-white/55 px-3 py-2">
                      <div className="text-xs font-semibold text-foreground/80">
                        {semesterCount} {semesterCount === 1 ? "semester" : "semesters"}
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
                          <div>Set semester fees in class details</div>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>Teacher: {c.teacher_name || "—"}</span>
                      <span>Assistant: {c.assistant_name || "—"}</span>
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {[c.start_date, c.end_date].filter(Boolean).join(" → ") || "Dates not set"}
                    </div>
                  </button>
                );
              })}
            </div>
            {classes.length === 0 ? (
              <div className="rounded-2xl border border-dashed bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
                No classes in {selectedYear?.label || "this year"} yet — add Class A, Class B…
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
                    {classDetail.student_count} enrolled
                    {classDetail.capacity ? ` · capacity ${classDetail.capacity}` : ""} · {classDetail.status}
                  </div>

                  <section className="space-y-3 rounded-2xl border bg-card p-3">
                    <h3 className="text-sm font-semibold">Assignment</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-sm">
                        Teacher
                        <select
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.teacher_user_id}
                          onChange={(e) => setClassEdit((f) => ({ ...f, teacher_user_id: e.target.value }))}
                        >
                          <option value="">Unassigned</option>
                          {teachers.map((t) => (
                            <option key={t.user_id} value={String(t.user_id)}>
                              {t.full_name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm">
                        Assistant
                        <select
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.assistant_user_id}
                          onChange={(e) => setClassEdit((f) => ({ ...f, assistant_user_id: e.target.value }))}
                        >
                          <option value="">Unassigned</option>
                          {assistants.map((a) => (
                            <option key={a.user_id} value={String(a.user_id)}>
                              {a.full_name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm">
                        Year label
                        <input
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.year_label}
                          onChange={(e) => setClassEdit((f) => ({ ...f, year_label: e.target.value }))}
                        />
                      </label>
                      <label className="text-sm">
                        Room
                        <input
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.room}
                          onChange={(e) => setClassEdit((f) => ({ ...f, room: e.target.value }))}
                        />
                      </label>
                      <label className="text-sm">
                        Start date
                        <input
                          type="date"
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.start_date}
                          onChange={(e) => setClassEdit((f) => ({ ...f, start_date: e.target.value }))}
                        />
                      </label>
                      <label className="text-sm">
                        End date
                        <input
                          type="date"
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          value={classEdit.end_date}
                          onChange={(e) => setClassEdit((f) => ({ ...f, end_date: e.target.value }))}
                        />
                      </label>
                      <label className="text-sm sm:col-span-2">
                        Public description
                        <textarea
                          className="mt-1 w-full rounded-md border px-3 py-2"
                          rows={2}
                          value={classEdit.description}
                          onChange={(e) => setClassEdit((f) => ({ ...f, description: e.target.value }))}
                          placeholder="Shown on the public school page"
                        />
                      </label>
                      <label className="text-sm sm:col-span-2">
                        Capacity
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
                          Semester fees · {yearSemesters.length} semesters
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
                      <Save className="h-4 w-4" /> {busy ? "Saving…" : "Save assignment"}
                    </Button>
                  </section>

                  <section className="space-y-3 rounded-2xl border bg-card p-3">
                    <h3 className="text-sm font-semibold">Enrolled students</h3>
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
                            <Eye className="h-3.5 w-3.5" /> Open
                          </Button>
                        </div>
                      ))}
                      {!(classDetail.students || []).length ? (
                        <p className="text-sm text-muted-foreground">No students enrolled yet.</p>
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
              <Plus className="h-4 w-4" /> Add student
            </Button>
          </div>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Year</th>
                  <th className="px-3 py-2">Class</th>
                  <th className="px-3 py-2">Parent</th>
                  <th className="px-3 py-2">Attendance</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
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
                    <td className="px-3 py-2">{s.status}</td>
                    <td className="px-3 py-2 text-end">
                      <Button size="sm" variant="outline" onClick={() => void openStudent(s.id)}>
                        <Eye className="h-3.5 w-3.5" /> Open
                      </Button>
                    </td>
                  </tr>
                ))}
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                      No students yet
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <Sheet open={addOpen} onOpenChange={setAddOpen}>
            <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-xl">
              <SheetHeader className="text-start">
                <SheetTitle>Add student</SheetTitle>
              </SheetHeader>
              <div className="grid flex-1 gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
                <div className="flex items-center gap-3 md:col-span-2">
                  <div className="relative h-16 w-16 overflow-hidden rounded-2xl border bg-muted">
                    {pendingPhotoPreview ? (
                      <img src={pendingPhotoPreview} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="grid h-full place-items-center text-[10px] text-muted-foreground">Photo</div>
                    )}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium">
                    <Camera className="h-3.5 w-3.5" />
                    {pendingPhoto ? "Change photo" : "Add photo"}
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
                  First name *
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.first_name} onChange={(e) => setStudentForm((f) => ({ ...f, first_name: e.target.value }))} />
                </label>
                <label className="text-sm">
                  Last name *
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.last_name} onChange={(e) => setStudentForm((f) => ({ ...f, last_name: e.target.value }))} />
                </label>
                <label className="text-sm">
                  Date of birth
                  <input type="date" className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.date_of_birth} onChange={(e) => setStudentForm((f) => ({ ...f, date_of_birth: e.target.value }))} />
                </label>
                <label className="text-sm">
                  Year / grade
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.year_label} onChange={(e) => setStudentForm((f) => ({ ...f, year_label: e.target.value }))} />
                </label>
                <label className="text-sm md:col-span-2">
                  Address
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.address} onChange={(e) => setStudentForm((f) => ({ ...f, address: e.target.value }))} />
                </label>
                <label className="text-sm md:col-span-2">
                  Country
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.country} onChange={(e) => setStudentForm((f) => ({ ...f, country: e.target.value }))} />
                </label>
                <label className="text-sm md:col-span-2">
                  Class
                  <select className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.class_group_id} onChange={(e) => setStudentForm((f) => ({ ...f, class_group_id: e.target.value }))}>
                    <option value="">Select class</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}{c.teacher_name ? ` · ${c.teacher_name}` : ""}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  Parent name *
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.guardian_name} onChange={(e) => setStudentForm((f) => ({ ...f, guardian_name: e.target.value }))} />
                </label>
                <label className="text-sm">
                  Parent phone
                  <input className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.guardian_phone} onChange={(e) => setStudentForm((f) => ({ ...f, guardian_phone: e.target.value }))} />
                </label>
                <label className="text-sm md:col-span-2">
                  Parent email * (must match parent login)
                  <input type="email" className="mt-1 w-full rounded-md border px-3 py-2" value={studentForm.guardian_email} onChange={(e) => setStudentForm((f) => ({ ...f, guardian_email: e.target.value }))} />
                </label>
                <label className="text-sm md:col-span-2">
                  Notes
                  <textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={2} value={studentForm.notes} onChange={(e) => setStudentForm((f) => ({ ...f, notes: e.target.value }))} />
                </label>
                <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm md:col-span-2">
                  <span>Email join QR to parent after save</span>
                  <Switch checked={studentForm.send_join_qr} onCheckedChange={(v) => setStudentForm((f) => ({ ...f, send_join_qr: v }))} />
                </label>
              </div>
              <Button disabled={busy} onClick={() => void createStudent()}>
                <Users className="h-4 w-4" /> {busy ? "Saving…" : "Save student"}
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
                        <div className="grid h-full place-items-center text-xs text-muted-foreground">No photo</div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-muted-foreground">{detail.year_label || "—"} · {detail.status}</div>
                      <div className="mt-1 text-sm">{detail.class_name || "No class"}{detail.teacher_name ? ` · ${detail.teacher_name}` : ""}</div>
                      <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium">
                        <Camera className="h-3.5 w-3.5" />
                        {photoBusy ? "Uploading…" : "Update photo"}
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
                    <h3 className="text-sm font-semibold">Student details</h3>
                    <div className="grid gap-2 text-sm sm:grid-cols-2">
                      <div className="rounded-xl border bg-background px-3 py-2">
                        <div className="text-xs text-muted-foreground">First name</div>
                        <div className="font-medium">{detail.first_name || "—"}</div>
                      </div>
                      <div className="rounded-xl border bg-background px-3 py-2">
                        <div className="text-xs text-muted-foreground">Last name</div>
                        <div className="font-medium">{detail.last_name || "—"}</div>
                      </div>
                      <div className="rounded-xl border bg-background px-3 py-2">
                        <div className="text-xs text-muted-foreground">Date of birth</div>
                        <div className="font-medium">{detail.date_of_birth ? new Date(detail.date_of_birth).toLocaleDateString() : "—"}</div>
                      </div>
                      <div className="rounded-xl border bg-background px-3 py-2">
                        <div className="text-xs text-muted-foreground">Country</div>
                        <div className="font-medium">{detail.country || "—"}</div>
                      </div>
                      <div className="rounded-xl border bg-background px-3 py-2 sm:col-span-2">
                        <div className="text-xs text-muted-foreground">Address</div>
                        <div className="font-medium">{detail.address || "—"}</div>
                      </div>
                    </div>
                  </section>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "Present", value: detail.present ?? 0 },
                      { label: "Absent", value: detail.absent ?? 0 },
                      { label: "Late", value: detail.late ?? 0 },
                    ].map((k) => (
                      <div key={k.label} className="rounded-2xl border bg-card p-3">
                        <div className="text-[10px] font-semibold uppercase text-muted-foreground">{k.label}</div>
                        <div className="text-xl font-bold">{k.value}</div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between rounded-2xl border bg-card px-3 py-2">
                    <div>
                      <div className="text-sm font-semibold">Attendance</div>
                      <div className="text-xs text-muted-foreground">{detail.absent ?? 0} absent · {detail.late ?? 0} late</div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setAbsencesOpen(true)}>
                      <Eye className="h-3.5 w-3.5" /> Open
                    </Button>
                  </div>

                  <section className="rounded-2xl border bg-card p-3 space-y-2">
                    <h3 className="text-sm font-semibold">Last fee</h3>
                    {detail.last_fee ? (
                      <div className="rounded-xl border bg-background px-3 py-2 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{detail.last_fee.invoice_no || "Invoice"}</span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${detail.last_fee.paid ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
                            {detail.last_fee.paid ? "Paid" : detail.last_fee.status || "Unpaid"}
                          </span>
                        </div>
                        <div className="mt-1 text-muted-foreground">
                          {detail.last_fee.amount != null ? `${detail.last_fee.amount} ${(detail.last_fee.currency || "").toUpperCase()}` : "—"}
                          {detail.last_fee.description ? ` · ${detail.last_fee.description}` : ""}
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No fee invoice linked yet.</p>
                    )}
                  </section>

                  <section className="rounded-2xl border bg-card p-3 space-y-2">
                    <h3 className="text-sm font-semibold">Parent details</h3>
                    <div className="grid gap-2 text-sm sm:grid-cols-2">
                      <div className="rounded-xl border bg-background px-3 py-2">
                        <div className="text-xs text-muted-foreground">Name</div>
                        <div className="font-medium">{detail.parent?.name || detail.guardian_name || "—"}</div>
                      </div>
                      <div className="rounded-xl border bg-background px-3 py-2">
                        <div className="text-xs text-muted-foreground">Phone</div>
                        <div className="font-medium">{detail.parent?.phone || detail.guardian_phone || "—"}</div>
                      </div>
                      <div className="rounded-xl border bg-background px-3 py-2 sm:col-span-2">
                        <div className="text-xs text-muted-foreground">Email</div>
                        <div className="font-medium break-all">{detail.parent?.email || detail.guardian_email || "—"}</div>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-2xl border bg-card p-3 space-y-2">
                    <h3 className="text-sm font-semibold">Classes & teacher</h3>
                    {(detail.classes || []).map((c) => (
                      <div key={c.class_id} className="rounded-xl border bg-background px-3 py-2 text-sm">
                        <div className="font-medium">{c.class_name}</div>
                        <div className="text-xs text-muted-foreground">
                          Teacher: {c.teacher_name || "—"} · Room: {c.room || "—"} · {c.status}
                        </div>
                      </div>
                    ))}
                    {!(detail.classes || []).length && <p className="text-sm text-muted-foreground">Not enrolled in a class yet.</p>}
                  </section>

                  {detail.notes ? (
                    <section className="rounded-2xl border bg-card p-3">
                      <h3 className="mb-1 text-sm font-semibold">Notes</h3>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap">{detail.notes}</p>
                    </section>
                  ) : null}

                  <section className="rounded-2xl border bg-card p-3 space-y-3">
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                      <Send className="h-4 w-4" /> Student login
                    </h3>
                    {detail.has_login || detail.user_id ? (
                      <p className="text-sm text-muted-foreground">
                        This pupil already has a login (user #{detail.user_id}).
                      </p>
                    ) : (
                      <>
                        <p className="text-xs text-muted-foreground">
                          Sends an invite so the pupil can open school homework and live classes with their own account.
                        </p>
                        <input
                          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                          type="email"
                          placeholder="student@email.com"
                          value={studentLoginEmail}
                          onChange={(e) => setStudentLoginEmail(e.target.value)}
                        />
                        <Button disabled={busy || !studentLoginEmail.trim()} onClick={() => void sendStudentLogin(detail.id)}>
                          <Send className="h-4 w-4" /> {busy ? "Sending…" : "Send student login invite"}
                        </Button>
                        {studentLoginPreview ? (
                          <div className="rounded-xl border bg-background p-3 text-sm space-y-2">
                            <div className="break-all text-xs text-muted-foreground">
                              {String(studentLoginPreview.invite_url || "")}
                            </div>
                            <div className="font-mono text-sm font-semibold">
                              Code: {String(studentLoginPreview.short_code || "")}
                            </div>
                            {studentLoginPreview.id ? (
                              <div className="flex flex-wrap gap-2">
                                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void resendStudentLogin()}>
                                  <MailPlus className="h-3.5 w-3.5" /> Resend
                                </Button>
                                <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => void revokeStudentLogin()}>
                                  <Ban className="h-3.5 w-3.5" /> Revoke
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
                      <QrCode className="h-4 w-4" /> Parent join QR
                    </h3>
                    <Button disabled={busy || !detail.guardian_email} onClick={() => void sendJoinQr(detail.id)}>
                      <Send className="h-4 w-4" /> {busy ? "Sending…" : "Send QR to parent"}
                    </Button>
                    {joinPreview && (
                      <div className="rounded-xl border bg-background p-3 text-sm">
                        {joinPreview.qr_image_url ? (
                          <img src={String(joinPreview.qr_image_url)} alt="Join QR" className="mx-auto mb-2 h-40 w-40 rounded-lg bg-white p-2" />
                        ) : null}
                        <div className="break-all text-xs text-muted-foreground">{String(joinPreview.join_url || "")}</div>
                        <div className="mt-1 font-mono text-sm font-semibold">Code: {String(joinPreview.join_code || "")}</div>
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
                <SheetTitle>Absences{detail ? ` — ${detail.full_name}` : ""}</SheetTitle>
              </SheetHeader>
              <div className="overflow-x-auto rounded-2xl border bg-card">
                <table className="w-full min-w-[420px] text-left text-sm">
                  <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Reason</th>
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
                          No absences recorded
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
            title="Attendance guide"
            description="Mark today’s register for a class, then review rates by class."
          >
            <ol className="list-decimal space-y-2 ps-4 text-sm text-muted-foreground">
              <li>Choose a class below.</li>
              <li>Tap Present, Late, or Absent for each student. Add a reason for late/absent if needed.</li>
              <li>Use <strong>Mark all present</strong> for a quick start, then adjust absences.</li>
              <li>Click <strong>Save today’s register</strong>. Class summaries update underneath.</li>
            </ol>
          </GuideDrawer>

          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <CheckCircle2 className="h-5 w-5 text-primary" /> Today’s register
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
                  Mark all present
                </Button>
                <Button type="button" disabled={busy || !roster.length} onClick={() => void takeAttendance()}>
                  <Save className="h-4 w-4" /> Save today’s register
                </Button>
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 text-sm font-medium">Class</div>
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
                  <p className="text-sm text-muted-foreground">Create a class first, then take attendance here.</p>
                ) : null}
              </div>
            </div>

            {roster.length ? (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:max-w-md">
                <div className="rounded-xl bg-emerald-50 px-3 py-2 text-center">
                  <div className="text-xs font-medium text-emerald-800">Present</div>
                  <div className="text-xl font-bold tabular-nums text-emerald-900">{attendanceCounts.present}</div>
                </div>
                <div className="rounded-xl bg-amber-50 px-3 py-2 text-center">
                  <div className="text-xs font-medium text-amber-800">Late</div>
                  <div className="text-xl font-bold tabular-nums text-amber-900">{attendanceCounts.late}</div>
                </div>
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-center">
                  <div className="text-xs font-medium text-rose-800">Absent</div>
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
                            ["present", "Present", "border-emerald-600 bg-emerald-600 text-white"],
                            ["late", "Late", "border-amber-600 bg-amber-600 text-white"],
                            ["absent", "Absent", "border-rose-600 bg-rose-600 text-white"],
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
                        placeholder="Reason (optional)"
                        value={markNotes[r.student_id] || ""}
                        onChange={(e) => setMarkNotes((n) => ({ ...n, [r.student_id]: e.target.value }))}
                      />
                    ) : null}
                  </div>
                );
              })}
              {takeClassId && roster.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">No students enrolled in this class yet.</p>
              ) : null}
            </div>
          </div>

          <div>
            <h2 className="mb-3 text-lg font-semibold">Class summary</h2>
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
                    Last session · {row.session_date || "not taken yet"}
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                    <div>
                      <div className="font-bold tabular-nums text-emerald-700">{row.present}</div>
                      <div className="text-muted-foreground">Present</div>
                    </div>
                    <div>
                      <div className="font-bold tabular-nums text-amber-700">{row.late}</div>
                      <div className="text-muted-foreground">Late</div>
                    </div>
                    <div>
                      <div className="font-bold tabular-nums text-rose-700">{row.absent}</div>
                      <div className="text-muted-foreground">Absent</div>
                    </div>
                    <div>
                      <div className="font-bold tabular-nums">{row.rate}</div>
                      <div className="text-muted-foreground">Rate</div>
                    </div>
                  </div>
                </button>
              ))}
              {summary.length === 0 ? (
                <div className="rounded-2xl border border-dashed px-4 py-8 text-sm text-muted-foreground sm:col-span-2 xl:col-span-3">
                  No attendance saved yet. Take today’s register above.
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

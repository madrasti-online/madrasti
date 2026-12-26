import { useEffect, useState } from "react";
import { RefreshCw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Child = {
  id: number;
  full_name: string;
  year_label?: string | null;
  school_name: string;
  class_group_id?: number | null;
  class_name?: string | null;
  teacher_name?: string | null;
  attendance_rate?: string | null;
  status: string;
  user_id?: number | null;
  has_login?: boolean;
  username?: string | null;
  family_child_id?: number | null;
};

type LinkPrompt = {
  student_id: number;
  candidates: { id: number; full_name: string }[];
};

type FamilyChild = {
  id: number;
  full_name: string;
  username?: string | null;
  has_login?: boolean;
  is_active?: boolean;
};

type AttRow = {
  date: string;
  child: string;
  session: string;
  status: string;
};

export function ParentLive({ page }: { page: "children" | "attendance" }) {
  useLang();
  const [children, setChildren] = useState<Child[]>([]);
  const [attendance, setAttendance] = useState<AttRow[]>([]);
  const [familyChildren, setFamilyChildren] = useState<FamilyChild[]>([]);
  const [assessments, setAssessments] = useState<{ id: number; child_name?: string | null; teacher_name?: string | null; starts_at?: string | null; timezone?: string | null; note?: string | null; status: string; can_join?: boolean }[]>([]);
  const [mintFor, setMintFor] = useState<number | null>(null);
  const [mintUsername, setMintUsername] = useState("");
  const [mintPassword, setMintPassword] = useState("");
  const [newChild, setNewChild] = useState({ full_name: "", username: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [linkPrompt, setLinkPrompt] = useState<LinkPrompt | null>(null);
  const [resetFor, setResetFor] = useState<number | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [usernameFor, setUsernameFor] = useState<number | null>(null);
  const [newUsername, setNewUsername] = useState("");
  const [absence, setAbsence] = useState({ student_id: "", class_group_id: "", title: "", reason: "" });
  const [classOptions, setClassOptions] = useState<{ student_id: number; class_group_id: number; label: string }[]>([]);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = {};
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const [cRes, aRes, fRes, mRes] = await Promise.all([
      fetch(`${API_BASE}/modules/academic/parent/children`, { headers: headers() }),
      fetch(`${API_BASE}/modules/academic/parent/attendance`, { headers: headers() }),
      fetch(`${API_BASE}/modules/academic/parent/family-children`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/parent/meetings`, { headers: headers() }),
    ]);
    if (!cRes.ok) throw new Error(`Children failed (${cRes.status}) — sign in as parent`);
    if (!aRes.ok) throw new Error(`Attendance failed (${aRes.status})`);
    if (!fRes.ok) throw new Error(`Family children failed (${fRes.status})`);
    const kids = (await cRes.json()) as Child[];
    setChildren(kids);
    setFamilyChildren((await fRes.json()) as FamilyChild[]);
    setAttendance((await aRes.json()) as AttRow[]);
    if (mRes.ok) {
      const meetings = (await mRes.json()) as { id: number; child_name?: string | null; teacher_name?: string | null; starts_at?: string | null; timezone?: string | null; note?: string | null; status: string; can_join?: boolean }[];
      setAssessments(meetings.filter((m) => (m.note || "").trim().toLowerCase().startsWith("assessment") && m.status !== "Declined" && m.status !== "Cancelled"));
    }
    const opts = kids
      .filter((kid) => kid.class_group_id)
      .map((kid) => ({
        student_id: kid.id,
        class_group_id: Number(kid.class_group_id),
        label: `${kid.full_name} · ${kid.class_name || "Class"}`,
      }));
    setClassOptions(opts);
    if (opts[0] && !absence.student_id) {
      setAbsence((prev) => ({
        ...prev,
        student_id: String(opts[0].student_id),
        class_group_id: String(opts[0].class_group_id),
      }));
    }
  };

  const sendAbsence = async () => {
    if (!absence.title.trim() || !absence.reason.trim()) {
      toast.error(tx("Session and reason are required", "الحصة والسبب مطلوبان"));
      return;
    }
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        session_title: absence.title.trim(),
        reason: absence.reason.trim(),
      };
      if (absence.class_group_id) body.class_group_id = Number(absence.class_group_id);
      if (absence.student_id) body.student_id = Number(absence.student_id);
      const res = await fetch(`${API_BASE}/modules/learning/absence-note`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(tx("Absence note sent to the teacher", "أُرسلت ملاحظة الغياب للمعلم"));
      setAbsence((prev) => ({ ...prev, title: "", reason: "" }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not send", "تعذّر الإرسال"));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [page]);

  const mintLogin = async (studentId: number, extra: { family_child_id?: number; create_new?: boolean } = {}) => {
    const username = mintUsername.trim().toLowerCase();
    if (username.length < 3 || mintPassword.length < 8) {
      toast.error(tx("Enter a username and a password of at least 8 characters", "أدخل اسم مستخدم وكلمة مرور من 8 أحرف على الأقل"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/parent/children/${studentId}/login`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: mintPassword, ...extra }),
      });
      const data = await res.json();
      if (res.status === 409 && data.detail?.code === "needs_child_link_confirmation") {
        setLinkPrompt({ student_id: studentId, candidates: data.detail.candidates || [] });
        return;
      }
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Login failed (${res.status})`);
      setMintFor(null);
      setLinkPrompt(null);
      setMintUsername("");
      setMintPassword("");
      toast.success(tx("Child login created", "تم إنشاء دخول الطفل"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  const saveUsername = async (familyChildId: number) => {
    if (newUsername.trim().length < 3) {
      toast.error(tx("Enter a username", "أدخل اسم مستخدم"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/parent/child-login/username`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ family_child_id: familyChildId, username: newUsername.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not save username");
      setUsernameFor(null);
      setNewUsername("");
      toast.success(tx("Username saved", "تم حفظ اسم المستخدم"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save username");
    } finally {
      setBusy(false);
    }
  };

  const resetLogin = async (familyChildId: number) => {
    if (resetPassword.length < 8) {
      toast.error(tx("Enter a password of at least 8 characters", "أدخل كلمة مرور من 8 أحرف على الأقل"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/parent/child-login/reset-password`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ family_child_id: familyChildId, password: resetPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Reset failed");
      setResetFor(null);
      setResetPassword("");
      toast.success(tx("Password updated", "تم تحديث كلمة المرور"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  const disableLogin = async (familyChildId: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/parent/child-login/disable`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ family_child_id: familyChildId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Disable failed");
      toast.success(tx("Child login disabled", "تم إيقاف دخول الطفل"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Disable failed");
    } finally {
      setBusy(false);
    }
  };

  const addChild = async () => {
    if (newChild.full_name.trim().length < 2 || newChild.username.trim().length < 3 || newChild.password.length < 8) {
      toast.error(tx("Enter the child name, username and password", "أدخل اسم الطفل واسم المستخدم وكلمة المرور"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/parent/family-children`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: newChild.full_name.trim(),
          username: newChild.username.trim(),
          password: newChild.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Could not add child (${res.status})`);
      setNewChild({ full_name: "", username: "", password: "" });
      toast.success(tx("Child added", "تمت إضافة الطفل"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add child");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{page === "children" ? tx("My children", "أطفالي") : tx("Attendance", "الحضور")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {page === "children" ? tx("Create a username and password so each child can sign in.", "أنشئ اسم مستخدم وكلمة مرور حتى يدخل كل طفل.") : tx("Attendance for your linked children.", "حضور أطفالك المرتبطين.")}
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
        </Button>
      </div>

      {page === "children" ? (
        <div className="space-y-3">
          {assessments.length > 0 ? (
            <div className="space-y-2 rounded-2xl border bg-card p-3">
              <h2 className="text-sm font-semibold">{tx("Assessment", "التقييم")}</h2>
              {assessments.map((m) => {
                const when = m.starts_at ? new Date(m.starts_at) : null;
                return (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
                  <div className="space-y-0.5">
                    <div className="font-medium">{tx("Assessment", "التقييم")}</div>
                    <div>{tx("Student", "الطالب")}: {m.child_name || "—"}</div>
                    <div>{tx("Tutor", "المعلم")}: {m.teacher_name || "—"}</div>
                    <div>{tx("Date", "التاريخ")}: {when ? when.toLocaleDateString() : "—"}</div>
                    <div>{tx("Time", "الوقت")}: {when ? when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}{m.timezone ? ` · ${m.timezone}` : ""}</div>
                    <div>{tx("Why", "السبب")}: {m.note || tx("Assessment before the tutor approves the class", "تقييم قبل موافقة المعلم على الصف")}</div>
                  </div>
                  {m.can_join ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        void fetch(`${API_BASE}/modules/ops/meetings/${m.id}/join`, { method: "POST", headers: headers() })
                          .then(async (res) => {
                            const data = await res.json().catch(() => ({}));
                            if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : tx("Join failed", "تعذّر الانضمام"));
                            if (data.classroom_url) window.open(data.classroom_url as string, "_blank", "noopener,noreferrer");
                          })
                          .catch((e) => toast.error(e instanceof Error ? e.message : tx("Join failed", "تعذّر الانضمام")));
                      }}
                    >
                      {tx("Join video call", "انضم لمكالمة الفيديو")}
                    </Button>
                  ) : null}
                </div>
                );
              })}
            </div>
          ) : null}
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[820px] text-start text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-start">{tx("Child", "الطفل")}</th>
                  <th className="px-3 py-2 text-start">{tx("School", "المدرسة")}</th>
                  <th className="px-3 py-2 text-start">{tx("Class", "الصف")}</th>
                  <th className="px-3 py-2 text-start">{tx("Teacher", "المعلم")}</th>
                  <th className="px-3 py-2 text-start">{tx("Attendance", "الحضور")}</th>
                  <th className="px-3 py-2 text-start">{tx("Login", "الدخول")}</th>
                  <th className="px-3 py-2 text-start">{tx("Status", "الحالة")}</th>
                  <th className="px-3 py-2 text-start" />
                </tr>
              </thead>
              <tbody>
                {children.map((c) => (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">
                      {c.full_name}
                      <div className="text-xs text-muted-foreground">{c.year_label || ""}</div>
                    </td>
                    <td className="px-3 py-2">{c.school_name}</td>
                    <td className="px-3 py-2">{c.class_name || "—"}</td>
                    <td className="px-3 py-2">{c.teacher_name || "—"}</td>
                    <td className="px-3 py-2">{c.attendance_rate || "—"}</td>
                    <td className="px-3 py-2">
                      {c.username
                        ? c.username
                        : c.has_login || c.user_id
                          ? tx("Login ready, username missing", "الدخول جاهز واسم المستخدم غير موجود")
                          : tx("No login", "لا يوجد دخول")}
                    </td>
                    <td className="px-3 py-2">{c.status}</td>
                    <td className="px-3 py-2 text-end">
                      {!(c.has_login || c.user_id) ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setMintFor(c.id);
                            setMintUsername("");
                            setMintPassword("");
                          }}
                        >
                          <Send className="h-3.5 w-3.5" /> {tx("Create login", "إنشاء دخول")}
                        </Button>
                      ) : c.family_child_id ? (
                        <div className="flex justify-end gap-2">
                          {!c.username ? (
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setUsernameFor(c.family_child_id!); setNewUsername(""); }}>
                              {tx("Set username", "تعيين اسم المستخدم")}
                            </Button>
                          ) : null}
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => { setResetFor(c.family_child_id!); setResetPassword(""); }}>
                            {tx("Reset password", "إعادة كلمة المرور")}
                          </Button>
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void disableLogin(c.family_child_id!)}>
                            {tx("Disable", "إيقاف")}
                          </Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
                {children.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                      {tx("No children linked yet — join a school with a QR/code, or ask the school to set your email as guardian.", "لا يوجد أطفال مرتبطون بعد — انضم إلى مدرسة برمز QR أو رمز الدعوة، أو اطلب من المدرسة إضافة بريدك كولي أمر.")}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          {linkPrompt ? (
            <div className="rounded-2xl border bg-card p-4 space-y-3">
              <h2 className="text-sm font-semibold">{tx("Confirm which child this is", "أكد أي طفل هذا")}</h2>
              <div className="flex flex-wrap gap-2">
                {linkPrompt.candidates.map((candidate) => (
                  <Button key={candidate.id} size="sm" disabled={busy} onClick={() => void mintLogin(linkPrompt.student_id, { family_child_id: candidate.id })}>
                    {candidate.full_name}
                  </Button>
                ))}
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void mintLogin(linkPrompt.student_id, { create_new: true })}>
                  {tx("Create a new child", "إنشاء طفل جديد")}
                </Button>
              </div>
            </div>
          ) : null}

          {usernameFor != null ? (
            <div className="rounded-2xl border bg-card p-4 space-y-3">
              <h2 className="text-sm font-semibold">{tx("Set child username", "تعيين اسم مستخدم الطفل")}</h2>
              <input className="rounded-md border bg-background px-3 py-2 text-sm" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} />
              <div className="flex gap-2">
                <Button disabled={busy} onClick={() => void saveUsername(usernameFor)}>{tx("Save username", "حفظ اسم المستخدم")}</Button>
                <Button variant="ghost" onClick={() => setUsernameFor(null)}>{tx("Cancel", "إلغاء")}</Button>
              </div>
            </div>
          ) : null}

          {resetFor != null ? (
            <div className="rounded-2xl border bg-card p-4 space-y-3">
              <h2 className="text-sm font-semibold">{tx("Reset child password", "إعادة كلمة مرور الطفل")}</h2>
              <input className="rounded-md border bg-background px-3 py-2 text-sm" type="password" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} />
              <div className="flex gap-2">
                <Button disabled={busy} onClick={() => void resetLogin(resetFor)}>{tx("Save password", "حفظ كلمة المرور")}</Button>
                <Button variant="ghost" onClick={() => setResetFor(null)}>{tx("Cancel", "إلغاء")}</Button>
              </div>
            </div>
          ) : null}

          {mintFor != null ? (
            <div className="rounded-2xl border bg-card p-4 space-y-3">
              <h2 className="text-sm font-semibold">
                {tx("Create child login", "إنشاء دخول الطفل")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {tx(
                  "The child signs in with this username and password. No child email is needed.",
                  "يدخل الطفل باسم المستخدم وكلمة المرور. لا حاجة لبريد الطفل.",
                )}
              </p>
              <input
                className="w-full max-w-md rounded-md border bg-background px-3 py-2 text-sm"
                placeholder={tx("Username", "اسم المستخدم")}
                value={mintUsername}
                onChange={(e) => setMintUsername(e.target.value)}
              />
              <input
                className="w-full max-w-md rounded-md border bg-background px-3 py-2 text-sm"
                type="password"
                placeholder={tx("Password", "كلمة المرور")}
                value={mintPassword}
                onChange={(e) => setMintPassword(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy} onClick={() => void mintLogin(mintFor)}>
                  <Send className="h-4 w-4" /> {busy ? tx("Saving…", "جارٍ الحفظ…") : tx("Create login", "إنشاء دخول")}
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => setMintFor(null)}>
                  {tx("Cancel", "إلغاء")}
                </Button>
              </div>
            </div>
          ) : null}

          <div className="rounded-2xl border bg-card p-4 space-y-3">
            <h2 className="text-sm font-semibold">{tx("Add a child", "إضافة طفل")}</h2>
            <p className="text-xs text-muted-foreground">
              {tx(
                "Your parent email stays on the account. The child gets a username and password.",
                "يبقى بريد ولي الأمر على الحساب. يحصل الطفل على اسم مستخدم وكلمة مرور.",
              )}
            </p>
            <div className="grid gap-2 md:grid-cols-3">
              <input
                className="rounded-md border bg-background px-3 py-2 text-sm"
                placeholder={tx("Child name", "اسم الطفل")}
                value={newChild.full_name}
                onChange={(e) => setNewChild((prev) => ({ ...prev, full_name: e.target.value }))}
              />
              <input
                className="rounded-md border bg-background px-3 py-2 text-sm"
                placeholder={tx("Username", "اسم المستخدم")}
                value={newChild.username}
                onChange={(e) => setNewChild((prev) => ({ ...prev, username: e.target.value }))}
              />
              <input
                className="rounded-md border bg-background px-3 py-2 text-sm"
                type="password"
                placeholder={tx("Password", "كلمة المرور")}
                value={newChild.password}
                onChange={(e) => setNewChild((prev) => ({ ...prev, password: e.target.value }))}
              />
            </div>
            <Button disabled={busy} onClick={() => void addChild()}>
              {tx("Add child", "إضافة طفل")}
            </Button>
            {familyChildren.filter((child) => !children.some((kid) => kid.full_name === child.full_name)).length > 0 ? (
              <ul className="text-sm text-muted-foreground">
                {familyChildren
                  .filter((child) => !children.some((kid) => kid.full_name === child.full_name))
                  .map((child) => (
                    <li key={child.id} className="flex flex-wrap items-center gap-2">
                      <span>
                        {child.full_name}
                        {child.username ? ` · ${child.username}` : child.has_login ? ` · ${tx("username missing", "اسم المستخدم غير موجود")}` : ""}
                        {child.has_login && child.is_active === false ? ` · ${tx("disabled", "موقوف")}` : ""}
                      </span>
                      {child.has_login && !child.username ? (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => { setUsernameFor(child.id); setNewUsername(""); }}>
                          {tx("Set username", "تعيين اسم المستخدم")}
                        </Button>
                      ) : null}
                      {child.has_login ? (
                        <>
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => { setResetFor(child.id); setResetPassword(""); }}>
                            {tx("Reset password", "إعادة كلمة المرور")}
                          </Button>
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void disableLogin(child.id)}>
                            {tx("Disable", "إيقاف")}
                          </Button>
                        </>
                      ) : null}
                    </li>
                  ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border bg-card p-4 space-y-3">
            <h2 className="font-semibold">{tx("Send absence note", "أرسل ملاحظة غياب")}</h2>
            <p className="text-xs text-muted-foreground">
              {tx("Teachers see this in Messages.", "يظهر للمعلمين في الرسائل.")}
            </p>
            {classOptions.length ? (
              <label className="block text-sm font-semibold">
                {tx("Child / class", "الطفل / الصف")}
                <select
                  className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
                  value={`${absence.student_id}:${absence.class_group_id}`}
                  onChange={(e) => {
                    const [sid, cid] = e.target.value.split(":");
                    setAbsence((prev) => ({ ...prev, student_id: sid || "", class_group_id: cid || "" }));
                  }}
                >
                  {classOptions.map((o) => (
                    <option key={`${o.student_id}-${o.class_group_id}`} value={`${o.student_id}:${o.class_group_id}`}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="block text-sm font-semibold">
              {tx("Session / day", "الحصة / اليوم")}
              <input
                className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
                value={absence.title}
                onChange={(e) => setAbsence((prev) => ({ ...prev, title: e.target.value }))}
                placeholder={tx("e.g. Tuesday Tajweed", "مثال: تجويد الثلاثاء")}
              />
            </label>
            <label className="block text-sm font-semibold">
              {tx("Reason", "السبب")}
              <input
                className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
                value={absence.reason}
                onChange={(e) => setAbsence((prev) => ({ ...prev, reason: e.target.value }))}
                placeholder={tx("Unwell / family appointment…", "مرض / موعد عائلي…")}
              />
            </label>
            <Button disabled={busy} onClick={() => void sendAbsence()}>
              <Send className="h-4 w-4" /> {tx("Send to teacher", "أرسل للمعلم")}
            </Button>
          </div>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[640px] text-start text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-start">{tx("Date", "التاريخ")}</th>
                  <th className="px-3 py-2 text-start">{tx("Child", "الطفل")}</th>
                  <th className="px-3 py-2 text-start">{tx("Session", "الحصة")}</th>
                  <th className="px-3 py-2 text-start">{tx("Status", "الحالة")}</th>
                </tr>
              </thead>
              <tbody>
                {attendance.map((r, i) => (
                  <tr key={`${r.date}-${r.child}-${i}`} className="border-b last:border-0">
                    <td className="px-3 py-2">{r.date}</td>
                    <td className="px-3 py-2 font-medium">{r.child}</td>
                    <td className="px-3 py-2">{r.session}</td>
                    <td className="px-3 py-2 capitalize">{r.status}</td>
                  </tr>
                ))}
                {attendance.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">
                      {tx("No attendance records yet.", "لا سجلات حضور بعد.")}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

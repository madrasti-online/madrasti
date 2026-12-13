import { useEffect, useState } from "react";
import { Camera, RefreshCw, Save, Send, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE, mediaUrl } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang, type Lang } from "@/lib/i18n";

type Page = "myschools" | "courses" | "messages" | "account";

type DocRow = { kind: string; name: string; status: string };

const DOC_SLOTS: Record<string, { kind: string; label: string }[]> = {
  teacher: [
    { kind: "dbs", label: "Enhanced DBS certificate" },
    { kind: "id", label: "Photo ID" },
    { kind: "rtw", label: "Right to work" },
    { kind: "cert", label: "Teaching qualification" },
    { kind: "safe", label: "Safeguarding training" },
  ],
  parent: [{ kind: "registration", label: "Registration documents" }],
  student: [
    { kind: "certificate", label: "Certificate" },
    { kind: "course", label: "Course documents" },
  ],
};

function headers(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function ParentExtras({ page }: { page: Page }) {
  const { t, setLang } = useLang();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [account, setAccount] = useState({
    full_name: "",
    preferred_language: "en",
    email: "",
    avatar_url: "" as string | null,
    membership_roles: [] as string[],
  });
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [docRole, setDocRole] = useState<string | null>(null);
  const [msg, setMsg] = useState({ recipient_email: "", subject: "", body: "", related_child: "" });
  const [uploading, setUploading] = useState(false);

  const loadDocs = async (roles: string[]) => {
    const role =
      roles.includes("teacher") || roles.includes("assistant")
        ? "teacher"
        : roles.includes("student")
          ? "student"
          : roles.includes("parent") || roles.length === 0
            ? "parent"
            : null;
    setDocRole(role);
    if (!role) {
      setDocs([]);
      return;
    }
    const res = await fetch(`${API_BASE}/modules/ops/account/documents/${role}`, { headers: headers() });
    if (!res.ok) {
      setDocs([]);
      return;
    }
    setDocs((await res.json()) as DocRow[]);
  };

  const load = async () => {
    if (page === "account") {
      const res = await fetch(`${API_BASE}/modules/ops/account`, { headers: headers() });
      if (!res.ok) throw new Error(`Account failed (${res.status})`);
      const a = (await res.json()) as {
        full_name: string;
        preferred_language: string;
        email: string;
        avatar_url?: string | null;
        membership_roles?: string[];
        is_tutor?: boolean;
      };
      const roles = a.membership_roles || [];
      setAccount({
        full_name: a.full_name,
        preferred_language: a.preferred_language || "en",
        email: a.email,
        avatar_url: a.avatar_url || null,
        membership_roles: roles,
      });
      // School memberships use account/documents even if the user also has a tutor profile.
      // Tutor-only accounts upload verification files on TutorOps profile via /tutor/media.
      const hasSchoolDocs =
        roles.includes("teacher") ||
        roles.includes("assistant") ||
        roles.includes("student") ||
        roles.includes("parent") ||
        (!a.is_tutor && roles.length === 0);
      if (hasSchoolDocs) await loadDocs(roles);
      else {
        setDocRole(null);
        setDocs([]);
      }
      return;
    }
    const path =
      page === "myschools"
        ? "/modules/ops/parent/schools"
        : page === "courses"
          ? "/modules/ops/parent/courses"
          : "/modules/ops/messages";
    const res = await fetch(`${API_BASE}${path}`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setRows((await res.json()) as Record<string, unknown>[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [page]);

  const saveAccount = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/account`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ full_name: account.full_name, preferred_language: account.preferred_language }),
    });
    if (!res.ok) throw new Error("Save failed");
    if (account.preferred_language === "ar" || account.preferred_language === "en") setLang(account.preferred_language as Lang);
    toast.success(t("Account updated"));
  };

  const uploadAvatar = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${API_BASE}/modules/ops/account/avatar`, {
        method: "POST",
        headers: headers(false),
        body: form,
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Upload failed");
      const out = (await res.json()) as { avatar_url?: string };
      setAccount((a) => ({ ...a, avatar_url: out.avatar_url || a.avatar_url }));
      toast.success(t("Photo updated"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const uploadDocument = async (kind: string, file: File | null) => {
    if (!file || !docRole) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(
        `${API_BASE}/modules/ops/account/documents/${docRole}/${encodeURIComponent(kind)}`,
        { method: "POST", headers: headers(false), body: form },
      );
      if (!res.ok) throw new Error((await res.json()).detail || "Upload failed");
      toast.success(t("Document uploaded"));
      await loadDocs(account.membership_roles);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const sendMessage = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/messages`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(msg),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Send failed");
    toast.success("Message sent");
    setMsg({ recipient_email: "", subject: "", body: "", related_child: "" });
    await load();
  };

  if (page === "account") {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold">{t("Account")}</h1>
        <div className="grid max-w-xl gap-3 rounded-2xl border bg-card p-4">
          <div className="flex items-center gap-4">
            <div className="h-20 w-20 overflow-hidden rounded-2xl border bg-muted">
              {mediaUrl(account.avatar_url) ? (
                <img src={mediaUrl(account.avatar_url)!} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="grid h-full place-items-center text-xs text-muted-foreground">{t("No photo")}</div>
              )}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <Camera className="h-4 w-4" />
              {uploading ? t("Uploading…") : t("Change photo")}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                disabled={uploading}
                onChange={(e) => void uploadAvatar(e.target.files?.[0] || null)}
              />
            </label>
          </div>
          <label className="text-sm">{t("Email")}<input className="mt-1 w-full rounded-md border px-3 py-2 bg-muted" value={account.email} disabled /></label>
          <label className="text-sm">{t("Full name")}<input className="mt-1 w-full rounded-md border px-3 py-2" value={account.full_name} onChange={(e) => setAccount({ ...account, full_name: e.target.value })} /></label>
          <label className="text-sm">{t("Language")}
            <select className="mt-1 w-full rounded-md border px-3 py-2" value={account.preferred_language} onChange={(e) => {
              setAccount({ ...account, preferred_language: e.target.value });
              if (e.target.value === "ar" || e.target.value === "en") setLang(e.target.value as Lang);
            }}>
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </label>
          <Button onClick={() => void saveAccount().catch((e) => toast.error(String(e)))}><Save className="h-4 w-4" /> {t("Save")}</Button>
        </div>
        {docRole && DOC_SLOTS[docRole] ? (
          <div className="max-w-xl space-y-3 rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">{t("Documents")}</h2>
            <p className="text-sm text-muted-foreground">
              {tx("Upload PDF or photo files for verification.", "ارفع ملفات PDF أو صوراً للتحقق.")}
            </p>
            <div className="grid gap-2">
              {DOC_SLOTS[docRole].map((slot) => {
                const uploaded = docs.find((d) => d.kind === slot.kind);
                return (
                  <div key={slot.kind} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm">
                    <div>
                      <div className="font-medium">{slot.label}</div>
                      <div className="text-xs text-muted-foreground">
                        {uploaded?.status === "uploaded" ? uploaded.name : tx("Not uploaded", "غير مرفوع")}
                      </div>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
                      <Upload className="h-3.5 w-3.5" />
                      {uploading ? t("Uploading…") : uploaded ? tx("Replace", "استبدال") : tx("Upload", "رفع")}
                      <input
                        type="file"
                        accept="application/pdf,image/*"
                        className="hidden"
                        disabled={uploading}
                        onChange={(e) => void uploadDocument(slot.kind, e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">
            {page === "myschools" ? tx("My schools", "مدارسي") : page === "courses" ? tx("Courses & classes", "المقررات والحصص") : tx("Messages", "الرسائل")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{tx("Updates for your linked children.", "مستجدات أطفالك المرتبطين.")}</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
        </Button>
      </div>

      {page === "messages" && (
        <div className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-2">
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="To email" value={msg.recipient_email} onChange={(e) => setMsg({ ...msg, recipient_email: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Child (optional)" value={msg.related_child} onChange={(e) => setMsg({ ...msg, related_child: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm md:col-span-2" placeholder="Subject" value={msg.subject} onChange={(e) => setMsg({ ...msg, subject: e.target.value })} />
          <textarea className="rounded-md border px-3 py-2 text-sm md:col-span-2" rows={3} placeholder="Message" value={msg.body} onChange={(e) => setMsg({ ...msg, body: e.target.value })} />
          <Button disabled={!msg.recipient_email || !msg.subject || !msg.body} onClick={() => void sendMessage().catch((e) => toast.error(String(e)))}>
            <Send className="h-4 w-4" /> Send
          </Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[560px] text-start text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            {page === "myschools" && (
              <tr>
                <th className="px-3 py-2">School</th>
                <th className="px-3 py-2">City</th>
                <th className="px-3 py-2">Children</th>
              </tr>
            )}
            {page === "courses" && (
              <tr>
                <th className="px-3 py-2 text-start">{tx("Child", "الطفل")}</th>
                <th className="px-3 py-2 text-start">{tx("Class", "الصف")}</th>
                <th className="px-3 py-2 text-start">{tx("Teacher", "المعلم")}</th>
                <th className="px-3 py-2 text-start">{tx("Status", "الحالة")}</th>
              </tr>
            )}
            {page === "messages" && (
              <tr>
                <th className="px-3 py-2">Subject</th>
                <th className="px-3 py-2">With</th>
                <th className="px-3 py-2">When</th>
              </tr>
            )}
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={String(r.id ?? i)} className="border-b last:border-0">
                {page === "myschools" && (
                  <>
                    <td className="px-3 py-2 font-medium">{String(r.name)}</td>
                    <td className="px-3 py-2">{String(r.city || "—")}</td>
                    <td className="px-3 py-2">{Array.isArray(r.children) ? (r.children as string[]).join(", ") : "—"}</td>
                  </>
                )}
                {page === "courses" && (
                  <>
                    <td className="px-3 py-2 font-medium">{String(r.student)}</td>
                    <td className="px-3 py-2">{String(r.class_name)}{r.year_label ? ` · ${r.year_label}` : ""}</td>
                    <td className="px-3 py-2">{String(r.teacher_name || "—")}</td>
                    <td className="px-3 py-2">{String(r.status)}</td>
                  </>
                )}
                {page === "messages" && (
                  <>
                    <td className="px-3 py-2">
                      <div className="font-medium">{String(r.subject)}</div>
                      <div className="text-xs text-muted-foreground line-clamp-1">{String(r.body)}</div>
                    </td>
                    <td className="px-3 py-2 text-xs">{r.mine ? `To ${r.recipient_email}` : "Inbox"}</td>
                    <td className="px-3 py-2 text-xs">{String(r.created_at || "").slice(0, 16).replace("T", " ")}</td>
                  </>
                )}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td className="px-3 py-8 text-center text-muted-foreground" colSpan={4}>{tx("Nothing here yet.", "لا يوجد شيء هنا بعد.")}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

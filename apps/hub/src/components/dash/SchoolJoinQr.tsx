import { useEffect, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type JoinInfo = {
  organisation_id: number;
  school_name: string;
  join_code: string;
  join_url: string;
};

export function SchoolJoinQr() {
  useLang();
  const [info, setInfo] = useState<JoinInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkPassword, setLinkPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = {};
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/academic/join-code`, { headers: headers() });
    if (!res.ok) throw new Error(`${tx("Load failed", "فشل التحميل")} (${res.status})`);
    setInfo((await res.json()) as JoinInfo);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
  }, []);

  const rotate = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/join-code/rotate`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `${tx("Failed", "فشل")} (${res.status})`);
      setInfo(data as JoinInfo);
      toast.success(tx("Join code rotated", "تم تدوير رمز الانضمام"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Rotate failed", "فشل التدوير"));
    } finally {
      setBusy(false);
    }
  };

  const saveLinkPassword = async () => {
    const pw = linkPassword.trim();
    if (pw.length < 4) {
      toast.error(tx("Use at least 4 characters", "استخدم 4 أحرف على الأقل"));
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/join-code/link-password`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ password: pw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || `${tx("Failed", "فشل")} (${res.status})`);
      toast.success(tx("Join link password saved", "حُفظت كلمة مرور رابط الانضمام"));
      setLinkPassword("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "فشل الحفظ"));
    } finally {
      setPasswordBusy(false);
    }
  };

  const qrSrc = info
    ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(info.join_url)}`
    : "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Join QR", "رمز الانضمام")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {tx(
              "Parents scan this code (or enter it) to join your school. Phase 3 parent network.",
              "يمسح أولياء الأمور هذا الرمز (أو يُدخلونه) للانضمام إلى مدرستك. شبكة أولياء الأمور — المرحلة 3.",
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => void rotate()}>
            {tx("Rotate code", "تدوير الرمز")}
          </Button>
        </div>
      </div>

      {info ? (
        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          <div className="rounded-2xl border bg-card p-4">
            <img src={qrSrc} alt={`${tx("QR for", "رمز QR لـ")} ${info.school_name}`} className="mx-auto h-60 w-60 rounded-xl bg-white p-2" />
          </div>
          <div className="space-y-4 rounded-2xl border bg-card p-5">
            <div>
              <div className="text-xs font-bold uppercase text-muted-foreground">{tx("School", "المدرسة")}</div>
              <div className="mt-1 text-lg font-semibold">{info.school_name}</div>
            </div>
            <div>
              <div className="text-xs font-bold uppercase text-muted-foreground">{tx("Join code", "رمز الانضمام")}</div>
              <div className="mt-1 font-mono text-3xl font-extrabold tracking-widest">{info.join_code}</div>
            </div>
            <div>
              <div className="text-xs font-bold uppercase text-muted-foreground">{tx("Join link", "رابط الانضمام")}</div>
              <div className="mt-1 break-all text-sm text-muted-foreground">{info.join_url}</div>
            </div>
            <Button
              type="button"
              onClick={() =>
                void navigator.clipboard.writeText(info.join_url).then(() => toast.message(tx("Link copied", "نُسخ الرابط")))
              }
            >
              <Copy className="h-4 w-4" /> {tx("Copy join link", "نسخ رابط الانضمام")}
            </Button>
            <div className="rounded-xl border p-3 space-y-2">
              <div className="text-xs font-bold uppercase text-muted-foreground">{tx("Optional link password", "كلمة مرور اختيارية للرابط")}</div>
              <p className="text-xs text-muted-foreground">
                {tx(
                  "Parents must enter this PIN when joining with the code or QR (same as the phone app).",
                  "يجب على أولياء الأمور إدخال هذا الرمز السري عند الانضمام بالرمز أو QR (كما في تطبيق الهاتف).",
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  className="min-w-[160px] flex-1 rounded-md border px-3 py-2 text-sm"
                  type="password"
                  value={linkPassword}
                  onChange={(e) => setLinkPassword(e.target.value)}
                  placeholder={tx("Min 4 characters", "4 أحرف على الأقل")}
                  autoComplete="new-password"
                />
                <Button type="button" variant="outline" disabled={passwordBusy} onClick={() => void saveLinkPassword()}>
                  {tx("Save PIN", "حفظ الرمز السري")}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{tx("Loading…", "جاري التحميل…")}</p>
      )}
    </div>
  );
}

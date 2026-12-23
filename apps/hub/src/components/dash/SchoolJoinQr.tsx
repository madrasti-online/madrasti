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
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setInfo((await res.json()) as JoinInfo);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const rotate = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/join-code/rotate`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      setInfo(data as JoinInfo);
      toast.success("Join code rotated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Rotate failed");
    } finally {
      setBusy(false);
    }
  };

  const saveLinkPassword = async () => {
    const pw = linkPassword.trim();
    if (pw.length < 4) {
      toast.error("Use at least 4 characters");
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
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success("Join link password saved");
      setLinkPassword("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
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
            Parents scan this code (or enter it) to join your school. Phase 3 parent network.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => void rotate()}>
            Rotate code
          </Button>
        </div>
      </div>

      {info ? (
        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          <div className="rounded-2xl border bg-card p-4">
            <img src={qrSrc} alt={`QR for ${info.school_name}`} className="mx-auto h-60 w-60 rounded-xl bg-white p-2" />
          </div>
          <div className="space-y-4 rounded-2xl border bg-card p-5">
            <div>
              <div className="text-xs font-bold uppercase text-muted-foreground">School</div>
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
                void navigator.clipboard.writeText(info.join_url).then(() => toast.message("Link copied"))
              }
            >
              <Copy className="h-4 w-4" /> Copy join link
            </Button>
            <div className="rounded-xl border p-3 space-y-2">
              <div className="text-xs font-bold uppercase text-muted-foreground">Optional link password</div>
              <p className="text-xs text-muted-foreground">
                Parents must enter this PIN when joining with the code or QR (same as the phone app).
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  className="min-w-[160px] flex-1 rounded-md border px-3 py-2 text-sm"
                  type="password"
                  value={linkPassword}
                  onChange={(e) => setLinkPassword(e.target.value)}
                  placeholder="Min 4 characters"
                  autoComplete="new-password"
                />
                <Button type="button" variant="outline" disabled={passwordBusy} onClick={() => void saveLinkPassword()}>
                  Save PIN
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}
    </div>
  );
}

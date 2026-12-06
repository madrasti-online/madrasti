import { useCallback, useEffect, useState } from "react";
import { Ban, CheckCircle2, Lock, PlayCircle, ShieldAlert, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { adminApi, fmtDate } from "@/lib/admin-api";

type Control = {
  id: number;
  name: string;
  is_listed: boolean;
  suspension: { reason: string; suspended_by: string | null; suspended_at: string | null; was_listed: boolean } | null;
  gates: {
    management: boolean;
    hr_finance: string;
    online_classes: boolean;
    interactive_learning: string;
    demo: boolean;
  };
  subscription: { plan: string; status: string; renews_on: string | null; amount: number } | null;
  counts: { members: number; students: number };
  modules: { code: string; name: string; description: string | null; kind: string; enabled: boolean; locked: boolean }[];
};

function Gate({ label, state }: { label: string; state: "open" | "export_only" | "locked" }) {
  const Icon = state === "open" ? CheckCircle2 : state === "export_only" ? Lock : XCircle;
  const tone =
    state === "open" ? "text-emerald-600" : state === "export_only" ? "text-amber-600" : "text-muted-foreground";
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm">
      <span>{label}</span>
      <span className={`flex items-center gap-1 text-xs font-semibold ${tone}`}>
        <Icon className="h-4 w-4" />
        {state === "open" ? "Open" : state === "export_only" ? "Export only" : "Closed"}
      </span>
    </div>
  );
}

export function AdminSchoolAccess({ schoolId, onChanged }: { schoolId: number; onChanged?: () => void }) {
  const [c, setC] = useState<Control | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setC(await adminApi<Control>(`/admin/schools/${schoolId}/control`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load access");
    }
  }, [schoolId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (path: string, body: unknown, ok: string) => {
    setBusy(true);
    try {
      setC(await adminApi<Control>(path, { method: "POST", body }));
      toast.success(ok);
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  if (!c) return <p className="text-sm text-muted-foreground">Loading access…</p>;

  const bool = (v: boolean) => (v ? "open" : "locked") as "open" | "locked";
  const mode = (v: string) => (v === "open" || v === "export_only" ? v : "locked") as "open" | "export_only" | "locked";

  return (
    <div className="space-y-5">
      {c.suspension ? (
        <div className="space-y-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-red-900">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0" />
            <div>
              <p className="font-semibold">This school is suspended</p>
              <p className="text-sm">Reason: {c.suspension.reason}</p>
              <p className="text-xs opacity-80">
                By {c.suspension.suspended_by || "admin"} on {fmtDate(c.suspension.suspended_at, true)}. Staff cannot open
                school tools, Quran or live classes, and the school is hidden from the directory.
              </p>
            </div>
          </div>
          <Button
            disabled={busy}
            onClick={() =>
              window.confirm(`Lift the suspension of ${c.name}?`) &&
              void run(`/admin/schools/${schoolId}/unsuspend`, {}, "Suspension lifted")
            }
          >
            <PlayCircle className="h-4 w-4" /> Lift suspension
            {c.suspension.was_listed ? " (and list again)" : ""}
          </Button>
        </div>
      ) : (
        <div className="space-y-2 rounded-2xl border p-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <Ban className="h-4 w-4" /> Suspend school
          </h3>
          <p className="text-sm text-muted-foreground">
            Switches off every school tool for its {c.counts.members} staff and family accounts and hides it from the
            directory. Nothing is deleted; you can lift it at any time.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              className="min-w-[240px] flex-1 rounded-xl border bg-background px-3 py-2 text-sm"
              placeholder="Reason (shown in the activity log)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <Button
              variant="destructive"
              disabled={busy || reason.trim().length < 3}
              onClick={() =>
                window.confirm(`Suspend ${c.name}? Staff will lose access straight away.`) &&
                void run(`/admin/schools/${schoolId}/suspend`, { reason: reason.trim() }, "School suspended").then(() =>
                  setReason(""),
                )
              }
            >
              <Ban className="h-4 w-4" /> Suspend
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-2 rounded-2xl border p-4">
        <h3 className="font-semibold">What this school can use right now</h3>
        <p className="text-xs text-muted-foreground">
          {c.subscription
            ? `Plan ${c.subscription.plan} · ${c.subscription.status}${c.subscription.renews_on ? ` · renews ${c.subscription.renews_on}` : ""}`
            : "No subscription"}
          {c.gates.demo ? " · demo school (always open)" : ""} · {c.counts.students} students
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Gate label="School tools & family apps" state={bool(c.gates.management)} />
          <Gate label="HR & Finance" state={mode(c.gates.hr_finance)} />
          <Gate label="Live online classes" state={bool(c.gates.online_classes)} />
          <Gate label="Interactive Learning" state={mode(c.gates.interactive_learning)} />
        </div>
        <p className="text-[11px] text-muted-foreground">
          These follow the subscription (change it in the Subscription tab) and the suspension above.
        </p>
      </div>

      <div className="space-y-2 rounded-2xl border p-4">
        <h3 className="font-semibold">Add-on modules</h3>
        {c.modules.length ? (
          <ul className="divide-y">
            {c.modules.map((m) => (
              <li key={m.code} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{m.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {m.description || m.code}
                    {m.locked ? " · always on" : m.kind === "paid" ? " · paid add-on" : ""}
                  </p>
                </div>
                <Switch
                  checked={m.enabled}
                  disabled={busy || m.locked}
                  onCheckedChange={(v) =>
                    void run(`/admin/schools/${schoolId}/modules/${encodeURIComponent(m.code)}`, { enabled: v }, `${m.name} ${v ? "on" : "off"}`)
                  }
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No add-on modules defined.</p>
        )}
      </div>
    </div>
  );
}

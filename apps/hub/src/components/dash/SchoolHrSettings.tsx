import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { Link } from "@tanstack/react-router";
import { tx, useLang } from "@/lib/i18n";

type Staff = {
  user_id: number;
  full_name: string;
  role: string;
  department?: string | null;
  designation?: string | null;
  shift_name?: string | null;
  working_hours?: string | null;
  contract_notes?: string | null;
};

type PaySettings = {
  payment_gateway_mode: string;
  school_stripe_publishable?: string | null;
  has_school_stripe_secret?: boolean;
  school_paypal_client_id?: string | null;
  has_school_paypal_secret?: boolean;
};

export function SchoolHrSettings() {
  useLang();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [pay, setPay] = useState<PaySettings | null>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [profile, setProfile] = useState({ department: "", designation: "", shift_name: "", working_hours: "", contract_notes: "" });
  const [gateway, setGateway] = useState({
    payment_gateway_mode: "platform",
    school_stripe_publishable: "",
    school_stripe_secret: "",
    school_paypal_client_id: "",
    school_paypal_secret: "",
  });
  const [busy, setBusy] = useState(false);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAccessToken();
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const load = async () => {
    const [s, p] = await Promise.all([
      fetch(`${API_BASE}/modules/hr_finance/staff-profiles`, { headers: headers() }),
      fetch(`${API_BASE}/modules/hr_finance/payment-settings`, { headers: headers() }),
    ]);
    const sd = await s.json();
    const pd = await p.json();
    if (!s.ok) throw new Error(sd.detail || "Staff failed");
    if (!p.ok) throw new Error(pd.detail || "Settings failed");
    setStaff(sd as Staff[]);
    setPay(pd as PaySettings);
    setGateway((g) => ({
      ...g,
      payment_gateway_mode: pd.payment_gateway_mode || "platform",
      school_stripe_publishable: pd.school_stripe_publishable || "",
      school_paypal_client_id: pd.school_paypal_client_id || "",
    }));
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const openStaff = (row: Staff) => {
    setSelected(row.user_id);
    setProfile({
      department: row.department || "",
      designation: row.designation || "",
      shift_name: row.shift_name || "",
      working_hours: row.working_hours || "",
      contract_notes: row.contract_notes || "",
    });
    setOpen(true);
  };

  const saveProfile = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/staff-profiles`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({ user_id: selected, ...profile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Save failed");
      toast.success("Staff profile saved");
      setOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const saveGateway = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/payment-settings`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify(gateway),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Save failed");
      toast.success("Payment settings saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{tx("HR & Finance settings", "إعدادات الموارد البشرية والمالية")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{tx("Departments, contracts, shifts and payment gateway.", "الأقسام والعقود والورديات وبوابة الدفع.")}</p>
      </div>

      <section className="rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Staff HR profiles</h2>
            <p className="text-sm text-muted-foreground">
              Roles are created in{" "}
              <Link to="/dashboard/$page" params={{ page: "staff" }} className="font-semibold text-primary">People → Staff</Link>
              {" "}(admin, manager, teacher, accountant, assistant).
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/dashboard/$page" params={{ page: "staff" }}>Create staff</Link>
          </Button>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Name</th>
                <th className="px-2 py-2">Role</th>
                <th className="px-2 py-2">Department</th>
                <th className="px-2 py-2">Designation</th>
                <th className="px-2 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.user_id} className="border-b last:border-0">
                  <td className="px-2 py-2 font-medium">{s.full_name}</td>
                  <td className="px-2 py-2 capitalize">{s.role.replace(/_/g, " ")}</td>
                  <td className="px-2 py-2">{s.department || "—"}</td>
                  <td className="px-2 py-2">{s.designation || "—"}</td>
                  <td className="px-2 py-2">
                    <button type="button" className="text-primary" onClick={() => openStaff(s)}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">Payment gateway</h2>
        <div className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
          <div>
            <div className="text-sm font-semibold">Use school’s own gateway</div>
            <div className="text-xs text-muted-foreground">Off keeps Madrasti platform Stripe / PayPal</div>
          </div>
          <Switch
            checked={gateway.payment_gateway_mode === "school"}
            onCheckedChange={(on) => setGateway({ ...gateway, payment_gateway_mode: on ? "school" : "platform" })}
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm font-semibold">
            Stripe publishable
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={gateway.school_stripe_publishable} onChange={(e) => setGateway({ ...gateway, school_stripe_publishable: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Stripe secret {pay?.has_school_stripe_secret ? "(saved)" : ""}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="password" value={gateway.school_stripe_secret} onChange={(e) => setGateway({ ...gateway, school_stripe_secret: e.target.value })} placeholder="Leave blank to keep" />
          </label>
          <label className="text-sm font-semibold">
            PayPal client id
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={gateway.school_paypal_client_id} onChange={(e) => setGateway({ ...gateway, school_paypal_client_id: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            PayPal secret {pay?.has_school_paypal_secret ? "(saved)" : ""}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="password" value={gateway.school_paypal_secret} onChange={(e) => setGateway({ ...gateway, school_paypal_secret: e.target.value })} placeholder="Leave blank to keep" />
          </label>
        </div>
        <Button disabled={busy} onClick={() => void saveGateway()}>Save payment settings</Button>
      </section>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>Staff member</SheetTitle>
          </SheetHeader>
          {(["department", "designation", "shift_name", "working_hours"] as const).map((key) => (
            <label key={key} className="text-sm font-semibold capitalize">
              {key.replace("_", " ")}
              <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={profile[key]} onChange={(e) => setProfile({ ...profile, [key]: e.target.value })} />
            </label>
          ))}
          <label className="text-sm font-semibold">
            Contract notes
            <textarea className="mt-1 w-full rounded-md border px-3 py-2 font-normal" rows={3} value={profile.contract_notes} onChange={(e) => setProfile({ ...profile, contract_notes: e.target.value })} />
          </label>
          <Button disabled={busy || !selected} onClick={() => void saveProfile()}>Save profile</Button>
        </SheetContent>
      </Sheet>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { KpiGrid, type KpiItem } from "@/components/dash/KpiCard";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { getDashboardUser } from "@/lib/dashboard-session";
import { useLang } from "@/lib/i18n";

type Kpi = { label: string; value: string };

export function RoleOverview({ title, subtitle }: { title: string; subtitle?: string }) {
  const { t } = useLang();
  const [kpis, setKpis] = useState<Kpi[]>([]);
  const [orgName, setOrgName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError(null);
    const session = await getDashboardUser();
    if (!session || session.mode !== "api") {
      setKpis([]);
      setError(
        "Sign in with your Madrasti account to load this page. Demo panel sign-in is not enough.",
      );
      setLoading(false);
      return;
    }
    const t = getAccessToken();
    if (!t) {
      setKpis([]);
      setError("No access token found. Sign out and sign in again with Password123!.");
      setLoading(false);
      return;
    }
    const res = await fetch(`${API_BASE}/modules/ops/overview`, {
      headers: { Authorization: `Bearer ${t}` },
    });
    if (!res.ok) {
      throw new Error(`Overview failed (${res.status})`);
    }
    const data = (await res.json()) as { kpis?: Kpi[]; org_name?: string };
    setKpis(data.kpis || []);
    setOrgName(data.org_name || null);
    setLoading(false);
  };

  useEffect(() => {
    void load().catch((e) => {
      setLoading(false);
      setError(e instanceof Error ? e.message : "Load failed");
      toast.error(e instanceof Error ? e.message : "Load failed");
    });
  }, []);

  const kpiItems: KpiItem[] = useMemo(
    () =>
      kpis.map((k) => ({
        key: k.label,
        label: t(k.label),
        value: k.value,
        hint: t("Live from your account"),
      })),
    [kpis, t],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{t(title)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {orgName ? `${orgName} · ` : ""}
            {t(subtitle || "Live data from your Madrasti account.")}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() =>
            void load().catch((e) => {
              setLoading(false);
              setError(e instanceof Error ? e.message : "Load failed");
              toast.error(String(e));
            })
          }
        >
          <RefreshCw className="h-4 w-4" /> {t("Refresh")}
        </Button>
      </div>

      {error && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">{t("Metrics unavailable")}</p>
          <p className="mt-1">{error}</p>
          <p className="mt-2">
            Use{" "}
            <Link to="/auth" className="font-semibold underline">
              Sign in
            </Link>{" "}
            with <code className="rounded bg-white px-1">admin@madrasti.online</code> /{" "}
            <code className="rounded bg-white px-1">Password123!</code>
          </p>
        </div>
      )}

      <KpiGrid
        items={kpiItems}
        columns="sm:grid-cols-2 lg:grid-cols-4"
        loading={loading && !error}
        empty={
          !error ? (
            <p className="text-sm text-muted-foreground">{t("No metrics yet — add data from the other pages.")}</p>
          ) : null
        }
      />
    </div>
  );
}

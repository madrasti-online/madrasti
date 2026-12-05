import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAccessToken } from "@/lib/api-auth";

const API_BASE =
  (import.meta.env["VITE_API_URL"] as string | undefined) ?? "http://127.0.0.1:8000/api/v1";

const SECTIONS = [
  "Overview",
  "Plans & Pricing",
  "Family Discounts",
  "Learners",
  "Subscriptions",
  "Learner Questionnaires",
  "Placement Test Bank",
  "Assessment Rules & Results",
  "Skills Map",
  "Learning Paths",
  "AI Learning Coach",
  "Scheduling & Reviews",
  "Quran Memorisation",
  "Free Content",
  "Reports & Analytics",
  "Settings",
] as const;

async function ssGet<T>(path: string): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/self_study${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

export function SelfStudyAdmin({ page }: { page: string }) {
  const [guideOpen, setGuideOpen] = useState(false);
  const statusQ = useQuery({
    queryKey: ["ss-admin-status"],
    queryFn: () => ssGet<Record<string, unknown>>("/status"),
    retry: false,
  });
  const coverageQ = useQuery({
    queryKey: ["ss-admin-coverage"],
    queryFn: () => ssGet<Record<string, unknown>>("/admin/placement-bank/coverage"),
    retry: false,
  });
  const analyticsQ = useQuery({
    queryKey: ["ss-admin-analytics"],
    queryFn: () => ssGet<Record<string, unknown>>("/admin/analytics/summary?days=30"),
    retry: false,
  });
  const securityQ = useQuery({
    queryKey: ["ss-admin-security"],
    queryFn: () => ssGet<Record<string, unknown>>("/admin/security/checklist"),
    retry: false,
  });

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Self Study administration</h1>
          <p className="text-sm text-muted-foreground">Page: {page}</p>
        </div>
        <GuideButton onClick={() => setGuideOpen(true)} />
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {SECTIONS.map((s) => (
          <div key={s} className="rounded-md border border-border px-3 py-2 text-sm">
            {s}
          </div>
        ))}
      </div>

      <section className="rounded-lg border border-border p-4 text-sm">
        <h2 className="font-semibold">Overview</h2>
        <pre className="mt-2 overflow-auto rounded bg-muted/40 p-3 text-xs">
          {JSON.stringify(
            {
              status: statusQ.data ?? statusQ.error?.message,
              placement_bank: coverageQ.data ?? coverageQ.error?.message,
              analytics: analyticsQ.data ?? analyticsQ.error?.message,
              security: securityQ.data ?? securityQ.error?.message,
            },
            null,
            2,
          )}
        </pre>
      </section>

      <GuideDrawer open={guideOpen} onOpenChange={setGuideOpen} title="Self Study admin">
        <p>
          Configure plans, family discounts, placement bank, skills map and AI coach here. Do not duplicate Study
          Studio. Public assessment and live payments stay behind feature flags until final approval.
        </p>
        <p className="mt-2">Quran memorisation reuses the Quran Foundation module — do not rebuild it here.</p>
      </GuideDrawer>
    </div>
  );
}

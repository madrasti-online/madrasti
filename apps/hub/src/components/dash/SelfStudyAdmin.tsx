import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getAccessToken } from "@/lib/api-auth";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

const API_BASE =
  (import.meta.env["VITE_API_URL"] as string | undefined) ?? "http://127.0.0.1:8000/api/v1";

const SECTIONS = [
  "Overview",
  "Content Inventory",
  "Skills Map",
  "Curricula",
  "AI Coach",
  "Settings",
] as const;

const PAGE_TO_SECTION: Record<string, (typeof SECTIONS)[number]> = {
  ssOverview: "Overview",
  ssSkillsMap: "Skills Map",
  ssLearningPaths: "Curricula",
  ssAiCoach: "AI Coach",
  ssSettings: "Settings",
};

async function ssFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/self_study${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

export function SelfStudyAdmin({ page }: { page: string }) {
  const [guideOpen, setGuideOpen] = useState(false);
  const [section, setSection] = useState<(typeof SECTIONS)[number]>(
    () => PAGE_TO_SECTION[page] || "Overview",
  );
  const [selectedPending, setSelectedPending] = useState<Record<number, boolean>>({});
  const [pendingOnly, setPendingOnly] = useState(true);
  const qc = useQueryClient();

  useEffect(() => {
    const next = PAGE_TO_SECTION[page];
    if (next) setSection(next);
  }, [page]);

  const statusQ = useQuery({
    queryKey: ["ss-admin-status"],
    queryFn: () => ssFetch<Record<string, unknown>>("/status"),
    retry: false,
  });
  const coverageQ = useQuery({
    queryKey: ["ss-admin-map-coverage"],
    queryFn: () => ssFetch<Record<string, unknown>>("/admin/skill-map/coverage"),
    retry: false,
  });
  const inventoryQ = useQuery({
    queryKey: ["ss-admin-inventory"],
    queryFn: () => ssFetch<Record<string, unknown>>("/admin/content-inventory"),
    enabled: section === "Content Inventory" || section === "Overview",
    retry: false,
  });
  const mapQ = useQuery({
    queryKey: ["ss-admin-map", pendingOnly],
    queryFn: () =>
      ssFetch<{ items: Array<Record<string, unknown>>; count: number }>(
        `/admin/skill-map?limit=80${pendingOnly ? "&approval_status=pending" : ""}`,
      ),
    enabled: section === "Skills Map",
    retry: false,
  });
  const curriculaQ = useQuery({
    queryKey: ["ss-admin-curricula"],
    queryFn: () => ssFetch<{ curricula: Array<Record<string, unknown>> }>("/admin/curricula?limit=40"),
    enabled: section === "Curricula",
    retry: false,
  });
  const coachQ = useQuery({
    queryKey: ["ss-admin-coach"],
    queryFn: () =>
      ssFetch<{ recommendations: Array<Record<string, unknown>> }>("/admin/coach-recommendations?limit=40"),
    enabled: section === "AI Coach",
    retry: false,
  });

  const proposeMut = useMutation({
    mutationFn: () => ssFetch<Record<string, unknown>>("/admin/skill-map/batch-propose", { method: "POST" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ss-admin-map"] });
      void qc.invalidateQueries({ queryKey: ["ss-admin-map-coverage"] });
      void qc.invalidateQueries({ queryKey: ["ss-admin-inventory"] });
    },
  });

  const bulkMut = useMutation({
    mutationFn: (status: "approved" | "rejected") => {
      const ids = Object.entries(selectedPending)
        .filter(([, on]) => on)
        .map(([id]) => Number(id));
      return ssFetch("/admin/skill-map/bulk-approval", {
        method: "POST",
        body: JSON.stringify({ entry_ids: ids, status }),
      });
    },
    onSuccess: () => {
      setSelectedPending({});
      void qc.invalidateQueries({ queryKey: ["ss-admin-map"] });
      void qc.invalidateQueries({ queryKey: ["ss-admin-map-coverage"] });
    },
  });

  const selectedCount = useMemo(
    () => Object.values(selectedPending).filter(Boolean).length,
    [selectedPending],
  );

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Self Study administration</h1>
          <p className="text-sm text-muted-foreground">Page: {page}</p>
        </div>
        <GuideButton onClick={() => setGuideOpen(true)} />
      </div>

      <div className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <Button key={s} size="sm" variant={section === s ? "default" : "outline"} onClick={() => setSection(s)}>
            {s}
          </Button>
        ))}
      </div>

      {section === "Overview" ? (
        <section className="rounded-lg border border-border p-4 text-sm space-y-3">
          <h2 className="font-semibold">Overview</h2>
          <pre className="overflow-auto rounded bg-muted/40 p-3 text-xs">
            {JSON.stringify(
              {
                status: statusQ.data ?? statusQ.error?.message,
                skill_map_coverage: coverageQ.data ?? coverageQ.error?.message,
                inventory_summary: inventoryQ.data
                  ? {
                      audited_lesson_count: inventoryQ.data.audited_lesson_count,
                      by_status: inventoryQ.data.by_status,
                      skills_map: inventoryQ.data.skills_map,
                      published_count: inventoryQ.data.published_count,
                    }
                  : inventoryQ.error?.message,
              },
              null,
              2,
            )}
          </pre>
        </section>
      ) : null}

      {section === "Content Inventory" ? (
        <section className="rounded-lg border border-border p-4 text-sm space-y-2">
          <h2 className="font-semibold">Arabic library inventory</h2>
          <pre className="overflow-auto rounded bg-muted/40 p-3 text-xs max-h-[480px]">
            {JSON.stringify(inventoryQ.data ?? inventoryQ.error?.message, null, 2)}
          </pre>
        </section>
      ) : null}

      {section === "Skills Map" ? (
        <section className="rounded-lg border border-border p-4 text-sm space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-semibold">Skills Map review</h2>
            <Button size="sm" onClick={() => proposeMut.mutate()} disabled={proposeMut.isPending}>
              {proposeMut.isPending ? "Proposing…" : "Batch propose from library"}
            </Button>
            <div className="flex items-center gap-2">
              <Switch checked={pendingOnly} onCheckedChange={setPendingOnly} />
              <span>Pending only</span>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!selectedCount || bulkMut.isPending}
              onClick={() => bulkMut.mutate("approved")}
            >
              Approve selected ({selectedCount})
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!selectedCount || bulkMut.isPending}
              onClick={() => bulkMut.mutate("rejected")}
            >
              Reject selected
            </Button>
          </div>
          {proposeMut.data ? (
            <p className="text-xs text-muted-foreground">
              Created pending: {String((proposeMut.data as { created_pending?: number }).created_pending ?? "")}
            </p>
          ) : null}
          <pre className="overflow-auto rounded bg-muted/40 p-3 text-xs">
            {JSON.stringify(coverageQ.data ?? coverageQ.error?.message, null, 2)}
          </pre>
          <div className="space-y-2 max-h-[520px] overflow-auto">
            {(mapQ.data?.items || []).map((row) => {
              const id = Number(row.id);
              return (
                <label key={id} className="flex gap-3 rounded-md border border-border px-3 py-2">
                  <Switch
                    checked={Boolean(selectedPending[id])}
                    onCheckedChange={(on) => setSelectedPending((prev) => ({ ...prev, [id]: on }))}
                  />
                  <div className="min-w-0">
                    <div className="font-medium truncate">
                      {String(row.external_id || "")} · {String(row.title || "")}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      #{id} · {String(row.skill_id)} · {String(row.approval_status)} ·{" "}
                      {String(row.proficiency || "")} · age {JSON.stringify(row.age_bands)}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </section>
      ) : null}

      {section === "Curricula" ? (
        <section className="rounded-lg border border-border p-4 text-sm space-y-2">
          <h2 className="font-semibold">Curriculum generation history</h2>
          <pre className="overflow-auto rounded bg-muted/40 p-3 text-xs max-h-[520px]">
            {JSON.stringify(curriculaQ.data ?? curriculaQ.error?.message, null, 2)}
          </pre>
        </section>
      ) : null}

      {section === "AI Coach" ? (
        <section className="rounded-lg border border-border p-4 text-sm space-y-2">
          <h2 className="font-semibold">AI recommendations & validation</h2>
          <pre className="overflow-auto rounded bg-muted/40 p-3 text-xs max-h-[520px]">
            {JSON.stringify(coachQ.data ?? coachQ.error?.message, null, 2)}
          </pre>
        </section>
      ) : null}

      {section === "Settings" ? (
        <section className="rounded-lg border border-border p-4 text-sm space-y-2">
          <h2 className="font-semibold">Module flags</h2>
          <pre className="overflow-auto rounded bg-muted/40 p-3 text-xs">
            {JSON.stringify(statusQ.data ?? statusQ.error?.message, null, 2)}
          </pre>
        </section>
      ) : null}

      <GuideDrawer open={guideOpen} onOpenChange={setGuideOpen} title="Self Study admin">
        <p>
          Batch-propose Skills Map entries from the existing Arabic library. New mappings stay pending until you
          approve them. Curriculum generation never invents lesson IDs and never auto-approves mappings.
        </p>
        <p className="mt-2">
          School publish flags and tutor workflows are unchanged. Self Study uses approved Skills Map entries as its
          educational gate.
        </p>
      </GuideDrawer>
    </div>
  );
}

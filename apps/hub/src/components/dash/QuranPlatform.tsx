import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import {
  quranApi,
  type DiagnosticRun,
  type QuranChapter,
  type QuranReciter,
  type QuranSettings,
} from "@/lib/quran-api";
import { QuranPlayer, type PlayerPayload } from "@/components/quran/QuranPlayer";

type Tab = "overview" | "library" | "reciters" | "memorisation" | "settings" | "monitoring";

const TABS: { id: Tab; label: string; page: string }[] = [
  { id: "overview", label: "Overview", page: "quranOverview" },
  { id: "library", label: "Quran Library", page: "quranLibrary" },
  { id: "reciters", label: "Reciters", page: "quranReciters" },
  { id: "memorisation", label: "Memorisation", page: "quranMemorisation" },
  { id: "settings", label: "Settings", page: "quranSettings" },
  { id: "monitoring", label: "Monitoring", page: "quranMonitor" },
];

function pageToTab(page?: string): Tab {
  const hit = TABS.find((t) => t.page === page || t.id === page);
  return hit?.id || "overview";
}

function statusTag(status: string) {
  const s = (status || "").toLowerCase();
  const tone =
    s === "passed" || s === "healthy" || s === "ok" || s === "completed"
      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
      : s === "failed" || s === "unhealthy"
        ? "bg-red-50 text-red-800 border-red-200"
        : s === "partially_supported" || s === "running" || s === "queued"
          ? "bg-amber-50 text-amber-900 border-amber-200"
          : "bg-slate-50 text-slate-700 border-slate-200";
  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${tone}`}>
      {status.replaceAll("_", " ")}
    </span>
  );
}

function Metric({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold tracking-tight">{value}</div>
      {sub ? <div className="mt-1 text-xs text-muted-foreground">{sub}</div> : null}
    </div>
  );
}

export function QuranPlatform({ page }: { page?: string }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>(pageToTab(page));
  const [guideOpen, setGuideOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<QuranSettings | null>(null);
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [monitoring, setMonitoring] = useState<Record<string, unknown> | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticRun | null>(null);
  const [reciters, setReciters] = useState<QuranReciter[]>([]);
  const [job, setJob] = useState<Record<string, unknown> | null>(null);
  const [draft, setDraft] = useState({ client_id: "", client_secret: "", environment: "production" });
  const [chapters, setChapters] = useState<QuranChapter[]>([]);
  const [libraryStats, setLibraryStats] = useState<{
    chapters: number;
    verses: number;
    words: number;
    ready: boolean;
  } | null>(null);
  const [selectedChapter, setSelectedChapter] = useState(1);
  const [selectedReciterId, setSelectedReciterId] = useState<number | "">("");
  const [player, setPlayer] = useState<PlayerPayload | null>(null);
  const [memDefaults, setMemDefaults] = useState({
    intervals_days: [1, 3, 7, 14, 30] as number[],
    session_minutes: 15,
    default_repetitions: 3,
    new_limit: 5,
    max_catchup_days: 2,
    default_target_ayahs: 5,
  });

  const goTab = (t: (typeof TABS)[number]) => {
    setTab(t.id);
    void navigate({ to: "/dashboard/$page", params: { page: t.page } });
  };

  const refresh = async () => {
    setError(null);
    try {
      const s = await quranApi.getSettings();
      setSettings(s);
      setDraft((d) => ({
        ...d,
        client_id: s.client_id || "",
        environment: s.environment || "production",
      }));
      const [o, latest, rec] = await Promise.all([
        quranApi.overview().catch(() => null),
        quranApi.latestDiagnostics().catch(() => ({ run: null })),
        quranApi.listReciters().catch(() => ({ reciters: [] as QuranReciter[] })),
      ]);
      if (o) setOverview(o);
      setDiagnostics(latest.run);
      setReciters(rec.reciters);
      if (tab === "monitoring") {
        setMonitoring(await quranApi.monitoring().catch(() => null));
      }
      if (tab === "library") {
        const [stats, ch] = await Promise.all([
          quranApi.libraryStats().catch(() => null),
          quranApi.libraryChapters().catch(() => ({ chapters: [] as QuranChapter[] })),
        ]);
        if (stats) setLibraryStats(stats);
        setChapters(ch.chapters);
        if (!selectedReciterId) {
          const preferred =
            rec.reciters.find((r) => r.enabled_sync_memorisation) ||
            rec.reciters.find((r) => r.enabled_listening);
          if (preferred) setSelectedReciterId(preferred.id);
        }
      }
      if (tab === "memorisation") {
        const d = await quranApi.getMemorisationDefaults().catch(() => null);
        if (d) {
          setMemDefaults({
            intervals_days: (d.intervals_days as number[]) || [1, 3, 7, 14, 30],
            session_minutes: Number(d.session_minutes || 15),
            default_repetitions: Number(d.default_repetitions || 3),
            new_limit: Number(d.new_limit || 5),
            max_catchup_days: Number(d.max_catchup_days || 2),
            default_target_ayahs: Number(d.default_target_ayahs || 5),
          });
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (!job || !["queued", "running"].includes(String(job.status))) return;
    const id = Number(job.id);
    const timer = setInterval(() => {
      void quranApi.getJob(id).then((r) => setJob(r.job)).catch(() => undefined);
    }, 2500);
    return () => clearInterval(timer);
  }, [job?.id, job?.status]);

  const run = async (fn: () => Promise<unknown>, okMsg?: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refresh();
      if (okMsg) setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5" dir="auto">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Learning / Quran</p>
          <h1 className="text-2xl font-extrabold tracking-tight">Quran</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Quran Foundation Content API · Phase 2 library &amp; player
          </p>
        </div>
        <GuideButton onClick={() => setGuideOpen(true)} />
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Button key={t.id} size="sm" variant={tab === t.id ? "default" : "outline"} onClick={() => goTab(t)}>
            {t.label}
          </Button>
        ))}
      </div>

      {error ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">{error}</div>
      ) : null}

      {tab === "overview" ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Integration" value={statusTag(String(overview?.integration_status || "not_configured"))} />
            <Metric label="Environment" value={String(overview?.environment || "—")} />
            <Metric
              label="Diagnostics"
              value={overview?.latest_diagnostics_ok ? statusTag("passed") : statusTag("pending")}
            />
            <Metric
              label="Enabled reciters"
              value={`${overview?.reciters_enabled_sync_memorisation ?? 0} sync / ${overview?.reciters_enabled_listening ?? 0} listen`}
              sub={`${overview?.reciters_discovered ?? 0} discovered`}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              label="Library chapters"
              value={String((overview?.library as { chapters?: number } | undefined)?.chapters ?? 0)}
            />
            <Metric
              label="Library verses"
              value={String((overview?.library as { verses?: number } | undefined)?.verses ?? 0)}
            />
            <Metric label="Active schools" value={String(overview?.active_schools ?? 0)} sub="Phase 3+" />
            <Metric label="Pending assessments" value={String(overview?.pending_assessments ?? 0)} sub="Phase 4+" />
          </div>
          <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            Phase 2: sync the Content library, enable verified reciters, and preview the word-synced player. Schools stay
            gated until you explicitly enable the module after healthy Production diagnostics.
          </div>
        </div>
      ) : null}

      {tab === "library" ? (
        <div className="space-y-4">
          <div className="rounded-xl border bg-card p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Quran Library</h2>
                <p className="text-sm text-muted-foreground">
                  Local Content Sync copy of <code>quran_core:1</code>. Last sync:{" "}
                  <strong>{String((overview as { last_sync_at?: string } | null)?.last_sync_at || "not synced")}</strong>
                </p>
              </div>
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await quranApi.syncContent();
                    setPlayer(null);
                  })
                }
              >
                Sync Content
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <Metric label="Chapters" value={String(libraryStats?.chapters ?? chapters.length ?? 0)} />
              <Metric label="Verses" value={String(libraryStats?.verses ?? 0)} />
              <Metric label="Words" value={String(libraryStats?.words ?? 0)} />
              <Metric label="Ready" value={libraryStats?.ready ? statusTag("passed") : statusTag("pending")} />
            </div>
          </div>

          <div className="rounded-xl border bg-card p-5 space-y-3">
            <h3 className="font-semibold">Preview player</h3>
            <div className="flex flex-wrap gap-3">
              <label className="grid gap-1 text-sm">
                <span className="text-muted-foreground">Surah</span>
                <select
                  className="rounded-md border bg-background px-3 py-2"
                  value={selectedChapter}
                  onChange={(e) => setSelectedChapter(Number(e.target.value))}
                >
                  {(chapters.length ? chapters : Array.from({ length: 114 }, (_, i) => ({
                    chapter_number: i + 1,
                    name_simple: `Surah ${i + 1}`,
                    name_arabic: "",
                  }))).map((c) => (
                    <option key={c.chapter_number} value={c.chapter_number}>
                      {c.chapter_number}. {c.name_simple} {c.name_arabic}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-muted-foreground">Reciter</span>
                <select
                  className="rounded-md border bg-background px-3 py-2 min-w-[220px]"
                  value={selectedReciterId}
                  onChange={(e) => setSelectedReciterId(e.target.value ? Number(e.target.value) : "")}
                >
                  <option value="">Auto (enabled / priority)</option>
                  {reciters.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name_en}
                      {r.enabled_sync_memorisation
                        ? " · sync"
                        : r.enabled_listening
                          ? " · listen"
                          : r.priority_candidate
                            ? " · priority"
                            : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-end gap-2">
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => void run(() => quranApi.discoverReciters())}
                >
                  Discover reciters
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      if (!reciters.length) {
                        await quranApi.discoverReciters();
                      }
                      const data = await quranApi.playerChapter(
                        selectedChapter,
                        typeof selectedReciterId === "number" ? selectedReciterId : undefined,
                      );
                      setPlayer(data as unknown as PlayerPayload);
                    })
                  }
                >
                  Open player
                </Button>
              </div>
            </div>
            {!chapters.length ? (
              <p className="text-sm text-muted-foreground">
                Library is empty. Run <strong>Sync Content</strong> after diagnostics are healthy.
              </p>
            ) : null}
            {!reciters.length ? (
              <p className="text-sm text-amber-800">
                No reciters yet — click <strong>Discover reciters</strong> (or Open player) to load audio voices.
              </p>
            ) : null}
          </div>

          {player ? <QuranPlayer payload={player} /> : null}

          {chapters.length ? (
            <div className="overflow-auto rounded-xl border">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="p-3">#</th>
                    <th className="p-3">Name</th>
                    <th className="p-3">Arabic</th>
                    <th className="p-3">Verses</th>
                    <th className="p-3">Revelation</th>
                  </tr>
                </thead>
                <tbody>
                  {chapters.map((c) => (
                    <tr key={c.id} className="border-b">
                      <td className="p-3 font-mono text-xs">{c.chapter_number}</td>
                      <td className="p-3">{c.name_simple}</td>
                      <td className="p-3" dir="rtl">
                        {c.name_arabic}
                      </td>
                      <td className="p-3">{c.verses_count}</td>
                      <td className="p-3 capitalize">{c.revelation_place || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "reciters" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void run(() => quranApi.discoverReciters())}>
              Discover reciters
            </Button>
            <Button
              disabled={busy}
              variant="secondary"
              onClick={() =>
                void run(async () => {
                  const r = await quranApi.startCoverageAudit({ priority_only: true });
                  setJob(r.job);
                })
              }
            >
              Run coverage audit (priority)
            </Button>
            {job ? (
              <>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => quranApi.pauseJob(Number(job.id)))}>
                  Pause
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => quranApi.resumeJob(Number(job.id)))}>
                  Resume
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => quranApi.cancelJob(Number(job.id)))}>
                  Stop
                </Button>
              </>
            ) : null}
          </div>
          {job ? (
            <div className="rounded-lg border p-3 text-sm">
              Job #{String(job.id)} · {statusTag(String(job.status))} · {String(job.progress_pct || 0)}% ·{" "}
              {String(job.progress_message || "")}
            </div>
          ) : null}
          <div className="overflow-auto rounded-xl border">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="p-3">Reciter</th>
                  <th className="p-3">Provider ID</th>
                  <th className="p-3">Style</th>
                  <th className="p-3">Word coverage</th>
                  <th className="p-3">100% / 114</th>
                  <th className="p-3">Listening</th>
                  <th className="p-3">Sync memorisation</th>
                </tr>
              </thead>
              <tbody>
                {reciters.length === 0 ? (
                  <tr>
                    <td className="p-4 text-muted-foreground" colSpan={7}>
                      No reciters yet. Discover from the live API after credentials are configured.
                    </td>
                  </tr>
                ) : (
                  reciters.map((r) => (
                    <tr key={r.id} className="border-b align-top">
                      <td className="p-3">
                        <div className="font-medium">{r.name_en}</div>
                        <div className="text-xs text-muted-foreground">{r.name_ar || "—"}</div>
                        {r.priority_candidate ? (
                          <div className="mt-1 text-[11px] text-emerald-700">Priority candidate</div>
                        ) : null}
                      </td>
                      <td className="p-3 font-mono text-xs">{r.provider_reciter_id}</td>
                      <td className="p-3">{r.style || "—"}</td>
                      <td className="p-3">
                        {r.coverage
                          ? `${r.coverage.timing_coverage_pct}% (${r.coverage.verses_with_complete_word_timing}/${r.coverage.verses_expected})`
                          : "Not audited"}
                      </td>
                      <td className="p-3">
                        {r.coverage
                          ? statusTag(r.coverage.word_timing_complete_all_114 ? "passed" : "failed")
                          : statusTag("not_tested")}
                      </td>
                      <td className="p-3">
                        <Switch
                          checked={r.enabled_listening}
                          onCheckedChange={(v) =>
                            void run(() => quranApi.patchReciter(r.id, { enabled_listening: v }))
                          }
                        />
                      </td>
                      <td className="p-3">
                        <Switch
                          checked={r.enabled_sync_memorisation}
                          disabled={!r.coverage?.word_timing_complete_all_114}
                          onCheckedChange={(v) =>
                            void run(() => quranApi.patchReciter(r.id, { enabled_sync_memorisation: v }))
                          }
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Sync memorisation requires verified 100% word-level timing across all 114 Surahs. Incomplete coverage may be
            enabled for listening only.
          </p>
        </div>
      ) : null}

      {tab === "memorisation" ? (
        <div className="rounded-xl border bg-card p-5 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Memorisation defaults</h2>
            <p className="text-sm text-muted-foreground">
              Educational SRS intervals for personal programmes (not religious rulings). Learners open{" "}
              <code>/study/quran</code>.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Intervals (days, comma-separated)</span>
              <input
                className="rounded-md border bg-background px-3 py-2"
                value={memDefaults.intervals_days.join(",")}
                onChange={(e) =>
                  setMemDefaults({
                    ...memDefaults,
                    intervals_days: e.target.value
                      .split(",")
                      .map((x) => Number(x.trim()))
                      .filter((n) => n > 0),
                  })
                }
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Default session minutes</span>
              <input
                type="number"
                className="rounded-md border bg-background px-3 py-2"
                value={memDefaults.session_minutes}
                onChange={(e) => setMemDefaults({ ...memDefaults, session_minutes: Number(e.target.value) })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Default repetitions</span>
              <input
                type="number"
                className="rounded-md border bg-background px-3 py-2"
                value={memDefaults.default_repetitions}
                onChange={(e) =>
                  setMemDefaults({ ...memDefaults, default_repetitions: Number(e.target.value) })
                }
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">New ayah limit / day</span>
              <input
                type="number"
                className="rounded-md border bg-background px-3 py-2"
                value={memDefaults.new_limit}
                onChange={(e) => setMemDefaults({ ...memDefaults, new_limit: Number(e.target.value) })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Max catch-up days</span>
              <input
                type="number"
                className="rounded-md border bg-background px-3 py-2"
                value={memDefaults.max_catchup_days}
                onChange={(e) => setMemDefaults({ ...memDefaults, max_catchup_days: Number(e.target.value) })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Default target ayahs</span>
              <input
                type="number"
                className="rounded-md border bg-background px-3 py-2"
                value={memDefaults.default_target_ayahs}
                onChange={(e) =>
                  setMemDefaults({ ...memDefaults, default_target_ayahs: Number(e.target.value) })
                }
              />
            </label>
          </div>
          <Button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await quranApi.putMemorisationDefaults(memDefaults);
              })
            }
          >
            Save memorisation defaults
          </Button>
        </div>
      ) : null}

      {tab === "settings" ? (
        <div className="space-y-4">
          <section className="rounded-xl border bg-card p-5 space-y-4">
            <h2 className="text-lg font-semibold">Quran Foundation API</h2>
            <p className="text-sm text-muted-foreground">
              Enter your Production <strong>Client ID</strong> and <strong>Client Secret</strong> here (this page only).
              Use a <strong>Backend / server</strong> app from the Quran Foundation Developer Console with the
              Client Credentials grant. Environment must match the credentials (Production vs Prelive). Paste the
              full secret — truncated values will fail authentication.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm">
                <span className="font-medium">Environment</span>
                <select
                  className="rounded-md border bg-background px-3 py-2"
                  value={draft.environment}
                  onChange={(e) => setDraft({ ...draft, environment: e.target.value })}
                >
                  <option value="production">Production</option>
                  <option value="prelive">Prelive</option>
                </select>
              </label>
              <label className="grid gap-1.5 text-sm">
                <span className="font-medium">Client ID</span>
                <input
                  className="rounded-md border bg-background px-3 py-2"
                  value={draft.client_id}
                  onChange={(e) => setDraft({ ...draft, client_id: e.target.value })}
                  autoComplete="off"
                />
              </label>
              <label className="grid gap-1.5 text-sm sm:col-span-2">
                <span className="font-medium">
                  Client Secret{" "}
                  {settings?.client_secret_configured ? (
                    <span className="text-muted-foreground">(configured: {settings.client_secret_masked})</span>
                  ) : (
                    <span className="text-amber-700">(not configured)</span>
                  )}
                </span>
                <input
                  type="password"
                  className="rounded-md border bg-background px-3 py-2"
                  value={draft.client_secret}
                  placeholder={settings?.client_secret_configured ? "•••••••• (leave blank to keep)" : "Enter secret"}
                  onChange={(e) => setDraft({ ...draft, client_secret: e.target.value })}
                  autoComplete="new-password"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={Boolean(settings?.enabled)}
                  disabled={busy || settings?.integration_status !== "healthy"}
                  onCheckedChange={(v) => void run(() => quranApi.putSettings({ enabled: v }))}
                />
                Enable Quran integration
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={Boolean(settings?.schools_enabled)}
                  disabled={busy || !settings?.enabled || settings?.integration_status !== "healthy"}
                  onCheckedChange={(v) => void run(() => quranApi.putSettings({ schools_enabled: v }))}
                />
                Enable for schools
              </label>
            </div>
            {settings?.client_secret_looks_truncated ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Stored Client Secret looks truncated (length {settings.client_secret_length}). Paste the full
                Production Client Secret from the Quran Foundation Developer Console, then Save credentials.
              </div>
            ) : null}
            <div className="text-xs text-muted-foreground space-y-1">
              <div>
                Server encryption:{" "}
                {settings?.credentials_key_configured ? statusTag("ready") : statusTag("unavailable")}{" "}
                (automatic — you only need Client ID/Secret on this page)
              </div>
              <div>Last connection: {settings?.last_connection_at || "—"}</div>
              <div>Last sync: {settings?.last_sync_at || "—"}</div>
              <div>Next scheduled sync: {settings?.next_sync_at || "—"}</div>
              <div>Status: {statusTag(settings?.integration_status || "not_configured")}</div>
              {settings?.last_error ? <div className="text-red-700">Error: {settings.last_error}</div> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const saved = await quranApi.putSettings({
                      environment: draft.environment,
                      client_id: draft.client_id,
                      ...(draft.client_secret.trim() ? { client_secret: draft.client_secret } : {}),
                    });
                    setSettings(saved);
                    setDraft((d) => ({ ...d, client_secret: "" }));
                  })
                }
              >
                Save credentials
              </Button>
              <Button disabled={busy} variant="secondary" onClick={() => void run(async () => setDiagnostics(await quranApi.testConnection()))}>
                Test Connection
              </Button>
              <Button disabled={busy} variant="secondary" onClick={() => void run(async () => setDiagnostics(await quranApi.runDiagnostics()))}>
                Run API Diagnostics
              </Button>
              <Button disabled={busy} variant="outline" onClick={() => void run(() => quranApi.syncContent())}>
                Sync Content
              </Button>
            </div>
          </section>

          <section className="rounded-xl border bg-card p-5">
            <h2 className="mb-3 text-lg font-semibold">Diagnostic results</h2>
            {!diagnostics ? (
              <p className="text-sm text-muted-foreground">Not tested — enter credentials and run diagnostics.</p>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-3 text-sm">
                  <span>Run #{diagnostics.id}</span>
                  <span>{statusTag(diagnostics.overall_ok ? "passed" : "failed")}</span>
                  <span className="text-muted-foreground">{diagnostics.finished_at || diagnostics.started_at}</span>
                </div>
                <div className="overflow-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground">
                        <th className="py-2">Test</th>
                        <th className="py-2">Result</th>
                        <th className="py-2">HTTP</th>
                        <th className="py-2">ms</th>
                        <th className="py-2">Detail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diagnostics.tests.map((t) => (
                        <tr key={t.key} className="border-b align-top">
                          <td className="py-2 pr-3">{t.label}</td>
                          <td className="py-2 pr-3">{statusTag(t.status)}</td>
                          <td className="py-2 pr-3 font-mono text-xs">{t.http_status ?? "—"}</td>
                          <td className="py-2 pr-3 font-mono text-xs">{t.duration_ms ?? "—"}</td>
                          <td className="py-2 text-muted-foreground">{t.detail || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      ) : null}

      {tab === "monitoring" ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="API health" value={statusTag(String(monitoring?.api_health || settings?.integration_status || "—"))} />
            <Metric label="Last connection" value={String(settings?.last_connection_at || "—").slice(0, 19) || "—"} />
            <Metric
              label="Sync"
              value={statusTag(String((monitoring?.sync as { status?: string } | undefined)?.status || "never"))}
            />
            <Metric label="Jobs" value={String(((monitoring?.jobs as unknown[]) || []).length)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              label="Pending assessments"
              value={String((monitoring?.metrics as { pending_assessments?: number } | undefined)?.pending_assessments ?? "—")}
            />
            <Metric
              label="Aging &gt;24h"
              value={String(
                (monitoring?.metrics as { pending_assessments_aging_24h?: number } | undefined)
                  ?.pending_assessments_aging_24h ?? "—",
              )}
            />
            <Metric
              label="Overdue revision cards"
              value={String(
                (monitoring?.metrics as { overdue_revision_cards?: number } | undefined)?.overdue_revision_cards ?? "—",
              )}
            />
            <Metric
              label="Listening incomplete timing"
              value={String(
                (monitoring?.metrics as { reciters_listening_incomplete_timing?: number } | undefined)
                  ?.reciters_listening_incomplete_timing ?? "—",
              )}
            />
          </div>
          {settings?.last_error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">{settings.last_error}</div>
          ) : null}
          <div className="rounded-xl border overflow-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="p-3">Job</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Progress</th>
                  <th className="p-3">Message</th>
                  <th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {((monitoring?.jobs as Record<string, unknown>[]) || []).map((j) => (
                  <tr key={String(j.id)} className="border-b">
                    <td className="p-3">#{String(j.id)}</td>
                    <td className="p-3">{String(j.job_type)}</td>
                    <td className="p-3">{statusTag(String(j.status))}</td>
                    <td className="p-3">{String(j.progress_pct)}%</td>
                    <td className="p-3 text-muted-foreground">{String(j.progress_message || j.error_message || "—")}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        {["queued", "running"].includes(String(j.status)) ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await quranApi.pauseJob(Number(j.id));
                                setMonitoring(await quranApi.monitoring());
                              })
                            }
                          >
                            Pause
                          </Button>
                        ) : null}
                        {String(j.status) === "paused" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await quranApi.resumeJob(Number(j.id));
                                setMonitoring(await quranApi.monitoring());
                              })
                            }
                          >
                            Resume
                          </Button>
                        ) : null}
                        {!["completed", "cancelled"].includes(String(j.status)) ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await quranApi.cancelJob(Number(j.id));
                                setMonitoring(await quranApi.monitoring());
                              })
                            }
                          >
                            Cancel
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button disabled={busy} onClick={() => void run(async () => setDiagnostics(await quranApi.runDiagnostics()))}>
            Retry diagnostics
          </Button>
        </div>
      ) : null}

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title="Quran module guide"
        description="Phase 1 — API configuration and verification"
      >
        <p>Enter Production Client ID and Client Secret here. Secrets are encrypted at rest with a dedicated server key.</p>
        <p>Run API Diagnostics before enabling the module. Integration status never shows healthy if mandatory tests failed.</p>
        <p>Prelive only includes Surahs 1–2. Full 114-Surah enablement requires Production.</p>
        <p>
          Reciter sync-memorisation requires 100% word-level timing across all 114 Surahs. Priority verification: Alafasy,
          Muaiqly, Minshawi Murattal.
        </p>
        <p>There is no separate paid Quran subscription — only enable/disable controls.</p>
        <p>Do not deploy to production without explicit approval after diagnostics review.</p>
      </GuideDrawer>
    </div>
  );
}

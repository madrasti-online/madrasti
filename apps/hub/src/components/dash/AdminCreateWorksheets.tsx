import { useCallback, useEffect, useState } from "react";
import { Download, FileUp, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { adminApi } from "@/lib/admin-api";
import { BRAND } from "@/lib/brand";

type Job = {
  id: number;
  job_uid: string;
  status: string;
  progress_pct: number;
  progress_message?: string | null;
  dry_run: boolean;
  error_message?: string | null;
  result?: { pages_processed?: number; outputs?: Array<{ filename: string; title: string }> } | null;
  assets?: Asset[];
};

type Asset = {
  id: number;
  title: string;
  title_en?: string | null;
  filename: string;
  status: string;
  source_file?: string | null;
  page_index: number;
};

function authHeaders(multipart = false): HeadersInit {
  const h: Record<string, string> = {};
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  if (!multipart) h["Content-Type"] = "application/json";
  return h;
}

export function AdminCreateWorksheets() {
  const [guideOpen, setGuideOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [logo, setLogo] = useState<File | null>(null);
  const [useDeepseek, setUseDeepseek] = useState(false);
  const [splitPages, setSplitPages] = useState(true);
  const [showStars, setShowStars] = useState(true);
  const [showStarDots, setShowStarDots] = useState(true);
  const [headerPt, setHeaderPt] = useState(72);
  const [footerPt, setFooterPt] = useState(48);
  const [useFrame, setUseFrame] = useState(true);
  const [dryRunPages, setDryRunPages] = useState(8);
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [library, setLibrary] = useState<Asset[]>([]);
  const [previewHtml, setPreviewHtml] = useState("");

  const refreshLists = useCallback(async () => {
    try {
      const [j, lib] = await Promise.all([
        adminApi<{ items: Job[] }>("/modules/worksheets/jobs?limit=20"),
        adminApi<{ items: Asset[] }>("/modules/worksheets/library?limit=100"),
      ]);
      setJobs(j.items || []);
      setLibrary(lib.items || []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load worksheet jobs");
    }
  }, []);

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/modules/worksheets/template-preview`, {
          headers: authHeaders(true),
        });
        if (res.ok) setPreviewHtml(await res.text());
      } catch {
        /* preview optional */
      }
    })();
  }, []);

  useEffect(() => {
    if (!job || !["queued", "running"].includes(job.status)) return;
    const t = window.setInterval(() => {
      void (async () => {
        try {
          const next = await adminApi<Job>(`/modules/worksheets/jobs/${job.id}`);
          setJob(next);
          if (!["queued", "running"].includes(next.status)) {
            await refreshLists();
          }
        } catch {
          /* ignore poll errors */
        }
      })();
    }, 2000);
    return () => window.clearInterval(t);
  }, [job, refreshLists]);

  const startJob = async (dryRun: boolean) => {
    if (!files.length) {
      toast.error("Choose one or more worksheet PDF packs");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      for (const f of files) fd.append("files", f);
      if (logo) fd.append("logo", logo);
      fd.append("use_deepseek", String(useDeepseek));
      fd.append("split_pages", String(splitPages));
      fd.append("dry_run", String(dryRun));
      fd.append("dry_run_pages", String(dryRunPages));
      fd.append("header_height_pt", String(headerPt));
      fd.append("footer_height_pt", String(footerPt));
      fd.append("show_stars", String(showStars));
      fd.append("show_star_dots", String(showStarDots));
      fd.append("use_frame_template", String(useFrame));
      const res = await fetch(`${API_BASE}/modules/worksheets/jobs`, {
        method: "POST",
        headers: authHeaders(true),
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as Job & { detail?: string };
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Upload failed (${res.status})`);
      setJob(data);
      toast.success(dryRun ? "Dry-run started" : "Batch job started");
      await refreshLists();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start job");
    } finally {
      setBusy(false);
    }
  };

  const downloadZip = async (jobId: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/worksheets/jobs/${jobId}/download`, {
        headers: authHeaders(true),
      });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `worksheets-job-${jobId}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed");
    }
  };

  const publishAll = async (jobId: number) => {
    try {
      await adminApi(`/modules/worksheets/jobs/${jobId}/publish`, {
        method: "POST",
        body: { publish_all: true },
      });
      toast.success("Published for student download");
      await refreshLists();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Publish failed");
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Create worksheets</h1>
          <p className="text-sm text-muted-foreground">
            Batch-split PDF packs, apply {BRAND.name} branding, publish for students.
          </p>
        </div>
        <GuideButton onClick={() => setGuideOpen(true)} />
      </div>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title="Create worksheets"
        description="Rebrand and split printable Arabic worksheet packs."
      >
        <p>Upload up to 40 multi-page PDF packs (your ~32 files). Each page becomes one worksheet when Split is on.</p>
        <p>
          Scanned/image PDFs need OCR for titles. If OCR is missing on the server, files are named from the pack name
          and page number.
        </p>
        <p>
          The main frame template keeps Madrasti logo, stars, name line, and footer. Only the source logo corner and
          footer are cropped out — all worksheet exercises stay. Lesson name is written on top of the frame.
        </p>
        <p>Use Dry-run first (5–10 pages) to tune logo/footer crop heights before the full batch.</p>
        <p>Publish sends branded PDFs to the student Worksheets download list. Admin can always download the zip.</p>
      </GuideDrawer>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-xl border p-4">
          <h2 className="text-sm font-semibold">Upload</h2>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-sm text-muted-foreground hover:bg-muted/40">
            <FileUp className="h-5 w-5" />
            <span>{files.length ? `${files.length} PDF(s) selected` : "Drop or choose PDF packs"}</span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              multiple
              className="hidden"
              onChange={(e) => setFiles(Array.from(e.target.files || []))}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-muted-foreground">Logo (optional PNG)</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setLogo(e.target.files?.[0] || null)}
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-2 text-sm">
              <span>Split to one page</span>
              <Switch checked={splitPages} onCheckedChange={setSplitPages} />
            </label>
            <label className="flex items-center justify-between gap-2 text-sm">
              <span>DeepSeek rewrite</span>
              <Switch checked={useDeepseek} onCheckedChange={setUseDeepseek} />
            </label>
            <label className="flex items-center justify-between gap-2 text-sm">
              <span>Rating stars</span>
              <Switch checked={showStars} onCheckedChange={setShowStars} />
            </label>
            <label className="flex items-center justify-between gap-2 text-sm">
              <span>Header star-dots</span>
              <Switch checked={showStarDots} onCheckedChange={setShowStarDots} />
            </label>
            <label className="flex items-center justify-between gap-2 text-sm">
              <span>Use frame template</span>
              <Switch checked={useFrame} onCheckedChange={setUseFrame} />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3 text-sm">
            <label>
              <span className="text-muted-foreground">Logo crop pt</span>
              <input
                type="number"
                className="mt-1 w-full rounded-md border px-2 py-1.5"
                value={headerPt}
                onChange={(e) => setHeaderPt(Number(e.target.value) || 72)}
              />
            </label>
            <label>
              <span className="text-muted-foreground">Footer crop pt</span>
              <input
                type="number"
                className="mt-1 w-full rounded-md border px-2 py-1.5"
                value={footerPt}
                onChange={(e) => setFooterPt(Number(e.target.value) || 48)}
              />
            </label>
            <label>
              <span className="text-muted-foreground">Dry-run pages</span>
              <input
                type="number"
                className="mt-1 w-full rounded-md border px-2 py-1.5"
                value={dryRunPages}
                min={1}
                max={30}
                onChange={(e) => setDryRunPages(Number(e.target.value) || 8)}
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => void startJob(true)}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Dry-run
            </Button>
            <Button type="button" disabled={busy} onClick={() => void startJob(false)}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Run full batch
            </Button>
          </div>

          {job ? (
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              <div className="font-medium">
                Job #{job.id} — {job.status}
                {job.dry_run ? " (dry-run)" : ""}
              </div>
              <div className="mt-1 text-muted-foreground">
                {job.progress_pct}% {job.progress_message || ""}
              </div>
              {job.error_message ? <div className="mt-1 text-destructive">{job.error_message}</div> : null}
              {job.status === "completed" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => void downloadZip(job.id)}>
                    <Download className="h-4 w-4" /> Download zip
                  </Button>
                  {!job.dry_run ? (
                    <Button type="button" size="sm" onClick={() => void publishAll(job.id)}>
                      Publish for students
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="space-y-3 rounded-xl border p-4">
          <h2 className="text-sm font-semibold">Template preview</h2>
          <p className="text-xs text-muted-foreground">Live chrome with stars — body stays from the source page.</p>
          {previewHtml ? (
            <iframe
              title="Worksheet template preview"
              srcDoc={previewHtml}
              className="h-[520px] w-full rounded-lg border bg-white"
            />
          ) : (
            <div className="flex h-[520px] items-center justify-center rounded-lg border text-sm text-muted-foreground">
              Loading preview…
            </div>
          )}
        </section>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Recent jobs</h2>
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Progress</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id} className="border-t">
                  <td className="px-3 py-2">{j.id}{j.dry_run ? " · dry" : ""}</td>
                  <td className="px-3 py-2">{j.status}</td>
                  <td className="px-3 py-2">
                    {j.progress_pct}% {j.progress_message || ""}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setJob(j)}>
                      Open
                    </Button>
                    {j.status === "completed" ? (
                      <Button type="button" size="sm" variant="ghost" onClick={() => void downloadZip(j.id)}>
                        Zip
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {!jobs.length ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">
                    No jobs yet
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Library</h2>
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="px-3 py-2">Title</th>
                <th className="px-3 py-2">File</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {library.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="px-3 py-2">{a.title}</td>
                  <td className="px-3 py-2 font-mono text-xs">{a.filename}</td>
                  <td className="px-3 py-2">{a.status}</td>
                </tr>
              ))}
              {!library.length ? (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">
                    No worksheet assets yet
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

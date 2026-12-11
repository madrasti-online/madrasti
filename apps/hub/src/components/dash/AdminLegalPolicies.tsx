import { useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, RotateCcw, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { Switch } from "@/components/ui/switch";
import { plainBodyToHtml, sanitizeLegalHtml } from "@/lib/legal-html";

type LegalSection = { id: string; title: string; body: string[]; html?: string };
type LegalDoc = {
  id: string;
  path: string;
  group: "legal" | "trust";
  title: string;
  navLabel: string;
  summary: string;
  effective: string;
  lastUpdated: string;
  sections: LegalSection[];
};
type Company = {
  tradingName: string;
  legalName: string;
  number: string;
  office: string;
  supportEmail: string;
  privacyEmail: string;
  safeguardingEmail: string;
};
type Bundle = {
  company: Company;
  docs: LegalDoc[];
  source?: string;
  updated_at?: string | null;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

export function AdminLegalPolicies() {
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [docId, setDocId] = useState("terms");
  const [sectionIdx, setSectionIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [editCompany, setEditCompany] = useState(false);

  const doc = useMemo(() => bundle?.docs.find((d) => d.id === docId) || null, [bundle, docId]);
  const section = doc?.sections[sectionIdx] || null;

  const load = async () => {
    const res = await fetch(`${API_BASE}/legal/admin`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status}) — sign in as platform admin`);
    const data = (await res.json()) as Bundle;
    setBundle(data);
    const next = data.docs.find((d) => d.id === docId) || data.docs[0];
    if (next) {
      setDocId(next.id);
      setSectionIdx(0);
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateDoc = (patch: Partial<LegalDoc>) => {
    if (!bundle || !doc) return;
    setBundle({
      ...bundle,
      docs: bundle.docs.map((d) => (d.id === doc.id ? { ...d, ...patch } : d)),
    });
  };

  const updateSection = (patch: Partial<LegalSection>) => {
    if (!bundle || !doc || !section) return;
    const sections = doc.sections.map((s, i) => (i === sectionIdx ? { ...s, ...patch } : s));
    updateDoc({ sections });
  };

  const save = async () => {
    if (!bundle) return;
    setBusy(true);
    try {
      const docs = bundle.docs.map((d) => ({
        ...d,
        summary: d.summary,
        sections: d.sections.map((s) => {
          const html = sanitizeLegalHtml((s.html || "").trim() || plainBodyToHtml(s.body));
          return { ...s, html, body: s.body };
        }),
      }));
      const res = await fetch(`${API_BASE}/legal/admin`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({ company: bundle.company, docs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Save failed (${res.status})`);
      setBundle(data as Bundle);
      toast.success("Legal pages saved — live site will use this text");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const resetDefaults = async () => {
    if (!window.confirm("Reset all legal pages to the built-in defaults? Your saved edits will be removed.")) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/legal/admin/reset`, { method: "POST", headers: headers() });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Reset failed (${res.status})`);
      setBundle(data as Bundle);
      setDocId((data as Bundle).docs[0]?.id || "terms");
      setSectionIdx(0);
      toast.success("Restored built-in defaults");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  const addSection = () => {
    if (!doc) return;
    const id = `section-${doc.sections.length + 1}`;
    updateDoc({
      sections: [
        ...doc.sections,
        { id, title: `${doc.sections.length + 1}. New section`, body: [], html: "<p></p>" },
      ],
    });
    setSectionIdx(doc.sections.length);
  };

  const removeSection = () => {
    if (!doc || !section || doc.sections.length <= 1) return;
    if (!window.confirm("Delete this section?")) return;
    const sections = doc.sections.filter((_, i) => i !== sectionIdx);
    updateDoc({ sections });
    setSectionIdx(Math.max(0, sectionIdx - 1));
  };

  if (!bundle) {
    return <div className="p-6 text-sm text-muted-foreground">Loading legal pages…</div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Legal & Trust</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Source: {bundle.source === "database" ? "Saved in database" : "Built-in defaults"}
            {bundle.updated_at ? ` · Updated ${bundle.updated_at}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button type="button" variant="outline" disabled={busy} onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Reload
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void resetDefaults()}>
            <RotateCcw className="h-4 w-4" /> Reset defaults
          </Button>
          <Button type="button" disabled={busy} onClick={() => void save()}>
            <Save className="h-4 w-4" /> Save
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-xl border bg-card px-4 py-3">
        <div>
          <p className="text-sm font-semibold">Company & contact emails</p>
          <p className="text-xs text-muted-foreground">Shown in the footer and on Contact / Report pages</p>
        </div>
        <Switch checked={editCompany} onCheckedChange={setEditCompany} aria-label="Edit company details" />
      </div>

      {editCompany && (
        <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
          {(
            [
              ["tradingName", "Trading name"],
              ["legalName", "Legal name"],
              ["number", "Company number"],
              ["office", "Registered office"],
              ["supportEmail", "Support email"],
              ["privacyEmail", "Privacy email"],
              ["safeguardingEmail", "Safeguarding email"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="block text-sm">
              <span className="mb-1 block font-medium">{label}</span>
              <input
                className="w-full rounded-lg border bg-background px-3 py-2"
                value={bundle.company[key] || ""}
                onChange={(e) =>
                  setBundle({ ...bundle, company: { ...bundle.company, [key]: e.target.value } })
                }
              />
            </label>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Legal</p>
            <div className="space-y-1">
              {bundle.docs
                .filter((d) => d.group === "legal")
                .map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setDocId(d.id);
                      setSectionIdx(0);
                    }}
                    className={`block w-full rounded-lg px-3 py-2 text-start text-sm ${
                      d.id === docId ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                    }`}
                  >
                    {d.navLabel}
                  </button>
                ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Trust & Safety</p>
            <div className="space-y-1">
              {bundle.docs
                .filter((d) => d.group === "trust")
                .map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setDocId(d.id);
                      setSectionIdx(0);
                    }}
                    className={`block w-full rounded-lg px-3 py-2 text-start text-sm ${
                      d.id === docId ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                    }`}
                  >
                    {d.navLabel}
                  </button>
                ))}
            </div>
          </div>
        </aside>

        {doc && (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block font-medium">Page title</span>
                <input
                  className="w-full rounded-lg border bg-background px-3 py-2"
                  value={doc.title}
                  onChange={(e) => updateDoc({ title: e.target.value })}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Nav label</span>
                <input
                  className="w-full rounded-lg border bg-background px-3 py-2"
                  value={doc.navLabel}
                  onChange={(e) => updateDoc({ navLabel: e.target.value })}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Public path</span>
                <input className="w-full rounded-lg border bg-muted px-3 py-2" value={doc.path} readOnly />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Effective</span>
                <input
                  className="w-full rounded-lg border bg-background px-3 py-2"
                  value={doc.effective}
                  onChange={(e) => updateDoc({ effective: e.target.value })}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Last updated</span>
                <input
                  className="w-full rounded-lg border bg-background px-3 py-2"
                  value={doc.lastUpdated}
                  onChange={(e) => updateDoc({ lastUpdated: e.target.value })}
                />
              </label>
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block font-medium">Summary (HTML allowed)</span>
                <textarea
                  className="min-h-24 w-full rounded-lg border bg-background px-3 py-2 font-mono text-[13px] leading-relaxed"
                  value={doc.summary}
                  onChange={(e) => updateDoc({ summary: e.target.value })}
                  placeholder="<p>Short intro for this policy…</p>"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {doc.sections.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSectionIdx(i)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      i === sectionIdx ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary"
                    }`}
                  >
                    {s.title.replace(/^\d+\.\s*/, "").slice(0, 28) || `Section ${i + 1}`}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={addSection}>
                  <Plus className="h-4 w-4" /> Section
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={removeSection} disabled={doc.sections.length <= 1}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              </div>
            </div>

            {section && (
              <div className="space-y-3 rounded-xl border bg-card p-4">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Section title</span>
                  <input
                    className="w-full rounded-lg border bg-background px-3 py-2"
                    value={section.title}
                    onChange={(e) => {
                      const title = e.target.value;
                      const id = section.id.startsWith("section-") ? slugify(title) || section.id : section.id;
                      updateSection({ title, id });
                    }}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Section body (HTML)</span>
                  <textarea
                    className="min-h-72 w-full rounded-lg border bg-background px-3 py-2 font-mono text-[13px] leading-relaxed"
                    value={section.html?.trim() ? section.html : plainBodyToHtml(section.body)}
                    onChange={(e) =>
                      updateSection({
                        html: e.target.value,
                        body: section.body.length ? section.body : [],
                      })
                    }
                    placeholder={"<p>First paragraph.</p>\n<ul>\n  <li>Point one</li>\n  <li>Point two</li>\n</ul>"}
                  />
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Use HTML for formatting: &lt;p&gt;, &lt;ul&gt;/&lt;li&gt;, &lt;strong&gt;, &lt;em&gt;, &lt;a href&gt;,
                    tables, headings. Scripts and event handlers are stripped on save/display.
                  </span>
                </label>
                {!!(section.html || section.body.length) && (
                  <div className="rounded-lg border bg-muted/40 p-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Preview</p>
                    <div
                      className="legal-html space-y-2 text-sm leading-relaxed text-foreground [&_a]:text-primary [&_a]:underline [&_li]:ms-5 [&_ol]:list-decimal [&_ul]:list-disc"
                      dangerouslySetInnerHTML={{
                        __html: sanitizeLegalHtml(
                          section.html?.trim() ? section.html : plainBodyToHtml(section.body),
                        ),
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title="Legal & Trust editor"
        description="How public pages use this content"
      >
        <p>Changes you Save appear on the public Legal & Trust pages and in the site footer company line.</p>
        <p>Summary and section body accept HTML so you can control bold text, lists, links and layout.</p>
        <p>Allowed tags include p, ul/ol/li, strong, em, a, table, h2–h4. Scripts and inline event handlers are removed.</p>
        <p>Pick a document on the left, edit, then Save. Contact and Report pages use the emails in Company & contact.</p>
        <p>Reset defaults restores the built-in Madrasti text from the product release.</p>
        <p>
          Public URLs stay fixed: /terms, /privacy, /cookies, /refunds, /safeguarding, /verification, /complaints,
          /legal-policies, /contact, /report.
        </p>
      </GuideDrawer>
    </div>
  );
}

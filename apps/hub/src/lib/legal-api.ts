import { API_BASE } from "@/lib/api";
import {
  COMPANY,
  LEGAL_DOCS,
  type LegalDoc,
  type LegalDocId,
} from "@/lib/legal-docs";

export type LegalCompany = typeof COMPANY;

export type LegalBundle = {
  company: LegalCompany;
  docs: LegalDoc[];
  source?: string;
  updated_at?: string | null;
};

const fallback: LegalBundle = {
  company: COMPANY,
  docs: LEGAL_DOCS,
  source: "default",
  updated_at: null,
};

function normalizeDoc(raw: Partial<LegalDoc> & { id: string }, fallbackDoc?: LegalDoc): LegalDoc | null {
  const id = raw.id as LegalDocId;
  const base = fallbackDoc || LEGAL_DOCS.find((d) => d.id === id);
  if (!base && !["terms", "privacy", "cookies", "refunds", "safeguarding", "verification", "complaints"].includes(id)) {
    return null;
  }
  const path = (raw.path || base?.path || `/${id}`) as LegalDoc["path"];
  const group = raw.group === "trust" || raw.group === "legal" ? raw.group : base?.group || "legal";
  const sections = Array.isArray(raw.sections)
    ? raw.sections
        .filter((s) => s && typeof s === "object")
        .map((s, i) => {
          const html = typeof s.html === "string" ? s.html.trim() : "";
          const body = Array.isArray(s.body) ? s.body.map(String) : [];
          return {
            id: String(s.id || `section-${i + 1}`),
            title: String(s.title || ""),
            body,
            ...(html ? { html } : {}),
          };
        })
        .filter((s) => s.title || s.body.length || s.html)
    : base?.sections || [];
  return {
    id,
    path,
    group,
    title: String(raw.title || base?.title || id),
    navLabel: String(raw.navLabel || base?.navLabel || raw.title || id),
    summary: String(raw.summary || base?.summary || ""),
    effective: String(raw.effective || base?.effective || ""),
    lastUpdated: String(raw.lastUpdated || base?.lastUpdated || ""),
    sections,
  };
}

export async function fetchLegalBundle(): Promise<LegalBundle> {
  try {
    const res = await fetch(`${API_BASE}/legal/public`);
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      company?: Partial<LegalCompany>;
      docs?: Array<Partial<LegalDoc> & { id: string }>;
      source?: string;
      updated_at?: string | null;
    };
    const docs = (data.docs || [])
      .map((d) => normalizeDoc(d, LEGAL_DOCS.find((x) => x.id === d.id)))
      .filter((d): d is LegalDoc => !!d);
    if (!docs.length) return fallback;
    return {
      company: { ...COMPANY, ...(data.company || {}) },
      docs,
      source: data.source,
      updated_at: data.updated_at ?? null,
    };
  } catch {
    return fallback;
  }
}

export function docFromBundle(bundle: LegalBundle, id: LegalDocId): LegalDoc {
  return bundle.docs.find((d) => d.id === id) || LEGAL_DOCS.find((d) => d.id === id)!;
}

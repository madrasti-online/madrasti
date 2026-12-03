import { useMemo, useState } from "react";
import { Volume2 } from "lucide-react";

/** Central semantic colours — must match apps/api/.../grammar_roles.py */
export const GRAMMAR_ROLE_COLORS: Record<string, { label: string; color: string; kind: string }> = {
  subject: { label: "المبتدأ", color: "#1d4ed8", kind: "grammar" },
  predicate: { label: "الخبر", color: "#15803d", kind: "grammar" },
  verb: { label: "الفعل", color: "#7e22ce", kind: "grammar" },
  agent: { label: "الفاعل", color: "#1d4ed8", kind: "grammar" },
  object: { label: "المفعول به", color: "#b45309", kind: "grammar" },
  past: { label: "الماضي", color: "#7e22ce", kind: "morphology" },
  present: { label: "المضارع", color: "#0369a1", kind: "morphology" },
  imperative: { label: "الأمر", color: "#be185d", kind: "morphology" },
  root: { label: "الجذر", color: "#0f766e", kind: "morphology" },
  pattern: { label: "الوزن", color: "#a16207", kind: "morphology" },
  singular: { label: "المفرد", color: "#1d4ed8", kind: "morphology" },
  dual: { label: "المثنى", color: "#15803d", kind: "morphology" },
  plural: { label: "الجمع", color: "#b45309", kind: "morphology" },
  meaning: { label: "المعنى", color: "#1d4ed8", kind: "teaching" },
  example: { label: "مثال", color: "#15803d", kind: "teaching" },
  form: { label: "الشكل", color: "#7e22ce", kind: "teaching" },
  rule: { label: "قاعدة", color: "#b45309", kind: "teaching" },
  note: { label: "ملاحظة", color: "#0f766e", kind: "teaching" },
  comprehension: { label: "فهم النص", color: "#1d4ed8", kind: "teaching" },
  answer: { label: "الإجابة", color: "#15803d", kind: "teaching" },
  compare_a: { label: "مقارنة أ", color: "#1d4ed8", kind: "teaching" },
  compare_b: { label: "مقارنة ب", color: "#7e22ce", kind: "teaching" },
  correct: { label: "صحيح", color: "#15803d", kind: "teaching" },
  incorrect: { label: "خطأ شائع", color: "#b91c1c", kind: "teaching" },
};

export type VisualDefinition = { label: string; text: string; role: string };
export type VisualToken = {
  text: string;
  role: string;
  analysis?: string;
  case?: string;
  mark?: string;
};

export type VisualTeachingContent = {
  kind?: string;
  template_id?: string;
  title?: string;
  image?: string;
  image_url?: string;
  image_alt?: string;
  sentence?: string;
  definitions?: VisualDefinition[];
  tokens?: VisualToken[];
  note?: string;
  audio?: string | null;
  text?: string;
};

function roleStyle(role: string) {
  const meta = GRAMMAR_ROLE_COLORS[role] || { label: role || "—", color: "#475569", kind: "unknown" };
  return meta;
}

export function isVisualTeachingPage(page: Record<string, unknown> | null | undefined) {
  if (!page) return false;
  return (
    page.kind === "visual_teaching" ||
    Boolean(page.template_id) ||
    (Array.isArray(page.definitions) && page.definitions.length > 0)
  );
}

export function VisualTeachingPage({ page }: { page: VisualTeachingContent }) {
  const [selected, setSelected] = useState<number | null>(null);
  const image = page.image_url || page.image;
  const tokens = page.tokens || [];
  const definitions = page.definitions || [];
  const legend = useMemo(() => {
    const ids = new Set<string>();
    definitions.forEach((d) => ids.add(d.role));
    tokens.forEach((t) => ids.add(t.role));
    return Array.from(ids);
  }, [definitions, tokens]);

  return (
    <article className="vt-page" dir="rtl">
      <header className="vt-head">
        <h2 className="vt-title">{page.title || "شرح"}</h2>
        {page.template_id ? <span className="vt-template-tag">{page.template_id}</span> : null}
      </header>

      {image ? (
        <figure className="vt-figure">
          <img src={image} alt={page.image_alt || ""} />
          {page.image_alt ? <figcaption>{page.image_alt}</figcaption> : null}
        </figure>
      ) : (
        <div className="vt-missing-media" role="status">
          هذه الصفحة تتطلب صورة تعليمية معتمدة — لم تُعرض لأنها غير متوفرة.
        </div>
      )}

      {legend.length ? (
        <ul className="vt-legend" aria-label="مفتاح الألوان">
          {legend.map((rid) => {
            const meta = roleStyle(rid);
            return (
              <li key={rid}>
                <span className="vt-swatch" style={{ background: meta.color }} aria-hidden />
                <span>{meta.label}</span>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="vt-definitions">
        {definitions.map((d, i) => {
          const meta = roleStyle(d.role);
          return (
            <section
              key={`${d.label}-${i}`}
              className="vt-def-card"
              style={{ borderColor: meta.color }}
            >
              <strong style={{ color: meta.color }}>{d.label}</strong>
              <p>{d.text}</p>
            </section>
          );
        })}
      </div>

      <div className="vt-sentence" aria-label="الجملة التعليمية">
        {tokens.length ? (
          tokens.map((t, i) => {
            const meta = roleStyle(t.role);
            const active = selected === i;
            return (
              <button
                key={`${t.text}-${i}`}
                type="button"
                className={`vt-token ${active ? "active" : ""}`}
                style={{ color: meta.color, borderColor: meta.color }}
                onClick={() => setSelected(active ? null : i)}
                aria-pressed={active}
                title={meta.label}
              >
                <span className="vt-token-text">{t.text}</span>
                <span className="vt-token-label">{meta.label}</span>
              </button>
            );
          })
        ) : (
          <p className="vt-sentence-plain">{page.sentence || page.text || ""}</p>
        )}
      </div>

      {tokens.length ? (
        <div className="vt-analysis">
          {tokens.map((t, i) => {
            const meta = roleStyle(t.role);
            const highlight = selected === null || selected === i;
            return (
              <section
                key={`a-${i}`}
                className={`vt-analysis-card ${highlight ? "" : "dim"}`}
                style={{ borderColor: meta.color }}
              >
                <strong style={{ color: meta.color }}>{t.text}</strong>
                <div className="vt-analysis-meta">
                  <span>{meta.label}</span>
                  {t.case ? <span>· {t.case}</span> : null}
                  {t.mark ? <span>· {t.mark}</span> : null}
                </div>
                {t.analysis ? <p>{t.analysis}</p> : null}
              </section>
            );
          })}
        </div>
      ) : null}

      {page.note ? (
        <aside className="vt-note">
          <strong>ملاحظة</strong>
          <p>{page.note}</p>
        </aside>
      ) : null}

      {page.audio ? (
        <button type="button" className="vt-audio" onClick={() => new Audio(String(page.audio)).play()}>
          <Volume2 size={18} /> استمع
        </button>
      ) : null}
    </article>
  );
}

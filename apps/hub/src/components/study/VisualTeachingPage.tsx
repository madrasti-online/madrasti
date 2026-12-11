import { useMemo, useState, type ReactNode } from "react";
import { mediaUrl } from "@/lib/api";
import { WordHighlightNarration, type WordTiming } from "@/components/study/WordHighlightNarration";
import { hasAuthoredBalancePair, hasRevealableTeachingParts } from "@/lib/lessonThemeMatch";
import { resolveWordLookup, type WordLookupBundle } from "@/lib/wordLookup";

import { ui } from "@/lib/i18n";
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
  compare_a: { label: "المشبّه", color: "#1d4ed8", kind: "teaching" },
  compare_b: { label: "المشبّه به", color: "#7e22ce", kind: "teaching" },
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
  audio_url?: string | null;
  audio_clip_id?: number | null;
  audio_status?: string | null;
  audio_approved?: boolean | null;
  audio_playback_allowed?: boolean | null;
  timing_review_required?: boolean | null;
  word_timings?: WordTiming[] | { words?: WordTiming[] } | null;
  alignment_status?: string | null;
  text?: string;
  recording_script_ar?: string | null;
  student_transcript_visibility?: string | null;
  /** paragraph | fact_lines | step_lines — per-lesson student-friendly layout */
  text_display?: string | null;
};

function normalizeWordTimings(
  raw: VisualTeachingContent["word_timings"],
): WordTiming[] | undefined {
  if (!raw) return undefined;
  if (Array.isArray(raw)) return raw.length ? raw : undefined;
  if (typeof raw === "object" && Array.isArray(raw.words)) {
    return raw.words.length ? raw.words : undefined;
  }
  return undefined;
}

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

function isObjectiveDef(d: VisualDefinition) {
  const label = String(d.label || "").trim();
  return label === "هدف" || label.startsWith("هدف");
}

function isInstructionDef(d: VisualDefinition) {
  const label = String(d.label || "").trim();
  return label === "التعليمات" || label === "تعليمات";
}

function norm(s: string) {
  return s.replace(/\s+/g, " ").trim();
}

/** Image-generation briefs must never appear as student-facing text/captions. */
function isImageStudioBrief(s: string) {
  const t = String(s || "").trim();
  if (!t) return false;
  return /بلا\s*نص\s*أو\s*شعار|رسم\s*تعليمي\s*واضح|studio\s*brief/i.test(t);
}

export function VisualTeachingPage({
  page,
  revealListeningScript = false,
  autoPlayAudio = false,
  themeLayout = "visual",
  muted = false,
  dockExtras = null,
}: {
  page: VisualTeachingContent;
  /** Studio/preview: show hidden listening passage for QA + word highlighting */
  revealListeningScript?: boolean;
  /** Start narration audio when remounting after «اقرأ من جديد» */
  autoPlayAudio?: boolean;
  /** visual = illustrated explanation theme; legacy keeps stacked layout */
  themeLayout?: "visual" | "legacy";
  muted?: boolean;
  /** Icon tools for the bottom audio dock (translation / mute). */
  dockExtras?: ReactNode;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [objOpen, setObjOpen] = useState(false);
  const [revealedRules, setRevealedRules] = useState(1);
  const image = mediaUrl(page.image_url || page.image) || undefined;
  const tokens = page.tokens || [];
  const definitions = (page.definitions || []).filter((d) => String(d.text || "").trim());
  const objectives = definitions.filter(isObjectiveDef);
  const instructionText = definitions.filter(isInstructionDef).map((d) => String(d.text || "").trim()).find(Boolean);

  const sentenceOnlyRaw = String(page.sentence || "").trim();
  const textOnlyRaw = String(page.text || "").trim();
  const sentenceOnly = isImageStudioBrief(sentenceOnlyRaw) ? "" : sentenceOnlyRaw;
  const textOnly = isImageStudioBrief(textOnlyRaw) ? "" : textOnlyRaw;
  const rawBody = String(textOnly || sentenceOnly || "").trim();
  const recordingScript = String(page.recording_script_ar || "").trim();
  const displayMode = String(page.text_display || "paragraph");
  const hideTranscript =
    String(page.student_transcript_visibility || "") === "after_submission_only" ||
    (Boolean(recordingScript) &&
      Boolean(instructionText) &&
      norm(rawBody) === norm(instructionText) &&
      norm(recordingScript) !== norm(instructionText));
  // Prefer short sentence as hero when longer text just appends teaching notes.
  // NEVER do this for fact_lines / step_lines — those multi-line bodies are intentional.
  let bodyText = rawBody;
  const multiLineLayout = displayMode === "fact_lines" || displayMode === "step_lines" || rawBody.includes("\n");
  if (
    !multiLineLayout &&
    sentenceOnly &&
    rawBody &&
    rawBody !== sentenceOnly &&
    rawBody.startsWith(sentenceOnly)
  ) {
    const rest = rawBody.slice(sentenceOnly.length).trim();
    // Only collapse when the remainder looks like trailing explanation, not more content lines
    if (rest && !rest.startsWith("\n")) {
      bodyText = sentenceOnly;
    }
  }
  // Instruction belongs in the start-line chip — not as the narration body.
  if (bodyText && instructionText && norm(bodyText) === norm(instructionText)) {
    bodyText = "";
  }
  // Never treat the instruction itself as the readable/narrated passage.
  const scriptIsInstruction =
    Boolean(recordingScript) &&
    ((instructionText && norm(recordingScript) === norm(instructionText)) ||
      (/^(اقْ?رَ?أ|اِقْرَأ|اقرأ|اسْ?تَمِع|استمع)/.test(recordingScript) &&
        recordingScript.length < 80 &&
        Boolean(bodyText) &&
        norm(recordingScript) !== norm(bodyText)));
  // Narration for WHN: use vocalized recording script when available (and allowed),
  // but fall back to educational body if script is only an instruction line.
  const showScript =
    Boolean(recordingScript) && !scriptIsInstruction && (!hideTranscript || revealListeningScript);
  const narrationText = showScript ? recordingScript : bodyText;
  const listenOnly = Boolean((page.audio || page.audio_url) && !narrationText && !tokens.length);
  const wordTimings = normalizeWordTimings(page.word_timings);
  const bodyNorm = norm(narrationText || bodyText);

  // Teaching cards AFTER the main read — never repeat body / instruction / objective
  const teachingDefs = definitions.filter((d) => {
    if (isObjectiveDef(d) || isInstructionDef(d)) return false;
    const label = String(d.label || "").trim();
    const text = String(d.text || "").trim();
    if (!text) return false;
    if (bodyNorm && norm(text) === bodyNorm) return false;
    if (label === "النص" || label === "نص" || label === "الجملة") return false;
    return true;
  });

  const imageAltRaw = String(page.image_alt || "").trim();
  const imageAltSafe = isImageStudioBrief(imageAltRaw) ? "" : imageAltRaw;
  const showCaption =
    Boolean(imageAltSafe) &&
    norm(imageAltSafe) !== norm(String(page.title || "")) &&
    norm(imageAltSafe) !== bodyNorm;

  // Color legend only when colored tokens exist (otherwise it confuses kids)
  const legend = useMemo(() => {
    if (!tokens.length) return [] as string[];
    const ids = new Set<string>();
    tokens.forEach((t) => ids.add(t.role));
    return Array.from(ids);
  }, [tokens]);

  const showBody = Boolean(tokens.length || narrationText || page.audio || page.audio_url);
  const audioApproved =
    page.audio_playback_allowed !== false &&
    (page.audio_status === "approved" ||
      page.audio_approved === true ||
      (page.audio_status == null &&
        page.audio_approved == null &&
        page.timing_review_required !== true &&
        (page.alignment_status === "aligned" || page.alignment_status === "review")));

  const hideForLookup =
    hideTranscript && !revealListeningScript && Boolean(recordingScript) && !showScript;
  const wordLookup: WordLookupBundle | null = resolveWordLookup(page as Record<string, unknown>, {
    text: String(narrationText || bodyText || ""),
    wordTimings: wordTimings ?? null,
    audioUrl: page.audio || page.audio_url || null,
    allowLookup: !hideForLookup && !listenOnly,
  });

  const themed = themeLayout === "visual";
  const progressive = themed && hasRevealableTeachingParts(page as Record<string, unknown>);
  const showBalance = themed && hasAuthoredBalancePair(page as Record<string, unknown>);
  const visibleDefs = progressive ? teachingDefs.slice(0, Math.max(1, revealedRules)) : teachingDefs;
  const canRevealMore = progressive && revealedRules < teachingDefs.length;

  const balanceLeft =
    tokens.find((t) => ["past", "present", "form", "root"].includes(String(t.role || "")))?.text ||
    tokens[0]?.text ||
    "";
  const balanceRight =
    tokens.find((t) => String(t.role || "") === "pattern")?.text || tokens[1]?.text || "";

  const mediaBlock = image ? (
    <figure className={`vt-figure ${themed ? "lt-visual-figure" : ""}`}>
      <img
        src={image}
        alt={imageAltSafe || page.title || ""}
        onError={(e) => {
          const fig = e.currentTarget.closest("figure");
          if (fig) fig.style.display = "none";
        }}
      />
      {showCaption ? <figcaption>{imageAltSafe}</figcaption> : null}
    </figure>
  ) : showBalance ? (
    <div className="lt-balance" aria-label={ui("ميزان الصرف", "Morphology balance")}>
      <div className="lt-balance-pan">
        <strong>{balanceLeft}</strong>
      </div>
      <div className="lt-balance-beam" aria-hidden />
      <div className="lt-balance-pan">
        <strong>{balanceRight}</strong>
      </div>
    </div>
  ) : null;

  const bodyBlock = showBody ? (
    <div
      className={`vt-sentence vt-read-hero vt-display-${page.text_display || "paragraph"}`}
      aria-label={ui("النص للقراءة", "Text to read")}
    >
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
      ) : page.template_id === "reading" || page.audio || page.audio_url || showScript ? (
        <WordHighlightNarration
          text={String(narrationText)}
          audioUrl={page.audio || page.audio_url}
          wordTimings={wordTimings}
          alignmentStatus={page.alignment_status}
          audioApproved={audioApproved}
          listenOnly={listenOnly}
          autoPlay={autoPlayAudio}
          wordLookup={wordLookup}
          muted={muted}
          themePassage={themed}
          dockExtras={themed ? dockExtras : null}
          className={`whn-display-${page.text_display || (themed ? "paragraphs" : "paragraph")}`}
        />
      ) : (
        <>
          <p
            className={`vt-sentence-plain vt-display-${page.text_display || "paragraph"}`}
            style={
              themed
                ? {
                    fontFamily: '"Noto Sans Arabic", "IBM Plex Sans Arabic", Tahoma, sans-serif',
                    fontSize: 16,
                    fontWeight: 400,
                    lineHeight: 1.9,
                    whiteSpace: "pre-wrap",
                  }
                : undefined
            }
          >
            {narrationText}
          </p>
          {themed && dockExtras ? (
            <div className="lt-audio-dock" role="toolbar" aria-label={ui("أدوات الدرس", "Lesson tools")}>
              <span className="lt-dock-spacer" />
              {dockExtras}
            </div>
          ) : null}
        </>
      )}
    </div>
  ) : null;

  const defsBlock = teachingDefs.length ? (
    <div className="vt-definitions" aria-label={ui("شرح الأجزاء", "Explanation of the parts")}>
      {!progressive ? <p className="vt-parts-label">{ui("شرح الأجزاء", "Explanation of the parts")}</p> : null}
      {visibleDefs.map((d, i) => {
        const meta = roleStyle(d.role);
        return (
          <section key={`${d.label}-${i}`} className="vt-def-card lt-mapping-row" style={{ borderColor: meta.color }}>
            <strong style={{ color: meta.color }}>{d.label}</strong>
            <p>{d.text}</p>
          </section>
        );
      })}
      {canRevealMore ? (
        <button
          type="button"
          className="lt-reveal-btn"
          onClick={() => setRevealedRules((n) => Math.min(teachingDefs.length, n + 1))}
        >
          {ui("اعرض القاعدة التالية", "Show next rule")}
        </button>
      ) : null}
    </div>
  ) : null;

  return (
    <article
      className={`vt-page ${themed ? "lt-visual-page" : ""}`}
      dir="rtl"
      lang="ar"
      translate="no"
    >
      <header className="vt-head">
        <h2 className="vt-title">{page.title || ui("شرح", "Explanation")}</h2>
        <div className="vt-head-tools">
          {objectives.length ? (
            <div className="vt-hint-wrap">
              <button
                type="button"
                className={`vt-obj-btn ${objOpen ? "open" : ""}`}
                aria-label={ui("هدف", "Goal")}
                aria-expanded={objOpen}
                title={ui("هدف", "Goal")}
                onClick={() => setObjOpen((v) => !v)}
              >
                <span className="vt-obj-i" aria-hidden>
                  i
                </span>
                <span>{ui("هدف", "Goal")}</span>
              </button>
              {objOpen ? (
                <div className="vt-hint-pop vt-obj-pop" role="dialog" aria-label={ui("هدف", "Goal")}>
                  {objectives.map((o, i) => (
                    <p key={`obj-${i}`}>{o.text}</p>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {themed ? (
        <div className="lt-explanation-layout">
          <div className="lt-scale-area">{mediaBlock}</div>
          <div className="lt-explanation-copy">
            {instructionText ? (
              <p className="vt-start-line" aria-label={ui("التعليمات", "Instructions")}>
                <span className="vt-start-label">{ui("ابدأ من هنا", "Start here")}</span>
                <span className="vt-start-text">{instructionText}</span>
              </p>
            ) : null}
            {bodyBlock}
            {legend.length ? (
              <ul className="vt-legend" aria-label={ui("مفتاح الألوان", "Colour key")}>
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
            {defsBlock}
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
          </div>
        </div>
      ) : (
        <>
          {mediaBlock}
          {instructionText ? (
            <p className="vt-start-line" aria-label={ui("التعليمات", "Instructions")}>
              <span className="vt-start-label">{ui("ابدأ من هنا", "Start here")}</span>
              <span className="vt-start-text">{instructionText}</span>
            </p>
          ) : null}
          {bodyBlock}
          {legend.length ? (
            <ul className="vt-legend" aria-label={ui("مفتاح الألوان", "Colour key")}>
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
          {defsBlock}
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
        </>
      )}

      {page.note ? (
        <aside className={`vt-note ${themed ? "lt-example-note" : ""}`}>
          <strong>{ui("ملاحظة", "Note")}</strong>
          <p>{page.note}</p>
        </aside>
      ) : null}
    </article>
  );
}

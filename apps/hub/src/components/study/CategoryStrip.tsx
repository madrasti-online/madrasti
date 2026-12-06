import { LIBRARY_CATEGORIES, DEFAULT_CATEGORY_THEME } from "@/lib/category-covers";

type Props = {
  active: string;
  onChange: (label: string) => void;
  counts?: Record<string, number>;
  /** Show every catalog category even when count is 0 */
  showAll?: boolean;
  allLabel?: string;
  allCount?: number;
};

export function CategoryStrip({
  active,
  onChange,
  counts = {},
  showAll = true,
  allLabel = "كل الأقسام",
  allCount,
}: Props) {
  const cats = showAll
    ? LIBRARY_CATEGORIES
    : LIBRARY_CATEGORIES.filter((c) => (counts[c.label] || 0) > 0);

  return (
    <div className="category-strip panel mb-4" dir="rtl">
      <button
        type="button"
        className={`category-chip ${!active ? "is-active" : ""}`}
        onClick={() => onChange("")}
      >
        <img src="/study/category-covers/default.jpg" alt="" />
        <span
          className="category-chip-title"
          style={{ background: DEFAULT_CATEGORY_THEME.color, color: DEFAULT_CATEGORY_THEME.textColor }}
        >
          {allLabel}
        </span>
        {typeof allCount === "number" ? <em>{allCount}</em> : null}
      </button>
      {cats.map((c) => {
        const n = counts[c.label] ?? 0;
        return (
          <button
            type="button"
            key={c.id}
            className={`category-chip ${active === c.label ? "is-active" : ""}`}
            onClick={() => onChange(active === c.label ? "" : c.label)}
          >
            <img src={c.cover} alt={c.label} />
            <span className="category-chip-title" style={{ background: c.color, color: c.textColor }}>
              {c.label}
            </span>
            <em>{n}</em>
          </button>
        );
      })}
    </div>
  );
}

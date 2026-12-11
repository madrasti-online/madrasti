import { PUBLIC_LOCALE_META, type PublicLocale } from "@/lib/public-locales";

/** Compact flag image + emoji fallback for language rows. */
export function LanguageFlag({
  locale,
  className = "",
  size = 20,
}: {
  locale: PublicLocale;
  className?: string;
  size?: number;
}) {
  const meta = PUBLIC_LOCALE_META[locale];
  const code = meta?.flagCode || "gb";
  const label = meta?.englishName || locale;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[3px] shadow-[0_0_0_1px_rgba(0,0,0,0.08)] ${className}`}
      style={{ width: size, height: Math.round(size * 0.75) }}
      aria-hidden
      title={label}
    >
      <img
        src={`https://flagcdn.com/w40/${code}.png`}
        srcSet={`https://flagcdn.com/w80/${code}.png 2x`}
        width={size}
        height={Math.round(size * 0.75)}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover"
        onError={(e) => {
          const el = e.currentTarget;
          el.style.display = "none";
          const parent = el.parentElement;
          if (parent && !parent.querySelector("[data-flag-emoji]")) {
            const span = document.createElement("span");
            span.dataset.flagEmoji = "1";
            span.className = "text-[15px] leading-none";
            span.textContent = meta?.flag || "🏳️";
            parent.appendChild(span);
          }
        }}
      />
    </span>
  );
}

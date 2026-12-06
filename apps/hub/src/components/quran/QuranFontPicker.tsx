import { QURAN_TEXT_FONTS, useQuranTextFont } from "@/lib/quran-font";

export function QuranFontPicker() {
  const { font, setFont } = useQuranTextFont();
  return (
    <div className="quran-font-picker" role="group" aria-label="Quran text font">
      <span className="quran-font-picker-label">Text font</span>
      {QURAN_TEXT_FONTS.map((opt) => (
        <button
          key={opt.key}
          type="button"
          className={font === opt.key ? "on" : ""}
          style={{ fontFamily: opt.stack }}
          aria-pressed={font === opt.key}
          onClick={() => setFont(opt.key)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

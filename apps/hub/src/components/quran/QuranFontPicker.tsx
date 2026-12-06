import { QURAN_TEXT_FONTS, useQuranTextFont } from "@/lib/quran-font";

import { tx } from "@/lib/i18n";
export function QuranFontPicker() {
  const { font, setFont } = useQuranTextFont();
  return (
    <div className="quran-font-picker" role="group" aria-label={tx("Quran text font", "خط نص القرآن")}>
      <span className="quran-font-picker-label">{tx("Text font", "الخط")}</span>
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

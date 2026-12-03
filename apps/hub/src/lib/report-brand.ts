import { BRAND } from "@/lib/brand";

/** Dark/teal Madrasti mark for light paper (reports, PDF, Excel). */
export function reportMadrastiLogoUrl(): string {
  const path = BRAND.logoSrc.startsWith("/") ? BRAND.logoSrc : `/${BRAND.logoSrc}`;
  // Prefer production CDN host so Excel/PDF blobs always resolve the mark.
  return `https://${BRAND.domain}${path}`;
}

export function escapeReportHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Always includes the dark Madrasti logo on report exports.
 * Optional school/tutor mark on the left; Madrasti on the right.
 */
export function reportBrandHeaderHtml(opts?: {
  title?: string;
  subtitle?: string;
  leftLogoUrl?: string | null;
  leftName?: string | null;
}): string {
  const title = opts?.title || BRAND.name;
  const subtitle = opts?.subtitle || "Report";
  const madrastiUrl = reportMadrastiLogoUrl();
  const leftName = opts?.leftName || title;
  const leftLogo = opts?.leftLogoUrl
    ? `<img src="${escapeReportHtml(opts.leftLogoUrl)}" alt="${escapeReportHtml(leftName)}" style="height:56px;max-width:140px;object-fit:contain" />`
    : opts?.leftName
      ? `<div style="height:56px;width:56px;border-radius:12px;background:${BRAND.primary};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700">${escapeReportHtml(leftName.slice(0, 1))}</div>`
      : "";
  const leftText = `<div>
      <div style="font-size:22px;font-weight:800;color:#111">${escapeReportHtml(title)}</div>
      <div style="font-size:12px;color:#666;text-transform:uppercase;letter-spacing:.04em">${escapeReportHtml(subtitle)}</div>
    </div>`;
  return `<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:2px solid ${BRAND.primary};padding-bottom:16px;margin-bottom:20px">
    <div style="display:flex;align-items:center;gap:12px">${leftLogo}${leftText}</div>
    <div style="text-align:right">
      <img src="${escapeReportHtml(madrastiUrl)}" alt="Madrasti" style="height:52px;max-width:160px;object-fit:contain" />
      <div style="font-size:11px;color:#666;margin-top:4px">Powered by ${escapeReportHtml(BRAND.name)}</div>
    </div>
  </div>`;
}

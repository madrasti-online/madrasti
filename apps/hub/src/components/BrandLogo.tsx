import logo from "@/assets/madrasti-logo.png.asset.json";
import logoWhite from "@/assets/madrasti-logo-white.png.asset.json";

/** Madrasti mark — use `onDark` on dark panels (admin sidebar, dark headers). */
export function BrandLogo({
  onDark = false,
  className = "h-10 w-auto object-contain",
  alt = "مدرستي — Madrasti",
}: {
  onDark?: boolean;
  className?: string;
  alt?: string;
}) {
  return <img src={onDark ? logoWhite.url : logo.url} alt={alt} className={className} />;
}

/** Auto-switches with `.dark` on an ancestor (light logo + white logo for dark mode). */
export function BrandLogoAdaptive({
  className = "h-10 w-auto object-contain",
  alt = "مدرستي — Madrasti",
}: {
  className?: string;
  alt?: string;
}) {
  return (
    <>
      <img src={logo.url} alt={alt} className={`${className} dark:hidden`} />
      <img src={logoWhite.url} alt={alt} className={`${className} hidden dark:block`} />
    </>
  );
}

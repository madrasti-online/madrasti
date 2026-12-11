import type { AnchorHTMLAttributes, ReactNode } from "react";
import { useLocalePath } from "@/lib/locale-link";

/** Public-site link that prefixes the active `/{locale}` path. Uses <a> for SEO-friendly locale URLs. */
export function LocaleLink({
  path,
  children,
  className,
  ...rest
}: {
  path: string;
  children: ReactNode;
  className?: string;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const lp = useLocalePath();
  return (
    <a href={lp(path)} className={className} {...rest}>
      {children}
    </a>
  );
}

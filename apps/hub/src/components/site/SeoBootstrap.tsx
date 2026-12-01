"use client";

import { useEffect } from "react";
import { fetchPublicSeo } from "@/lib/api";

/** Injects verification tags + analytics from public SEO settings. */
export function SeoBootstrap() {
  useEffect(() => {
    void (async () => {
      try {
        const seo = await fetchPublicSeo();
        const head = document.head;

        const ensureMeta = (attrs: Record<string, string>) => {
          const key = attrs.name ? `meta[name="${attrs.name}"]` : `meta[property="${attrs.property}"]`;
          let el = head.querySelector(key) as HTMLMetaElement | null;
          if (!el) {
            el = document.createElement("meta");
            Object.entries(attrs).forEach(([k, v]) => el!.setAttribute(k, v));
            head.appendChild(el);
          } else if (attrs.content) {
            el.setAttribute("content", attrs.content);
          }
        };

        if (seo.default_meta_title) {
          if (!document.title || document.title === "Madrasti") document.title = seo.default_meta_title;
        }
        if (seo.default_meta_description) {
          ensureMeta({ name: "description", content: seo.default_meta_description });
        }
        if (seo.gsc_verification) {
          ensureMeta({ name: "google-site-verification", content: seo.gsc_verification });
        }
        if (seo.bing_verification) {
          ensureMeta({ name: "msvalidate.01", content: seo.bing_verification });
        }

        if (seo.ga4_measurement_id && !document.getElementById("madrasti-ga4")) {
          const s1 = document.createElement("script");
          s1.id = "madrasti-ga4";
          s1.async = true;
          s1.src = `https://www.googletagmanager.com/gtag/js?id=${seo.ga4_measurement_id}`;
          head.appendChild(s1);
          const s2 = document.createElement("script");
          s2.id = "madrasti-ga4-config";
          s2.innerHTML = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${seo.ga4_measurement_id}');`;
          head.appendChild(s2);
        }
      } catch {
        /* SEO optional when API down */
      }
    })();
  }, []);

  return null;
}

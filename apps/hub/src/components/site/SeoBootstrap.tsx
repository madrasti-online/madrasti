"use client";

import { useEffect } from "react";
import { fetchPublicSeo } from "@/lib/api";
import { readCookieConsent, type CookieConsentState } from "@/components/site/CookieConsent";

function injectAnalytics(seo: {
  ga4_measurement_id?: string | null;
  meta_pixel_id?: string | null;
  tiktok_pixel_id?: string | null;
}) {
  const head = document.head;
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
  if (seo.meta_pixel_id && !document.getElementById("madrasti-meta-pixel")) {
    const s = document.createElement("script");
    s.id = "madrasti-meta-pixel";
    s.innerHTML = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${seo.meta_pixel_id}');fbq('track','PageView');`;
    head.appendChild(s);
  }
  if (seo.tiktok_pixel_id && !document.getElementById("madrasti-tiktok-pixel")) {
    const s = document.createElement("script");
    s.id = "madrasti-tiktok-pixel";
    s.innerHTML = `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=i,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};var o=document.createElement("script");o.type="text/javascript",o.async=!0,o.src=i+"?sdkid="+e+"&lib="+t;var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${seo.tiktok_pixel_id}');ttq.page()}(window,document,'ttq');`;
    head.appendChild(s);
  }
}

/** Injects verification tags + analytics from public SEO settings (analytics gated by consent). */
export function SeoBootstrap() {
  useEffect(() => {
    let seoCache: Awaited<ReturnType<typeof fetchPublicSeo>> | null = null;

    const apply = (consent: CookieConsentState | null) => {
      if (!seoCache) return;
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
      if (seoCache.gsc_verification) {
        ensureMeta({ name: "google-site-verification", content: seoCache.gsc_verification });
      }
      if (seoCache.bing_verification) {
        ensureMeta({ name: "msvalidate.01", content: seoCache.bing_verification });
      }
      if (consent?.analytics) {
        injectAnalytics(seoCache);
      }
    };

    void (async () => {
      try {
        seoCache = await fetchPublicSeo();
        apply(readCookieConsent());
      } catch {
        /* SEO optional when API down */
      }
    })();

    const onConsent = (e: Event) => {
      const detail = (e as CustomEvent<CookieConsentState>).detail;
      apply(detail ?? readCookieConsent());
    };
    window.addEventListener("madrasti-cookie-consent", onConsent as EventListener);
    return () => window.removeEventListener("madrasti-cookie-consent", onConsent as EventListener);
  }, []);

  return null;
}

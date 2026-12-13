import { useEffect } from "react";
import { API_BASE } from "@/lib/api";
import { getPublicLocaleOverride } from "@/lib/i18n";

declare global {
  interface Window {
    chatwootSDK?: { run: (opts: { websiteToken: string; baseUrl: string }) => void };
    chatwootSettings?: Record<string, unknown>;
  }
}

/** Public Chatwoot bubble. Hidden until the website channel is enabled with a token. */
export function ChatwootWidget() {
  useEffect(() => {
    let cancelled = false;
    void fetch(`${API_BASE}/modules/engagement/public/widget`)
      .then((r) => r.json())
      .then((cfg: { enabled?: boolean; base_url?: string; website_token?: string; locale_map?: Record<string, string> }) => {
        if (cancelled || !cfg?.enabled || !cfg.website_token || !cfg.base_url) return;
        if (document.getElementById("cw-widget-script")) return;
        const loc = getPublicLocaleOverride() || "en";
        const mapped = (cfg.locale_map || {})[loc] || "en";
        window.chatwootSettings = {
          hideMessageBubble: false,
          position: "left",
          locale: mapped,
          type: "standard",
          launcherTitle: "Chat",
        };
        const s = document.createElement("script");
        s.id = "cw-widget-script";
        s.src = `${cfg.base_url.replace(/\/$/, "")}/packs/js/sdk.js`;
        s.defer = true;
        s.async = true;
        s.onload = () => {
          window.chatwootSDK?.run({ websiteToken: cfg.website_token as string, baseUrl: cfg.base_url as string });
        };
        document.body.appendChild(s);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}

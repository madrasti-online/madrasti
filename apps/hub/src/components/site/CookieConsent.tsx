import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { useLang } from "@/lib/i18n";
import { LocaleLink } from "@/components/site/LocaleLink";

export const COOKIE_CONSENT_KEY = "madrasti-cookie-consent";

export type CookieConsentState = {
  necessary: true;
  analytics: boolean;
  updatedAt: string;
};

export function readCookieConsent(): CookieConsentState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CookieConsentState;
    if (parsed && typeof parsed.analytics === "boolean") return { necessary: true, analytics: parsed.analytics, updatedAt: parsed.updatedAt };
  } catch {
    /* ignore */
  }
  return null;
}

export function writeCookieConsent(analytics: boolean): CookieConsentState {
  const state: CookieConsentState = {
    necessary: true,
    analytics,
    updatedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent("madrasti-cookie-consent", { detail: state }));
  } catch {
    /* ignore */
  }
  return state;
}

export function CookieConsent() {
  const { t } = useLang();
  const [visible, setVisible] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  useEffect(() => {
    const existing = readCookieConsent();
    if (!existing) setVisible(true);
  }, []);

  if (!visible) return null;

  const label = (key: string, fallback: string) => (t(key) !== key ? t(key) : fallback);

  const acceptAll = () => {
    writeCookieConsent(true);
    setVisible(false);
  };
  const rejectOptional = () => {
    writeCookieConsent(false);
    setVisible(false);
  };
  const save = () => {
    writeCookieConsent(analytics);
    setVisible(false);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[70] p-4">
      <div className="mx-auto max-w-3xl rounded-2xl border bg-background p-5 shadow-[var(--shadow-soft)]">
        <h2 className="text-base font-bold">{label("cookie.banner_title", "Cookies")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {label(
            "cookie.banner_body",
            "We use necessary cookies to run the site. Optional analytics cookies help us improve Madrasti.",
          )}{" "}
          <LocaleLink path="/cookies" className="font-semibold text-primary hover:underline">
            {label("footer.cookies", "Cookies")}
          </LocaleLink>
        </p>

        {settingsOpen && (
          <div className="mt-4 space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold">{label("cookie.necessary", "Necessary")}</div>
                <p className="text-xs text-muted-foreground">
                  {label("cookie.necessary_blurb", "Required for security, language preference and core features.")}
                </p>
              </div>
              <Switch checked disabled aria-label={label("cookie.necessary", "Necessary")} />
            </div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold">{label("cookie.analytics", "Analytics")}</div>
                <p className="text-xs text-muted-foreground">
                  {label("cookie.analytics_blurb", "Helps us understand usage via privacy-respecting analytics.")}
                </p>
              </div>
              <Switch checked={analytics} onCheckedChange={setAnalytics} aria-label={label("cookie.analytics", "Analytics")} />
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={acceptAll}
            className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            {label("cookie.accept_all", "Accept all")}
          </button>
          <button type="button" onClick={rejectOptional} className="rounded-full border px-4 py-2 text-sm font-semibold">
            {label("cookie.reject_optional", "Reject optional")}
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            className="rounded-full border px-4 py-2 text-sm font-semibold"
          >
            {label("cookie.settings", "Settings")}
          </button>
          {settingsOpen && (
            <button type="button" onClick={save} className="rounded-full border px-4 py-2 text-sm font-semibold">
              {label("cookie.save", "Save")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

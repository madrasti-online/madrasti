import { useI18n } from "../../i18n";

/** The same Preferences destination is offered in each role's More menu. */
export function usePreferencesLinkLabels() {
  const { t } = useI18n();
  return { preferences: t("more.preferences"), preferencesSub: t("more.hint.preferences") };
}

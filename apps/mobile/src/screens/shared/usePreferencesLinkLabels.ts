import { useI18n } from "../../i18n";

/** Common destinations offered in every role's More menu. */
export function usePreferencesLinkLabels() {
  const { t } = useI18n();
  return {
    preferences: t("more.preferences"), preferencesSub: t("more.hint.preferences"),
    notifications: t("notifications.title"), notificationsSub: t("notifications.subtitle"),
  };
}

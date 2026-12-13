import { createFileRoute, Link } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

import { PageShell } from "@/components/site/SiteHeader";
import { ReportSafetyConcern } from "@/components/dash/ReportSafetyConcern";
import { useLang } from "@/lib/i18n";

export const Route = createFileRoute("/report")({
  beforeLoad: async () => redirectLegacyPublic("/report"),
});

export function ReportPage() {
  const { t } = useLang();
  return (
    <PageShell>
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <ReportSafetyConcern publicMode />
        <p className="mt-6 text-sm text-muted-foreground">
          {t("Read our")}{" "}
          <Link to="/safeguarding" className="font-semibold text-primary hover:underline">
            {t("Safeguarding")}
          </Link>{" "}
          {t("and")}{" "}
          <Link to="/privacy" className="font-semibold text-primary hover:underline">
            {t("Privacy Policy")}
          </Link>
          .
        </p>
      </div>
    </PageShell>
  );
}

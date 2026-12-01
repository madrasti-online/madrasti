import { createFileRoute, Link } from "@tanstack/react-router";
import { PageShell } from "@/components/site/SiteHeader";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Madrasti" },
      { name: "description", content: "How Madrasti collects and uses personal data." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <PageShell>
      <article className="mx-auto max-w-3xl px-6 py-12 prose prose-neutral dark:prose-invert">
        <h1>Privacy Policy</h1>
        <p className="text-muted-foreground">Last updated: 26 November 2026</p>
        <p>
          This policy explains what personal data Madrasti processes when you use our website and apps.
        </p>
        <h2>Data we collect</h2>
        <ul>
          <li>Account details (name, email, role, organisation links)</li>
          <li>School and tutor listing information you choose to publish</li>
          <li>Payment metadata from providers (we do not store full card numbers)</li>
          <li>Technical logs (IP, device/browser) for security and reliability</li>
        </ul>
        <h2>How we use data</h2>
        <p>
          To run accounts, directories, fees, marketplace, classroom sessions, support, and legal compliance.
          Optional analytics (for example GA4) only run when configured in Admin → SEO.
        </p>
        <h2>Sharing</h2>
        <p>
          We share data with processors needed to operate the service (hosting, email, payments, LiveKit,
          social login providers you choose). We do not sell personal data.
        </p>
        <h2>Retention &amp; rights</h2>
        <p>
          We keep data while your account is active and as required for legal or billing records. You may
          request access, correction, or deletion by emailing{" "}
          <a href="mailto:privacy@madrasti.online">privacy@madrasti.online</a>.
        </p>
        <h2>Contact</h2>
        <p>
          See also our <Link to="/terms">Terms of Service</Link>.
        </p>
      </article>
    </PageShell>
  );
}

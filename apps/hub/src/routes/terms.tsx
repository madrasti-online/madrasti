import { createFileRoute, Link } from "@tanstack/react-router";
import { PageShell } from "@/components/site/SiteHeader";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — Madrasti" },
      { name: "description", content: "Terms of Service for using Madrasti." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <PageShell>
      <article className="mx-auto max-w-3xl px-6 py-12 prose prose-neutral dark:prose-invert">
        <h1>Terms of Service</h1>
        <p className="text-muted-foreground">Last updated: 26 November 2026</p>
        <p>
          Madrasti (“we”, “us”) provides a school directory, parent tools, marketplace, and related services
          at madrasti.online. By creating an account or using the service you agree to these terms.
        </p>
        <h2>Accounts</h2>
        <p>
          You must provide accurate information and keep your credentials secure. Schools and tutors are
          responsible for content they publish. Parents are responsible for payments they authorise.
        </p>
        <h2>Payments</h2>
        <p>
          Fees and marketplace purchases are processed by third-party providers (for example Stripe or PayPal)
          or by bank transfer when offered. Refunds follow the seller’s or school’s policy unless required by law.
        </p>
        <h2>Acceptable use</h2>
        <p>
          Do not misuse the platform, scrape listings at scale, attempt unauthorised access, or post unlawful
          or harmful content. We may suspend accounts that breach these terms.
        </p>
        <h2>Liability</h2>
        <p>
          The service is provided as available. We are not liable for school decisions, tutoring outcomes, or
          third-party payment outages beyond what applicable law requires.
        </p>
        <h2>Contact</h2>
        <p>
          Questions: <a href="mailto:hello@madrasti.online">hello@madrasti.online</a>. See also our{" "}
          <Link to="/privacy">Privacy Policy</Link>.
        </p>
      </article>
    </PageShell>
  );
}

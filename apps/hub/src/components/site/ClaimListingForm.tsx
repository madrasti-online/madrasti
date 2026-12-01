import { useState } from "react";
import { BadgeCheck, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { submitClaim } from "@/lib/api";

type Props = {
  listingType: "school" | "tutor";
  listingId: number;
  listingName: string;
  alreadyClaimed?: boolean;
};

export function ClaimListingForm({ listingType, listingId, listingName, alreadyClaimed }: Props) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  if (alreadyClaimed) {
    return (
      <div className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)]">
        <div className="flex items-center gap-2 font-semibold text-primary">
          <BadgeCheck className="h-5 w-5" />
          Listing claimed
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          This {listingType} profile is already managed on Madrasti.
        </p>
      </div>
    );
  }

  if (done) {
    return (
      <div className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)]">
        <div className="flex items-center gap-2 font-semibold text-primary">
          <BadgeCheck className="h-5 w-5" />
          Claim submitted
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          We received your request for <b>{listingName}</b>. An admin will review it before publishing rights
          are granted.
        </p>
      </div>
    );
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) {
      setError("Enter your name");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email");
      return;
    }
    setBusy(true);
    try {
      const result = await submitClaim({
        listing_type: listingType,
        listing_id: listingId,
        requester_name: name.trim(),
        requester_email: email.trim(),
        message: message.trim() || undefined,
      });
      setDone(true);
      toast.success(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit claim");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)]">
      <h3 className="font-display text-lg font-bold">Claim this listing</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Are you from {listingName}? Request ownership so you can manage the profile.
      </p>
      <div className="mt-4 space-y-3">
        <label className="block space-y-1 text-sm font-medium">
          Your name
          <input
            className="w-full rounded-md border bg-background px-3 py-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
          />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Work email
          <input
            type="email"
            className="w-full rounded-md border bg-background px-3 py-2"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Message (optional)
          <textarea
            className="min-h-20 w-full rounded-md border bg-background px-3 py-2"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="I am the head / admin of this school…"
          />
        </label>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={busy}>
          <Send className="h-4 w-4" />
          {busy ? "Sending…" : "Submit claim"}
        </Button>
      </div>
    </form>
  );
}

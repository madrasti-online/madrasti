/** Brand logos for social login buttons (inline SVG — no external assets). */

export function GoogleLogo({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path fill="#EA4335" d="M12 10.2v3.6h5.1c-.2 1.2-1.5 3.6-5.1 3.6-3.1 0-5.6-2.5-5.6-5.6S8.9 6.2 12 6.2c1.8 0 3 .7 3.7 1.4l2.5-2.4C16.7 3.8 14.6 3 12 3 7 3 3 7 3 12s4 9 9 9c5.2 0 8.6-3.6 8.6-8.7 0-.6-.1-1-.2-1.5H12z" />
      <path fill="#34A853" d="M3.9 14.4 6.9 12c.7 2.1 2.7 3.6 5.1 3.6 1.4 0 2.6-.5 3.5-1.3l3.1 2.4C16.9 18.6 14.7 19.8 12 19.8c-3.8 0-7-2.5-8.1-5.4z" />
      <path fill="#4A90E2" d="M20.6 12.6c0-.5-.1-1-.2-1.5H12v3.6h5.1c-.3 1.2-1.1 2.2-2.2 2.9l3.1 2.4c1.8-1.7 2.6-4.1 2.6-7.4z" />
      <path fill="#FBBC05" d="M6.9 12c0-.7.1-1.3.3-1.9L3.9 7.6C3.3 8.9 3 10.4 3 12c0 1.6.3 3.1.9 4.4l3-2.4c-.2-.6-.3-1.2-.3-1.9z" />
    </svg>
  );
}

export function FacebookLogo({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path fill="#1877F2" d="M24 12.1C24 5.4 18.6 0 12 0S0 5.4 0 12.1C0 18.1 4.4 23.1 10.1 24v-8.4H7.1v-3.5h3V9.4c0-3 1.8-4.6 4.5-4.6 1.3 0 2.6.2 2.6.2v2.9h-1.5c-1.4 0-1.9.9-1.9 1.8v2.2h3.2l-.5 3.5h-2.7V24C19.6 23.1 24 18.1 24 12.1z" />
    </svg>
  );
}

export function AppleLogo({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path
        fill="currentColor"
        d="M16.4 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.1.8-.6 0-1.6-.7-2.7-.7-1.4 0-2.7.8-3.4 2.1-1.5 2.5-.4 6.3 1 8.3.7 1 1.5 2.1 2.6 2 1.1 0 1.5-.7 2.8-.7s1.6.7 2.8.7c1.1 0 1.9-1 2.6-2 .8-1.1 1.1-2.2 1.1-2.3-.1 0-2.1-.8-2.1-3.3zM14.5 5.6c.6-.7 1-1.7.9-2.6-.9 0-1.9.6-2.5 1.3-.6.6-1 1.6-.9 2.5 1 .1 1.9-.5 2.5-1.2z"
      />
    </svg>
  );
}

export function SocialLogo({ id, className }: { id: string; className?: string }) {
  if (id === "google") return <GoogleLogo className={className} />;
  if (id === "facebook") return <FacebookLogo className={className} />;
  if (id === "apple") return <AppleLogo className={className} />;
  return null;
}

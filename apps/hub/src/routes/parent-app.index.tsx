import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Mail, Lock, Eye, EyeOff, ArrowRight } from "lucide-react";
import logo from "@/assets/madrasti-logo.png.asset.json";
import { signIn } from "@/lib/parent-session";

export const Route = createFileRoute("/parent-app/")({ head: () => ({ meta: [
  { title: "Parent app sign in — Madrasti" }, { name: "description", content: "Sign in to your Madrasti parent app to follow your children's school life." },
  { property: "og:title", content: "Parent app sign in — Madrasti" }, { property: "og:description", content: "Your children's learning, attendance and school updates." },
  { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
] }), component: Login });

export function AuthField({ icon: Icon, ...p }: { icon: typeof Mail } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
      <Icon className="h-5 w-5 text-muted-foreground" />
      <input {...p} className="w-full bg-transparent text-[15px] outline-none placeholder:text-muted-foreground" />
    </label>
  );
}

function Login() {
  const nav = useNavigate();
  const [show, setShow] = useState(false);
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <div className="relative overflow-hidden rounded-b-[2.5rem] bg-gradient-to-br from-primary to-deep px-6 pb-10 pt-14 text-primary-foreground">
        <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-glow/40 blur-3xl animate-blob" />
        <div className="relative mx-auto w-fit rounded-3xl bg-card px-5 py-3 shadow-xl animate-float"><img src={logo.url} alt="Madrasti" className="h-16" /></div>
        <h1 className="relative mt-7 text-center text-3xl font-extrabold">Welcome back</h1>
        <p className="relative mt-1 text-center text-sm opacity-80">Sign in to follow your children's learning</p>
      </div>
      <form
        className="flex flex-1 flex-col gap-4 px-6 pt-8"
        onSubmit={(e) => {
          e.preventDefault();
          if (!email.includes("@") || pw.length < 4) return setErr("Enter your email and password.");
          signIn();
          nav({ to: "/parent-app/$screen", params: { screen: "home" } });
        }}
      >
        <AuthField icon={Mail} type="email" placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} />
        <div className="relative">
          <AuthField icon={Lock} type={show ? "text" : "password"} placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button type="button" aria-label="Show password" onClick={() => setShow(!show)} className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground">
            {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <Link to="/parent-app/forgot-password" className="self-end text-sm font-semibold text-primary">Forgot password?</Link>
        <button className="mt-2 flex items-center justify-center gap-2 rounded-2xl bg-primary py-4 font-bold text-primary-foreground shadow-[var(--shadow-soft)] active:scale-[0.98]">
          Sign in <ArrowRight className="h-5 w-5" />
        </button>
        <p className="mt-auto pb-8 text-center text-sm text-muted-foreground">
          New to Madrasti? Ask your school for an invite.<br />
          <Link to="/" className="font-semibold text-primary">Visit madrasti.online</Link>
        </p>
      </form>
    </div>
  );
}

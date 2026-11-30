import { useEffect } from "react";
import { Link } from "wouter";
import { HylsiaMark } from "@/components/brand/HylsiaLogo";

export default function NotFound() {
  useEffect(() => {
    document.title = "404 — Page not found | Hylsia";
  }, []);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-background px-6 py-16 text-center text-foreground">
      <Link href="/" aria-label="Hylsia home">
        <HylsiaMark size={48} />
      </Link>
      <p className="text-sm font-semibold tracking-widest text-primary">404</p>
      <h1 className="font-display text-3xl font-semibold sm:text-4xl">
        Page not found
      </h1>
      <p className="max-w-md text-base text-muted-foreground">
        This page does not exist. Check the address or return to Hylsia.
      </p>
      <div className="flex flex-wrap justify-center gap-4 text-base text-primary">
        <Link href="/">Go home</Link>
        <Link href="/docs">Read the docs</Link>
      </div>
    </main>
  );
}

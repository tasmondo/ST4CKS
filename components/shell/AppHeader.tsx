"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";

export const NAV = [
  { href: "/", label: "Discover", icon: "crate" },
  { href: "/archive", label: "Archive", icon: "archive" },
  { href: "/turntable", label: "Turntable", icon: "deck" },
  { href: "/collection", label: "Collection", icon: "heart" },
  { href: "/settings", label: "Settings", icon: "cog" },
] as const;

export function isActive(path: string, href: string) {
  return href === "/" ? path === "/" || path.startsWith("/crates") : path.startsWith(href);
}

export function AppHeader({ mode }: { mode: "demo" | "live" }) {
  const path = usePathname() ?? "/";
  return (
    <header className="sticky top-0 z-40 border-b border-[#2a2d30] bg-[#111213]/90 backdrop-blur supports-[backdrop-filter]:bg-[#111213]/75">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-4 px-4 md:px-6">
        <Link href="/" className="text-sleeve" aria-label="CR4TES home">
          <Logo />
        </Link>
        {mode === "demo" ? (
          <Link
            href="/demo"
            className="tag rounded border border-amber/60 px-1.5 py-0.5 text-amber hover:bg-amber/10"
            title="Demonstration mode: fictional shops, releases and original audio. Open the demo guide."
            data-testid="mode-badge"
          >
            Demo data
          </Link>
        ) : (
          <span className="tag rounded border border-status/60 px-1.5 py-0.5 text-status" title="Live discovery mode" data-testid="mode-badge">
            Live
          </span>
        )}
        <nav aria-label="Primary" className="ml-auto hidden md:block">
          <ul className="flex items-center gap-1">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={isActive(path, n.href) ? "page" : undefined}
                  className="rounded-md px-3 py-2 text-sm text-ink-muted transition-colors hover:text-sleeve aria-[current=page]:bg-graphite aria-[current=page]:text-sleeve"
                >
                  {n.label}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/admin" aria-current={path.startsWith("/admin") ? "page" : undefined} className="rounded-md px-3 py-2 text-sm text-alloy hover:text-sleeve aria-[current=page]:bg-graphite aria-[current=page]:text-sleeve">
                Admin
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}

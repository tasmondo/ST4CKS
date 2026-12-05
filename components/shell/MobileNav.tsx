"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV, isActive } from "./AppHeader";
import { Icon } from "./Icon";

export function MobileNav() {
  const path = usePathname() ?? "/";
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 border-t border-[#2a2d30] bg-[#141516]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <ul className="grid grid-cols-5">
        {NAV.map((n) => (
          <li key={n.href}>
            <Link href={n.href} aria-current={isActive(path, n.href) ? "page" : undefined} className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] text-alloy aria-[current=page]:text-amber">
              <Icon name={n.icon} className="h-5 w-5" />
              {n.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

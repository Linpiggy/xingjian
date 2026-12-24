"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/explore", label: "目的地" },
  { href: "/trips", label: "我的行程" },
];

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="no-print relative z-20 text-ink">
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link href="/" className="flex items-baseline gap-2.5" aria-label="行间首页">
          <span className="font-display text-2xl">行间</span>
          <span className="hidden text-xs text-ink-soft sm:inline">
            AI 旅行规划 Agent
          </span>
        </Link>
        <nav aria-label="全站" className="flex items-center text-sm sm:gap-1">
          {LINKS.map((link) => {
            const current = pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current ? "page" : undefined}
                className={`rounded-lg px-3 py-2 transition-colors ${
                  current ? "font-medium text-pine" : "text-ink-soft hover:text-ink"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
          {pathname === "/" || pathname === "/new" ? null : (
            <Link
              href="/new"
              className="ml-2 inline-flex h-10 items-center rounded-lg bg-pine px-4 font-medium text-on-pine transition-colors hover:bg-pine-deep"
            >
              规划行程
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

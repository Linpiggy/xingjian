"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ButtonLink } from "./ui";

const LINKS = [
  { href: "/explore", label: "目的地" },
  { href: "/demo", label: "演示" },
  { href: "/trips", label: "我的行程" },
];

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="no-print relative z-20 text-ink">
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link href="/" className="flex items-baseline gap-2.5" aria-label="行间首页">
          <span className="whitespace-nowrap font-display text-2xl">行间</span>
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
                className={`whitespace-nowrap rounded-md px-2 py-2 transition-colors sm:px-3 ${
                  current ? "font-medium text-pine" : "text-ink-soft hover:text-ink"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
          {pathname === "/" || pathname === "/new" ? null : (
            <ButtonLink href="/new" size="sm" className="ml-2">
              <span>
                规划<span className="max-sm:hidden">行程</span>
              </span>
            </ButtonLink>
          )}
        </nav>
      </div>
    </header>
  );
}

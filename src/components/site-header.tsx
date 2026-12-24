"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/#features", label: "功能", wide: true },
  { href: "/explore", label: "目的地", wide: false },
  { href: "/lab", label: "观测台", wide: true },
  { href: "/trips", label: "我的行程", wide: false },
];

/** 全站页头。overlay 用于首页，浮在全幅照片上并改用浅色文字 */
export function SiteHeader({ overlay = false }: { overlay?: boolean }) {
  const pathname = usePathname();
  return (
    <header
      className={`no-print z-20 ${overlay ? "absolute inset-x-0 top-0 text-white" : "relative text-ink"}`}
    >
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link href="/" className="flex items-baseline gap-2.5" aria-label="行间首页">
          <span className="font-display text-[26px]">行间</span>
          <span
            className={`hidden text-xs sm:inline ${overlay ? "text-white/80" : "text-ink-soft"}`}
          >
            AI 旅行规划 Agent
          </span>
        </Link>
        <nav aria-label="全站" className="flex items-center text-[15px] sm:gap-1">
          {LINKS.map((link) => {
            const current = pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current ? "page" : undefined}
                className={`rounded-md px-3 py-2 underline-offset-8 transition-colors ${link.wide ? "hidden sm:block" : ""} ${
                  current ? "underline decoration-2" : ""
                } ${
                  overlay
                    ? "text-white/90 hover:bg-white/15 hover:text-white"
                    : current
                      ? "text-ink"
                      : "text-ink-soft hover:bg-paper-deep hover:text-ink"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
          <Link
            href="/#planner"
            className={`ml-2 hidden h-10 items-center rounded-lg px-4 font-medium transition-colors sm:inline-flex ${
              overlay
                ? "bg-white text-ink hover:bg-paper"
                : "bg-ink text-paper hover:bg-pine-deep"
            }`}
          >
            开始规划
          </Link>
        </nav>
      </div>
    </header>
  );
}

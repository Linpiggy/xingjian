"use client";

import {
  Activity,
  BookOpen,
  Compass,
  Footprints,
  Images,
  WalletCards,
} from "lucide-react";
import Link from "next/link";

const ITEMS = [
  { key: "book", label: "手册", icon: BookOpen, href: (id: string) => `/plan/${id}` },
  {
    key: "preview",
    label: "预演",
    icon: Activity,
    href: (id: string) => `/plan/${id}/preview`,
  },
  {
    key: "live",
    label: "旅途",
    icon: Footprints,
    href: (id: string) => `/plan/${id}/live`,
  },
  {
    key: "ledger",
    label: "账本",
    icon: WalletCards,
    href: (id: string) => `/plan/${id}/ledger`,
  },
  {
    key: "memoir",
    label: "回忆",
    icon: Images,
    href: (id: string) => `/plan/${id}/memoir`,
  },
  {
    key: "lab",
    label: "观测台",
    icon: Compass,
    href: (id: string) => `/lab?trip=${id}`,
  },
] as const;

/** 同一份行程的各个视图：阅读、预演、上路、记账、回忆，以及看 Agent 怎么做的 */
export function TripNav({
  id,
  current,
}: {
  id: string;
  current: (typeof ITEMS)[number]["key"];
}) {
  return (
    <nav aria-label="行程视图" className="no-print mb-5 flex gap-1 overflow-x-auto">
      {ITEMS.map((item) => (
        <Link
          key={item.key}
          href={item.href(id)}
          aria-current={item.key === current ? "page" : undefined}
          className={`flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-sm transition-colors ${
            item.key === current
              ? "bg-pine-soft font-medium text-pine-deep"
              : "text-ink-soft hover:bg-paper-deep hover:text-ink"
          }`}
        >
          <item.icon size={16} aria-hidden />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

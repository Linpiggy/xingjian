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
import { usePathname } from "next/navigation";
import type { TripRecord } from "@/store/trips";

const yuan = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });

/** 副标题优先显示这份行程的实际进展，没有进展时说明这一页能做什么 */
const ITEMS = [
  { path: "", label: "手册", icon: BookOpen, note: () => "每天怎么走" },
  { path: "/preview", label: "预演", icon: Activity, note: () => "先走 1000 遍" },
  {
    path: "/live",
    label: "旅途",
    icon: Footprints,
    note: (record: TripRecord) =>
      record.journey?.doneCount
        ? `第 ${record.journey.day} 天，已走 ${record.journey.doneCount} 站`
        : "突发随时重排",
  },
  {
    path: "/ledger",
    label: "账本",
    icon: WalletCards,
    note: (record: TripRecord) =>
      record.expenses?.length
        ? `已记 ¥${yuan.format(record.expenses.reduce((sum, item) => sum + item.amount, 0))}`
        : "拍小票记账",
  },
  {
    path: "/memoir",
    label: "回忆",
    icon: Images,
    note: (record: TripRecord) =>
      record.memoir?.photos.length
        ? `${record.memoir.photos.length} 张照片`
        : "照片写成游记",
  },
  { path: "/lab", label: "观测台", icon: Compass, note: () => "看 Agent 怎么想" },
] as const;

/**
 * 行程各视图的切换栏。放在共用布局里，切换页面时不会重新挂载；
 * 六格等宽，选中底色只做平移，因此位置和长度始终不变。
 */
export function TripNav({ record }: { record: TripRecord }) {
  const pathname = usePathname();
  const base = `/plan/${record.id}`;
  const active = Math.max(
    0,
    ITEMS.findIndex((item) => pathname === `${base}${item.path}`),
  );

  return (
    <nav
      aria-label="行程视图"
      className="no-print mx-auto mb-6 max-w-7xl px-5 pt-1 sm:px-8"
    >
      <div className="rounded-xl border border-line bg-card">
        <div className="relative grid grid-cols-6 p-1">
          <span
            aria-hidden
            className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/6)] rounded-lg bg-ink transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(${active * 100}%)` }}
          />
          {ITEMS.map((item, index) => {
            const current = index === active;
            return (
              <Link
                key={item.path}
                href={`${base}${item.path}`}
                aria-current={current ? "page" : undefined}
                className={`group relative flex h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg transition-colors duration-300 md:flex-row md:justify-start md:gap-2.5 md:px-3 lg:px-4 ${
                  current ? "text-paper" : "text-ink"
                }`}
              >
                <item.icon
                  size={19}
                  aria-hidden
                  className={`shrink-0 ${current ? "" : "text-ink-soft group-hover:text-pine"}`}
                />
                <span className="min-w-0 leading-tight">
                  <span className="block text-xs font-medium md:text-[15px]">
                    {item.label}
                  </span>
                  <span
                    className={`hidden truncate text-xs md:block ${current ? "text-paper/75" : "text-ink-soft"}`}
                  >
                    {item.note(record)}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

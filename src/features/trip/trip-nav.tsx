"use client";

import { FolderOpen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TRIP_VIEWS, viewIndex } from "./trip-nav-items";

/** 窄屏的切换栏：六格等宽，选中底色只做平移 */
export function TripTabs({ id }: { id: string }) {
  const active = viewIndex(usePathname(), id);
  return (
    <nav aria-label="行程视图" className="no-print mb-5 px-5 lg:hidden">
      <div className="relative grid grid-cols-6 rounded-xl border border-line bg-card p-1">
        <span
          aria-hidden
          className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/6)] rounded-lg bg-pine-soft transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `translateX(${active * 100}%)` }}
        />
        {TRIP_VIEWS.map((view, index) => (
          <Link
            key={view.path}
            href={`/plan/${id}${view.path}`}
            aria-current={index === active ? "page" : undefined}
            className={`relative flex h-14 flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors duration-300 ${index === active ? "text-pine-deep" : "text-ink-soft"}`}
          >
            <view.icon size={19} aria-hidden />
            {view.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** 桌面端左侧固定导航；行程尚未生成时只保留品牌与行程列表入口 */
export function TripRail({ id, ready }: { id: string; ready: boolean }) {
  const active = viewIndex(usePathname(), id);
  return (
    <div className="no-print fixed inset-y-0 left-0 z-20 hidden w-[88px] flex-col items-center border-r border-line bg-card py-5 text-ink lg:flex">
      <Link href="/" aria-label="行间首页" className="font-display text-xl leading-tight">
        行间
      </Link>
      {ready ? (
        <nav aria-label="行程视图" className="relative mt-8 flex flex-col">
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-[68px] rounded-xl bg-pine-soft transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateY(${active * 100}%)` }}
          />
          {TRIP_VIEWS.map((view, index) => (
            <Link
              key={view.path}
              href={`/plan/${id}${view.path}`}
              aria-current={index === active ? "page" : undefined}
              className={`relative flex h-[68px] w-[68px] flex-col items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition-colors duration-300 ${
                index === active ? "text-pine-deep" : "text-ink-soft hover:text-ink"
              }`}
            >
              <view.icon size={21} aria-hidden />
              {view.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <Link
        href="/trips"
        className="mt-auto flex w-[68px] flex-col items-center gap-1.5 rounded-xl py-2.5 text-xs text-ink-soft transition-colors hover:text-ink"
      >
        <FolderOpen size={21} aria-hidden />
        我的行程
      </Link>
    </div>
  );
}

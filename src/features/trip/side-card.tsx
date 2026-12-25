/** 随读卡片：小地图加当天站点，跟着正文滚动。地图可以收起，也可以展开成全屏 */
"use client";

import { ChevronDown, Maximize2 } from "lucide-react";
import type { ReactNode } from "react";
import { MapSlot, type Inset } from "@/features/map/map-slot";
import { useHydrated } from "@/store/use-hydrated";
import { useLayout } from "@/store/layout";

/** 右上角有“展开地图”按钮，路线从它下方开始 */
const INSET: Inset = [66, 40, 44, 44];

export function SideCard({
  title,
  onExpand,
  className = "",
  children,
}: {
  title: ReactNode;
  onExpand: () => void;
  /** 吸顶位置 */
  className?: string;
  children: ReactNode;
}) {
  const hydrated = useHydrated();
  const hidden = useLayout((state) => state.mapHidden);
  const toggle = useLayout((state) => state.toggleMap);
  if (!hydrated) {
    return null;
  }
  return (
    <aside aria-label="地图与当天站点" className="no-print">
      <div
        className={`flex flex-col overflow-hidden rounded-lg border border-line bg-card lg:sticky lg:shadow-lift ${className}`}
      >
        {hidden ? null : (
          <div className="relative shrink-0 border-b border-line">
            <MapSlot
              inset={INSET}
              className="h-[240px] lg:h-[clamp(200px,34dvh,300px)]"
            />
            <button
              type="button"
              onClick={onExpand}
              className="absolute right-3 top-3 z-10 flex h-9 items-center gap-1.5 rounded-md bg-card/95 px-3 text-sm text-ink shadow-lift transition-colors hover:bg-card"
            >
              <Maximize2 size={14} aria-hidden />
              展开地图
            </button>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 px-4 pt-3">
          <h2 className="min-w-0 truncate font-display text-base text-ink">{title}</h2>
          <button
            type="button"
            aria-expanded={!hidden}
            onClick={toggle}
            className="-mr-2 flex h-9 shrink-0 items-center gap-1 rounded-sm px-2 text-xs text-ink-soft hover:bg-paper-deep hover:text-ink"
          >
            {hidden ? "显示地图" : "收起地图"}
            <ChevronDown
              size={14}
              className={`transition-transform ${hidden ? "" : "rotate-180"}`}
              aria-hidden
            />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-4 pb-4">{children}</div>
      </div>
    </aside>
  );
}

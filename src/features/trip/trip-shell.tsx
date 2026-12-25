/**
 * 行程各页面的共用外壳。桌面端为“导航 + 面板 + 常驻地图”，窄屏为页头与切换栏。
 * 各页面板宽度一致，切换时导航、面板与地图都不移动；只有观测台占满整屏。
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { useHydrated } from "@/store/use-hydrated";
import { useStage } from "@/store/stage";
import { useTrips } from "@/store/trips";
import { TripRail, TripTabs } from "./trip-nav";
import { TRIP_VIEWS, viewIndex } from "./trip-nav-items";
import { TripStage } from "./trip-stage";
import { Divider } from "@/components/split";
import { isDemo } from "@/lib/trip-path";
import { useLayout } from "@/store/layout";
import { StorageNotice } from "./storage-notice";

const RAIL = 88;
/** 面板默认占比，以及拖动分隔条时两侧各自的最小宽度 */
const PANEL = { share: 0.54, min: 540, comfortable: [600, 760], map: 340 };

function panelLimits(viewport: number) {
  const [low, high] = PANEL.comfortable;
  const usual = Math.round((viewport - RAIL) * PANEL.share);
  return {
    max: Math.max(PANEL.min, viewport - RAIL - PANEL.map),
    initial: Math.max(low, Math.min(high, usual)),
  };
}

/** 桌面端视口宽度；窄屏返回 null，此时不加载常驻地图 */
function useDesktopWidth(): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const measure = () => {
      const value = document.documentElement.clientWidth;
      setWidth(matchMedia("(min-width: 1024px)").matches ? value : null);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return width;
}

export function TripShell({ id, children }: { id: string; children: ReactNode }) {
  const hydrated = useHydrated();
  const record = useTrips((state) => state.records[id]);
  const view = TRIP_VIEWS[viewIndex(usePathname(), id)];
  const width = useDesktopWidth();
  const ready = Boolean(hydrated && record?.trip && record.run !== "planning");
  const exists = Boolean(hydrated && record);

  // 换行程，或进入不跟随某一天的页面时，地图回到全程
  const wholeTrip = ["", "/ledger", "/memoir"].includes(view.path);
  useEffect(() => {
    if (wholeTrip) {
      useStage.getState().show(0);
    }
  }, [id, view.path, wholeTrip]);

  const saved = useLayout((state) => state.widths.trip);
  const resize = useLayout((state) => state.resize);
  const limits = panelLimits(width ?? 1440);
  const chosen = (hydrated ? saved : undefined) ?? limits.initial;
  const size = Math.max(PANEL.min, Math.min(limits.max, chosen));
  const panel = view.map && exists ? size : null;
  const demo = ready && isDemo(id) ? record : null;

  return (
    <div
      className="lg:pl-[88px]"
      style={{ "--panel": panel === null ? "100%" : `${panel}px` } as CSSProperties}
    >
      <div className="lg:hidden">
        <SiteHeader />
      </div>
      <TripRail id={id} ready={ready} />
      {ready ? <TripTabs id={id} /> : null}
      {exists && record && width !== null ? (
        <div
          className="no-print fixed inset-y-0 right-0 z-0"
          style={{ left: RAIL + size }}
        >
          <TripStage record={record} />
        </div>
      ) : null}
      {panel !== null && width !== null ? (
        <Divider
          label="调整面板与地图的宽度"
          value={size}
          min={PANEL.min}
          max={limits.max}
          onResize={(value) => resize("trip", value)}
          onReset={() => resize("trip", null)}
          style={{ left: RAIL + size - 8 }}
          className="fixed inset-y-0 z-20 flex w-4"
        />
      ) : null}
      <div className="relative z-10 bg-paper lg:min-h-dvh lg:w-[var(--panel)] lg:pt-8">
        {demo ? (
          <p className="no-print mx-5 mb-4 flex flex-wrap items-center justify-between gap-x-6 rounded-md bg-amber-soft px-4 py-2 text-sm text-amber sm:mx-8 lg:mx-0 lg:-mt-8 lg:mb-8 lg:rounded-none lg:px-8">
            演示行程，可以随意操作，改动不会保存。
            <Link href="/new" className="font-medium underline underline-offset-4">
              规划我自己的
            </Link>
          </p>
        ) : null}
        <StorageNotice />
        {children}
      </div>
    </div>
  );
}

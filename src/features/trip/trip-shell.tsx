/**
 * 行程各页面的共用外壳。桌面端为“导航 + 面板 + 常驻地图”，窄屏为页头与切换栏。
 * 各页面板宽度一致，切换时导航、面板与地图都不移动；只有观测台占满整屏。
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { useHydrated } from "@/lib/use-hydrated";
import { useStage } from "@/store/stage";
import { useTrips } from "@/store/trips";
import { TripRail, TripTabs } from "./trip-nav";
import { TRIP_VIEWS, viewIndex } from "./trip-nav-items";
import { TripStage } from "./trip-stage";

const RAIL = 88;
const PANEL = { min: 600, max: 760, share: 0.54 };

function panelWidth(viewport: number): number {
  const width = Math.round((viewport - RAIL) * PANEL.share);
  return Math.max(PANEL.min, Math.min(PANEL.max, width));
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

  const panel = view.map && exists ? panelWidth(width ?? 1440) : null;
  const sample =
    ready && record?.sample && record.trip
      ? { request: record.request, trip: record.trip }
      : null;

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
          style={{ left: RAIL + panelWidth(width) }}
        >
          <TripStage record={record} />
        </div>
      ) : null}
      <div className="relative z-10 bg-paper lg:min-h-dvh lg:w-[var(--panel)] lg:border-r lg:border-line lg:pt-8">
        {sample ? (
          <p className="no-print mx-5 mb-4 flex flex-wrap items-center justify-between gap-x-6 rounded-lg bg-pine-soft px-4 py-2 text-sm text-pine-deep sm:mx-8 lg:mx-0 lg:-mt-8 lg:mb-8 lg:rounded-none lg:px-8">
            {sample.request.city}示例行程，
            {new Date(sample.trip.generatedAt).toLocaleDateString("zh-CN")}{" "}
            生成，可以随意改动。天气与营业信息可能已变化。
            <Link href="/new" className="font-medium underline underline-offset-4">
              规划我自己的
            </Link>
          </p>
        ) : null}
        {children}
      </div>
    </div>
  );
}

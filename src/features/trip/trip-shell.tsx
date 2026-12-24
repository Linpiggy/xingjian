/**
 * 行程各页面的共用外壳。桌面端为“导航 + 面板 + 常驻地图”，窄屏为页头与切换栏。
 * 地图容器大小固定，较宽的面板直接盖在上面，切换页面时地图不必重排。
 */
"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { useHydrated } from "@/lib/use-hydrated";
import { useStage } from "@/store/stage";
import { useTrips } from "@/store/trips";
import { TripRail, TripTabs } from "./trip-nav";
import { TRIP_VIEWS, viewIndex } from "./trip-nav-items";
import { TripStage } from "./trip-stage";

const BASE_PANEL = 600;
/** 面板再宽也给地图留出的宽度 */
const MIN_MAP = 340;
const RAIL = 88;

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

  useEffect(() => {
    useStage.getState().show(0);
  }, [id]);

  const panel =
    view.panel === null || !exists
      ? null
      : width === null
        ? BASE_PANEL
        : Math.max(BASE_PANEL, Math.min(parseInt(view.panel), width - RAIL - MIN_MAP));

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
          style={{ left: RAIL + BASE_PANEL }}
        >
          <TripStage record={record} inset={(panel ?? BASE_PANEL) - BASE_PANEL} />
        </div>
      ) : null}
      <div className="relative z-10 bg-paper lg:min-h-dvh lg:w-[var(--panel)] lg:pt-8 lg:shadow-float lg:transition-[width] lg:duration-500 lg:ease-[cubic-bezier(0.22,1,0.36,1)]">
        {children}
      </div>
    </div>
  );
}

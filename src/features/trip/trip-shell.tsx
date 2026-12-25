/**
 * 行程各页面的共用外壳：桌面端左侧是固定导航，窄屏为页头与切换栏。
 * 地图只加载一次，由各页面用 MapSlot 决定放在哪里、放多大。
 */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { MapHost } from "@/features/map/map-slot";
import { isDemo } from "@/lib/trip-path";
import { useHydrated } from "@/store/use-hydrated";
import { useStage } from "@/store/stage";
import { useTrips } from "@/store/trips";
import { TripRail, TripTabs } from "./trip-nav";
import { TRIP_VIEWS, viewIndex } from "./trip-nav-items";
import { TripStage } from "./trip-stage";
import { StorageNotice } from "./storage-notice";

export function TripShell({ id, children }: { id: string; children: ReactNode }) {
  const hydrated = useHydrated();
  const record = useTrips((state) => state.records[id]);
  const view = TRIP_VIEWS[viewIndex(usePathname(), id)].path;
  const ready = Boolean(hydrated && record?.trip && record.run !== "planning");

  // 换行程或回到手册时，地图回到全程；预演与旅途会各自指定当天
  useEffect(() => {
    if (view === "") {
      useStage.getState().show(0);
    }
  }, [id, view]);

  return (
    <div className="lg:pl-[88px]">
      <div className="lg:hidden">
        <SiteHeader />
      </div>
      <TripRail id={id} ready={ready} />
      {ready ? <TripTabs id={id} /> : null}
      {hydrated && record ? (
        <MapHost>
          <TripStage record={record} />
        </MapHost>
      ) : null}
      <div className="lg:pt-8">
        {ready && isDemo(id) ? (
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

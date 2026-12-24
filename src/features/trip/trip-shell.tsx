"use client";

import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { useHydrated } from "@/lib/use-hydrated";
import { useTrips } from "@/store/trips";
import { TripNav } from "./trip-nav";

/** 行程各页面共用的页头与切换栏；规划尚未完成时不显示切换栏 */
export function TripShell({ id, children }: { id: string; children: ReactNode }) {
  const hydrated = useHydrated();
  const record = useTrips((state) => state.records[id]);
  return (
    <>
      <SiteHeader />
      {hydrated && record?.trip && record.run !== "planning" ? (
        <TripNav record={record} />
      ) : null}
      {children}
    </>
  );
}

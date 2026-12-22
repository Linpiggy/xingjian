"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import type { Trip } from "@/lib/schema";
import { useHydrated } from "@/lib/use-hydrated";
import { useTrips, type TripRecord } from "@/store/trips";

/** 预演、旅途等子页面的共同入口：等待本地数据就绪，并处理行程不存在或尚未生成 */
export function TripGate({
  id,
  children,
}: {
  id: string;
  children: (record: TripRecord & { trip: Trip }) => ReactNode;
}) {
  const hydrated = useHydrated();
  const record = useTrips((state) => state.records[id]);
  if (!hydrated) {
    return <SiteHeader />;
  }
  if (!record?.trip) {
    return (
      <>
        <SiteHeader />
        <main id="main" className="mx-auto max-w-xl px-5 py-24 text-center">
          <h1 className="font-display text-3xl">
            {record ? "行程还没有生成" : "找不到这份行程"}
          </h1>
          <p className="mt-3 text-ink-soft">
            {record
              ? "手册生成完成后，才能预演或开始旅途。"
              : "行程保存在当前浏览器中，可能已被清除或来自其他设备。"}
          </p>
          <Link
            href={record ? `/plan/${id}` : "/"}
            className="mt-8 inline-flex h-11 items-center rounded-lg bg-pine px-5 text-white"
          >
            {record ? "查看规划进度" : "重新规划"}
          </Link>
        </main>
      </>
    );
  }
  return <>{children(record as TripRecord & { trip: Trip })}</>;
}

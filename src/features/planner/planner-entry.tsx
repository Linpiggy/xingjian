/** 规划表单的入口：从已有行程过来时，填好它的全部需求 */
"use client";

import { useState } from "react";
import type { TripRequest } from "@/lib/schema";
import { todayInShanghai } from "@/lib/time";
import { useTrips } from "@/store/trips";
import { useHydrated } from "@/store/use-hydrated";
import { defaultRequest } from "./default-request";
import { PlannerForm } from "./planner-form";

export function PlannerEntry({
  initial,
  from,
}: {
  initial: Partial<TripRequest>;
  from: string | null;
}) {
  const hydrated = useHydrated();
  if (!from) {
    return <PlannerForm initial={initial} />;
  }
  return hydrated ? <FromTrip id={from} fallback={initial} /> : null;
}

function FromTrip({ id, fallback }: { id: string; fallback: Partial<TripRequest> }) {
  // 只在进入时读取一次，之后表单由用户修改
  const [source] = useState(() => useTrips.getState().records[id]);
  if (!source) {
    return <PlannerForm initial={fallback} />;
  }
  const { request } = source;
  const expired = request.startDate < todayInShanghai();
  return (
    <PlannerForm
      initial={expired ? { ...request, startDate: defaultRequest().startDate } : request}
      replaces={source.trip ? undefined : id}
    />
  );
}

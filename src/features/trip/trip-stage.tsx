/**
 * 行程各页共用的那张地图：决定此刻显示什么，位置由各页面的 MapSlot 决定。
 * 规划中先飞到目的地，再依次显示候选地点、逐日路线与每次提交后的预演；生成后显示当前这一天。
 */
"use client";

import { useEffect, useMemo, useRef } from "react";
import { stationsForDay } from "@/features/map/map-data";
import { useMapPlace } from "@/features/map/map-slot";
import { TripMap } from "@/features/map/trip-map";
import { buildTrack } from "@/lib/crowd";
import { destinationFor } from "@/lib/destinations";
import { simulateDay } from "@/lib/simulate";
import { useRehearsal } from "@/store/rehearsal";
import { useStage } from "@/store/stage";
import { latestChecks, useTrips, type TripRecord } from "@/store/trips";

/** 规划中：每批验收结果到达后，在地图上重放这几天的预演 */
function useLiveRehearsal(id: string, planning: boolean, count: number) {
  const played = useRef(0);
  useEffect(() => {
    if (!planning) {
      return;
    }
    if (!count) {
      played.current = 0;
      useRehearsal.getState().clear();
      return;
    }
    // 同一轮会并行提交多天，稍等片刻一起播放
    const timer = setTimeout(() => {
      const {
        liveChecks = [],
        liveDays,
        liveFrame,
        request,
      } = useTrips.getState().records[id];
      const batch = new Set(liveChecks.slice(played.current).map((check) => check.day));
      played.current = liveChecks.length;
      const frame = {
        days: { length: request.days },
        intercity: liveFrame?.intercity ?? null,
        hotel: liveFrame?.hotel ?? null,
      };
      const tracks = liveDays
        .filter((day) => batch.has(day.day))
        .flatMap((day) => buildTrack(day, simulateDay(day, day, frame, request)) ?? []);
      useRehearsal.getState().load(tracks, 6);
    }, 700);
    return () => clearTimeout(timer);
  }, [id, planning, count]);

  // 规划结束或离开时收起
  useEffect(() => {
    if (planning) {
      return () => useRehearsal.getState().clear();
    }
  }, [planning]);
}

export function TripStage({ record }: { record: TripRecord }) {
  const { day, activeId, show, onSelect } = useStage();
  const inset = useMapPlace((state) => state.slots.at(-1)?.inset);
  const planning = !record.trip || record.run === "planning";
  const trip = planning ? null : record.trip;
  const current = trip?.days.find((item) => item.day === day) ?? null;
  const days = useMemo(
    () => (planning ? record.liveDays : current ? [current] : (trip?.days ?? [])),
    [planning, record.liveDays, current, trip],
  );
  const stations = useMemo(
    () =>
      trip && current
        ? stationsForDay(current.day, trip.days.length, trip.intercity)
        : [],
    [trip, current],
  );
  const checks = record.liveChecks;
  const risky = useMemo(
    () =>
      planning
        ? latestChecks(checks ?? [])
            .filter((check) => !check.passed)
            .map((check) => check.day)
        : [],
    [planning, checks],
  );
  const { city } = record.request;
  const target = useMemo(
    () => (planning ? { city, location: destinationFor(city)?.location ?? null } : null),
    [planning, city],
  );
  useLiveRehearsal(record.id, planning, checks?.length ?? 0);

  return (
    <TripMap
      days={days}
      candidates={planning ? record.livePlaces : undefined}
      hotel={trip?.hotel ?? record.liveFrame?.hotel ?? null}
      stations={stations}
      risky={risky}
      target={target}
      activeId={activeId}
      onSelect={(id) => {
        show(Number(id.split("-")[0]), id);
        onSelect?.(id);
      }}
      framed={false}
      cinematic
      inset={inset}
      className="h-full"
    />
  );
}

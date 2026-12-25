/**
 * 常驻地图：放在共用布局里，切换手册、预演、旅途等页面时不会重新加载。
 * 规划中先飞到目的地，再依次显示候选地点、逐日路线与每次提交后的预演；生成后显示当前这一天。
 */
"use client";

import { useEffect, useMemo, useRef } from "react";
import { stationsForDay } from "@/features/map/map-data";
import { TripMap } from "@/features/map/trip-map";
import { RehearsalBar } from "@/features/preview/rehearsal-bar";
import { buildTrack } from "@/lib/crowd";
import { destinationFor } from "@/lib/destinations";
import { simulateDay } from "@/lib/simulate";
import { useRehearsal } from "@/store/rehearsal";
import { useStage } from "@/store/stage";
import { latestChecks, useTrips, type TripRecord } from "@/store/trips";
import { tabClass } from "@/components/ui";

/** 显示播放条时，地图底部要多留出它和站点名称的高度 */
const REHEARSAL_INSET: [number, number, number, number] = [100, 215, 90, 110];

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
  const { day, activeId, show, onDay, onSelect } = useStage();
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
  const rehearsing = useRehearsal((state) => state.tracks.length > 0);

  const pickDay = (value: number) => {
    show(value);
    onDay?.(value);
  };
  const pickStop = (id: string) => {
    show(Number(id.split("-")[0]), id);
    onSelect?.(id);
  };

  return (
    <div className="absolute inset-0" data-testid="stage">
      <TripMap
        days={days}
        candidates={planning ? record.livePlaces : undefined}
        hotel={trip?.hotel ?? record.liveFrame?.hotel ?? null}
        stations={stations}
        risky={risky}
        target={target}
        activeId={activeId}
        onSelect={pickStop}
        framed={false}
        cinematic
        inset={trip && rehearsing ? REHEARSAL_INSET : undefined}
        className="h-full"
      />
      <div className="pointer-events-none absolute inset-x-4 top-4">
        {trip ? (
          <div className="pointer-events-auto w-fit max-w-full rounded-lg bg-card/95 p-1.5 shadow-lift backdrop-blur">
            <div className="flex gap-1" role="group" aria-label="切换地图日程">
              {[0, ...trip.days.map((item) => item.day)].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === (current?.day ?? 0)}
                  onClick={() => pickDay(value)}
                  className={tabClass(value === (current?.day ?? 0))}
                >
                  {value ? `第 ${value} 天` : "全程"}
                </button>
              ))}
            </div>
          </div>
        ) : record.run === "planning" && record.livePlaces.length ? (
          <p
            aria-live="polite"
            className="w-fit rounded-lg bg-card/95 px-4 py-2.5 text-sm text-ink shadow-lift backdrop-blur"
          >
            已找到 <b className="tabular text-pine">{record.livePlaces.length}</b>{" "}
            个真实地点，排好 <b className="tabular text-pine">{record.liveDays.length}</b>{" "}
            天
          </p>
        ) : null}
      </div>
      {trip && rehearsing ? (
        <RehearsalBar className="absolute bottom-10 left-1/2 w-[min(460px,calc(100%-32px))] -translate-x-1/2" />
      ) : null}
    </div>
  );
}

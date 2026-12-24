/**
 * 常驻地图：放在共用布局里，切换手册、预演、旅途等页面时不会重新加载。
 * 规划进行中显示 Agent 找到的候选地点，生成后显示当前这一天的真实路线。
 */
"use client";

import { useMemo } from "react";
import { stationsForDay, TripMap } from "@/features/map/trip-map";
import { useStage } from "@/store/stage";
import type { TripRecord } from "@/store/trips";

export function TripStage({ record, inset }: { record: TripRecord; inset: number }) {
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
        hotel={trip?.hotel ?? null}
        stations={stations}
        activeId={activeId}
        onSelect={pickStop}
        framed={false}
        cinematic
        inset={inset}
        className="h-full"
      />
      <div
        className="pointer-events-none absolute right-4 top-4 transition-[left] duration-500"
        style={{ left: inset + 16 }}
      >
        {trip ? (
          <div className="pointer-events-auto max-w-full rounded-2xl bg-card/95 p-1.5 shadow-lift backdrop-blur">
            <div className="flex gap-1" role="group" aria-label="切换地图日程">
              {[0, ...trip.days.map((item) => item.day)].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === (current?.day ?? 0)}
                  onClick={() => pickDay(value)}
                  className={`h-9 shrink-0 rounded-lg px-3 text-sm transition-colors ${
                    value === (current?.day ?? 0)
                      ? "bg-ink font-medium text-paper"
                      : "text-ink-soft hover:bg-paper-deep hover:text-ink"
                  }`}
                >
                  {value ? `第 ${value} 天` : "全程"}
                </button>
              ))}
            </div>
            {current ? (
              <ol className="mt-1.5 flex gap-1 overflow-x-auto [scrollbar-width:none]">
                {current.stops.map((stop, index) => {
                  const id = `${current.day}-${index}`;
                  const active = id === activeId;
                  return (
                    <li key={id} className="min-w-[92px] flex-1">
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => pickStop(id)}
                        className={`w-full rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                          active ? "bg-pine text-on-pine" : "bg-paper hover:bg-paper-deep"
                        }`}
                      >
                        <span className="tabular block text-xs">{stop.start}</span>
                        <span className="block truncate text-[13px] font-medium">
                          {stop.place.name}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            ) : null}
          </div>
        ) : record.run === "planning" && record.livePlaces.length ? (
          <p
            aria-live="polite"
            className="w-fit rounded-xl bg-card/95 px-4 py-2.5 text-[15px] text-ink shadow-lift backdrop-blur"
          >
            已找到 <b className="tabular text-pine">{record.livePlaces.length}</b>{" "}
            个候选地点，排好 <b className="tabular text-pine">{record.liveDays.length}</b>{" "}
            天
          </p>
        ) : null}
      </div>
    </div>
  );
}

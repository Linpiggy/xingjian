/**
 * 手动编辑：锁定 / 上下移动 / 删除 / 调整时长 / 替换。
 * 除锁定外，每次编辑都调用 /api/reschedule 用真实路线重排当天时刻，结果作为新版本保存，可撤销。
 */
"use client";

import { useCallback, useState } from "react";
import { replacementStop } from "@/lib/replacement";
import type { Place, Stop, Trip } from "@/lib/schema";
import { stayMinutes } from "@/lib/time";
import { useTrips, type TripRecord } from "@/store/trips";
import { requestReschedule } from "./reschedule-client";

export interface DayEditor {
  busyDay: number | null;
  error: string | null;
  lock: (day: number, index: number) => void;
  move: (day: number, index: number, delta: -1 | 1) => void;
  remove: (day: number, index: number) => void;
  resize: (day: number, index: number, delta: number) => void;
  replace: (day: number, index: number, place: Place) => void;
}

export function useTripEditor(record: TripRecord): DayEditor {
  const commitEdit = useTrips((state) => state.commitEdit);
  const toggleLock = useTrips((state) => state.toggleLock);
  const [busyDay, setBusyDay] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reschedule = useCallback(
    async (trip: Trip, day: number, stops: Stop[], label: string) => {
      setBusyDay(day);
      setError(null);
      try {
        const next = await requestReschedule({
          request: record.request,
          trip,
          day,
          stops,
          label,
        });
        commitEdit(record.id, next);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "重新排程失败");
      } finally {
        setBusyDay(null);
      }
    },
    [commitEdit, record.id, record.request],
  );

  const withDay = useCallback(
    (day: number, change: (stops: Stop[]) => { stops: Stop[]; label: string } | null) => {
      const trip = record.trip;
      const target = trip?.days.find((item) => item.day === day);
      if (!trip || !target || busyDay !== null) {
        return;
      }
      const result = change([...target.stops]);
      if (result) {
        void reschedule(trip, day, result.stops, result.label);
      }
    },
    [record.trip, busyDay, reschedule],
  );

  return {
    busyDay,
    error,
    lock: (day, index) => toggleLock(record.id, day, index),
    move: (day, index, delta) =>
      withDay(day, (stops) => {
        const target = index + delta;
        if (target < 0 || target >= stops.length) {
          return null;
        }
        [stops[index], stops[target]] = [stops[target], stops[index]];
        return {
          stops,
          label: `第 ${day} 天：调整了「${stops[target].place.name}」的顺序`,
        };
      }),
    remove: (day, index) =>
      withDay(day, (stops) => {
        if (stops.length <= 1) {
          return null;
        }
        const [removed] = stops.splice(index, 1);
        return { stops, label: `第 ${day} 天：删除了「${removed.place.name}」` };
      }),
    resize: (day, index, delta) =>
      withDay(day, (stops) => {
        // 以页面显示的停留为准：因为关门而缩短的站点，按实际能停留的时间增减
        const next = Math.min(480, Math.max(15, stayMinutes(stops[index]) + delta));
        if (next === stops[index].durationMin) {
          return null;
        }
        stops[index] = { ...stops[index], durationMin: next, userEdited: true };
        return {
          stops,
          label: `第 ${day} 天：「${stops[index].place.name}」停留改为 ${next} 分钟`,
        };
      }),
    replace: (day, index, place) =>
      withDay(day, (stops) => {
        const previous = stops[index].place.name;
        stops[index] = replacementStop(stops[index], place);
        return { stops, label: `第 ${day} 天：「${previous}」换成了「${place.name}」` };
      }),
  };
}

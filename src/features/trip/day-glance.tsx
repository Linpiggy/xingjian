/** 随读卡片里的站点表：看全程时列出每天的主题，看某一天时列出当天各站 */
"use client";

import { dayColor } from "@/features/map/map-data";
import { shortPlace } from "@/lib/format";
import type { Trip } from "@/lib/schema";

const ROW =
  "grid w-full items-center gap-x-3 rounded-sm px-2 py-1.5 text-left text-sm transition-colors";

export function DayGlance({
  trip,
  day,
  activeId,
  onDay,
  onStop,
}: {
  trip: Trip;
  /** 0 表示全程 */
  day: number;
  activeId: string | null;
  onDay: (day: number) => void;
  onStop: (id: string) => void;
}) {
  const current = trip.days.find((item) => item.day === day);
  if (!current) {
    return (
      <ol className="-mx-2 mt-1">
        {trip.days.map((item) => (
          <li key={item.day}>
            <button
              type="button"
              onClick={() => onDay(item.day)}
              className={`${ROW} grid-cols-[72px_minmax(0,1fr)_auto] hover:bg-paper-deep`}
            >
              <span className="flex items-center gap-2 text-ink-soft">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: dayColor(item.day) }}
                  aria-hidden
                />
                第 {item.day} 天
              </span>
              <span className="truncate text-ink">{item.theme}</span>
              <span className="tabular text-xs text-ink-soft">
                {item.stops.length} 站
              </span>
            </button>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ol className="-mx-2 mt-1">
      {current.stops.map((stop, index) => {
        const id = `${current.day}-${index}`;
        const active = id === activeId;
        return (
          <li key={id}>
            <button
              type="button"
              aria-current={active ? "location" : undefined}
              onClick={() => onStop(id)}
              className={`${ROW} grid-cols-[44px_22px_minmax(0,1fr)] ${
                active ? "bg-pine-soft" : "hover:bg-paper-deep"
              }`}
            >
              <span className="tabular text-ink-soft">{stop.start}</span>
              <span className="grid size-[22px] place-items-center rounded-full bg-pine text-xs font-medium text-on-pine">
                {index + 1}
              </span>
              <span
                className={`truncate ${active ? "font-medium text-pine-deep" : "text-ink"}`}
              >
                {shortPlace(stop.place.name)}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

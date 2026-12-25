/** Agent 的工作过程：思考文字与工具调用按时间排列 */
"use client";

import {
  BedDouble,
  BookCheck,
  BookOpenText,
  CalendarCheck,
  Check,
  CloudSun,
  Loader2,
  MapPin,
  Shuffle,
  Ticket,
  TrainFront,
  Utensils,
  Waypoints,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { TraceItem } from "@/store/trips";

const ICONS: Record<string, LucideIcon> = {
  search_knowledge: BookOpenText,
  search_places: MapPin,
  search_nearby: Utensils,
  get_weather: CloudSun,
  verify_ticket: Ticket,
  search_trains: TrainFront,
  set_trains: TrainFront,
  set_hotel: BedDouble,
  arrange_places: Waypoints,
  save_day_plan: CalendarCheck,
  adjust_day: Shuffle,
  finalize_trip: BookCheck,
};

export function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <span className="tabular">
      {String(Math.floor(seconds / 60)).padStart(2, "0")}:
      {String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

export function AgentTrace({
  trace,
  live,
  compact = false,
}: {
  trace: TraceItem[];
  live: boolean;
  compact?: boolean;
}) {
  const list = useRef<HTMLOListElement>(null);
  const last = trace[trace.length - 1];
  const size = last?.kind === "thought" ? last.text.length : 0;
  // 只滚动列表自身，不带动整页
  useEffect(() => {
    if (live) {
      list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
    }
  }, [trace.length, size, live]);

  const done = trace.filter(
    (item) => item.kind === "tool" && item.state !== "running",
  ).length;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-line-soft pb-3">
        <p className="flex items-center gap-2 text-sm font-medium text-ink">
          {live ? (
            <span className="relative flex size-2.5" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-pine/50" />
              <span className="relative inline-flex size-2.5 rounded-full bg-pine" />
            </span>
          ) : null}
          {live ? "Agent 正在工作" : "AI 规划过程"}
        </p>
        <span className="tabular text-xs text-ink-soft">{done} 次工具调用</span>
      </div>
      <ol
        ref={list}
        className={`mt-1 ${compact ? "" : "min-h-0 flex-1 overflow-y-auto pr-1"}`}
        aria-live="polite"
      >
        {trace.map((item, index) => {
          if (item.kind === "status") {
            return (
              <li key={index} className="py-1.5 text-xs text-ink-soft">
                {item.text}
              </li>
            );
          }
          if (item.kind === "thought") {
            return (
              <li
                key={index}
                className="my-1.5 animate-rise rounded-md bg-paper-deep px-3 py-2 text-sm leading-relaxed text-ink"
              >
                {item.text.trim()}
                {index === trace.length - 1 && live ? (
                  <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse-dot bg-pine align-middle" />
                ) : null}
              </li>
            );
          }
          const Icon = ICONS[item.name] ?? Waypoints;
          return (
            <li
              key={item.id}
              className="grid animate-rise grid-cols-[18px_minmax(0,1fr)_16px] items-start gap-x-2.5 py-1.5 text-sm"
            >
              <Icon
                size={16}
                className={`mt-1 ${item.state === "fail" ? "text-clay" : "text-pine"}`}
                aria-hidden
              />
              <span className="min-w-0">
                <span className="text-ink">{item.label}</span>
                {item.summary ? (
                  <span
                    className={`ml-2 ${item.state === "fail" ? "text-clay" : "text-ink-soft"}`}
                  >
                    {item.summary}
                  </span>
                ) : null}
              </span>
              <span
                className="mt-1"
                role="img"
                aria-label={
                  item.state === "running"
                    ? "进行中"
                    : item.state === "ok"
                      ? "成功"
                      : "需修正"
                }
              >
                {item.state === "running" ? (
                  <Loader2 size={15} className="animate-spin text-ink-faint" />
                ) : item.state === "ok" ? (
                  <Check size={15} className="text-pine" />
                ) : (
                  <X size={15} className="text-clay" />
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

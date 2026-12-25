/** 规划进行中：各环节的实时进展、逐日验收结果与 Agent 的思考过程 */
"use client";

import { Loader2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PlacePhoto } from "@/components/place-photo";
import { Button } from "@/components/ui";
import { cancelAgent } from "@/features/agent/agent-client";
import { AgentTrace, Elapsed } from "@/features/agent/agent-trace";
import { CheckBadge } from "@/features/agent/check-badge";
import { MapSlot, type Inset } from "@/features/map/map-slot";
import { shortPlace } from "@/lib/format";
import type { Day, DayCheck } from "@/lib/schema";
import { addDays, formatDateLabel } from "@/lib/time";
import type { TraceItem, TripRecord } from "@/store/trips";

const RUNS_PER_CHECK = 1000;
const INSET: Inset = [60, 60, 80, 80];

/** 四个环节各自对应的工具 */
const PHASES = [
  { label: "查资料", tools: ["search_knowledge", "get_weather", "verify_ticket"] },
  {
    label: "找真实地点",
    tools: ["search_places", "search_nearby", "set_hotel", "search_trains", "set_trains"],
  },
  { label: "排路线与时间", tools: ["arrange_places", "save_day_plan", "adjust_day"] },
  { label: "预演验收", tools: ["save_day_plan", "adjust_day", "finalize_trip"] },
];

type ToolItem = Extract<TraceItem, { kind: "tool" }>;

export function PlanningView({
  record,
  recovery,
}: {
  record: TripRecord;
  /** 失败后的操作 */
  recovery: ReactNode;
}) {
  const [startedAt] = useState(() => Date.now());
  const { request, liveDays, livePlaces } = record;
  const checks = record.liveChecks ?? [];
  const failed = record.run === "error";
  const tools = record.trace.filter((item): item is ToolItem => item.kind === "tool");

  const done = (names: string[]) =>
    tools.filter((item) => names.includes(item.name) && item.state === "ok").length;
  const legs = checks.reduce(
    (sum, check) => sum + Math.max(0, check.stops.length - 1),
    0,
  );
  const counts = [
    { value: done(PHASES[0].tools), unit: "次" },
    { value: livePlaces.length, unit: "个" },
    { value: legs, unit: "段" },
    { value: checks.length * RUNS_PER_CHECK, unit: "遍" },
  ];

  return (
    <main id="main" className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
      <div className="flex flex-wrap items-center gap-x-9 gap-y-4">
        <div className="mr-auto">
          <h1 className="font-display text-2xl text-ink sm:text-3xl">
            {failed ? "规划没有完成" : `正在为你规划${request.city}`}
          </h1>
          <p className="mt-1 text-sm text-ink-soft">
            {formatDateLabel(request.startDate)} 出发 · {request.days} 天 ·{" "}
            {request.travelers} 人
          </p>
        </div>
        {failed ? null : (
          <>
            <ol className="order-last grid w-full grid-cols-4 gap-x-4 lg:order-none lg:flex lg:w-auto lg:gap-x-8">
              {PHASES.map((phase, index) => {
                const running = tools.some(
                  (item) => phase.tools.includes(item.name) && item.state === "running",
                );
                const { value, unit } = counts[index];
                return (
                  <li key={phase.label}>
                    <span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-ink-soft">
                      <span
                        aria-hidden
                        className={`size-1.5 rounded-full max-sm:hidden ${
                          running
                            ? "animate-pulse-dot bg-pine"
                            : value
                              ? "bg-pine"
                              : "bg-line"
                        }`}
                      />
                      {phase.label}
                    </span>
                    <span
                      className={`tabular block whitespace-nowrap font-display text-2xl leading-tight ${value ? "text-ink" : "text-ink-faint/50"}`}
                    >
                      {value.toLocaleString("en-US")}
                      <span className="ml-1 text-xs font-normal text-ink-soft">
                        {unit}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
            <div className="flex items-center gap-4">
              <span className="font-display text-xl text-ink">
                <Elapsed since={startedAt} />
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => cancelAgent(record.id)}
              >
                <X size={15} aria-hidden />
                取消
              </Button>
            </div>
          </>
        )}
      </div>

      {failed ? (
        <div role="alert" className="mt-6 rounded-lg border border-danger/30 bg-card p-5">
          <p className="text-ink">{record.error}</p>
          <div className="mt-4 flex gap-2">{recovery}</div>
        </div>
      ) : null}

      <div className="mt-5 grid gap-4 lg:h-[clamp(320px,calc(100dvh-380px),600px)] lg:grid-cols-[minmax(0,1fr)_380px]">
        <MapSlot
          inset={INSET}
          className="h-[280px] rounded-lg border border-line lg:h-full"
        />
        <div className="h-[300px] min-h-0 rounded-lg border border-line bg-card p-4 lg:h-full">
          <AgentTrace trace={record.trace} live={!failed} />
        </div>
      </div>

      {failed ? null : (
        <ol
          className={`mt-4 grid gap-4 sm:grid-cols-2 ${request.days > 2 && request.days !== 4 ? "xl:grid-cols-3" : ""}`}
        >
          {Array.from({ length: request.days }, (_, i) => i + 1).map((number) => (
            <DayCard
              key={number}
              number={number}
              date={addDays(request.startDate, number - 1)}
              day={liveDays.find((item) => item.day === number) ?? null}
              checks={checks.filter((check) => check.day === number)}
              busy={tools.some(
                (item) =>
                  item.state === "running" &&
                  (item.name === "save_day_plan" || item.name === "adjust_day") &&
                  item.label.includes(`第 ${number} 天`),
              )}
            />
          ))}
        </ol>
      )}
    </main>
  );
}

/** 某一天的验收过程：每次提交一个成功率，直到通过 */
function DayCard({
  number,
  date,
  day,
  checks,
  busy,
}: {
  number: number;
  date: string;
  day: Day | null;
  checks: DayCheck[];
  busy: boolean;
}) {
  const last = checks.at(-1);
  if (!day) {
    return (
      <li className="rounded-lg border border-dashed border-line p-4">
        <p className="font-display text-lg text-ink-soft">第 {number} 天</p>
        <p className="mt-0.5 flex items-center gap-2 text-sm text-ink-soft">
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
          {busy ? "正在查路线、排时间" : `${formatDateLabel(date)}，等待编排`}
        </p>
        <div className="mt-4 flex gap-2" aria-hidden>
          {[0, 1, 2, 3].map((item) => (
            <span
              key={item}
              className="size-12 animate-pulse rounded-md bg-paper-deep"
              style={{ animationDelay: `${item * 160}ms` }}
            />
          ))}
        </div>
      </li>
    );
  }
  return (
    <li
      className={`animate-rise rounded-lg border bg-card p-4 transition-colors duration-500 ${
        last && !last.passed ? "border-clay/45" : "border-line"
      }`}
    >
      <div className="flex min-h-7 items-center justify-between gap-3">
        <p className="shrink-0 text-sm text-ink-soft">第 {number} 天</p>
        <ol className="flex items-center gap-1.5" aria-label="每次预演的结果">
          {checks.map((check, index) => (
            <li key={check.attempt} className="animate-rise">
              <CheckBadge check={check} muted={index < checks.length - 1} />
            </li>
          ))}
          {busy ? (
            <li aria-label="正在重排">
              <Loader2 size={16} className="animate-spin text-ink-soft" aria-hidden />
            </li>
          ) : null}
        </ol>
      </div>
      <p className="mt-0.5 truncate font-display text-lg text-ink">{day.theme}</p>
      <ol className="mt-3 flex gap-2 overflow-x-auto [scrollbar-width:none]">
        {day.stops.map((stop, index) => {
          const blocked = last?.stops[index]?.ok === false;
          return (
            <li key={stop.place.id} className="w-13 shrink-0 text-center">
              <span
                className={`relative block size-13 overflow-hidden rounded-md bg-paper-deep ${
                  blocked ? "outline-2 outline-offset-1 outline-clay" : ""
                }`}
              >
                {stop.place.photos[0] ? (
                  <PlacePhoto
                    src={stop.place.photos[0]}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : null}
              </span>
              <span
                className={`tabular mt-1 block text-xs ${blocked ? "font-medium text-clay" : "text-ink"}`}
              >
                {stop.start}
              </span>
              <span className="block truncate text-xs text-ink-soft">
                {shortPlace(stop.place.name)}
              </span>
            </li>
          );
        })}
      </ol>
      {last ? (
        <p
          className={`mt-3 line-clamp-2 border-t border-line-soft pt-3 text-sm ${last.passed ? "text-pine-deep" : "text-clay"}`}
        >
          {last.passed
            ? checks.length > 1
              ? `改了 ${checks.length - 1} 次，走通了`
              : "一次通过"
            : last.issues[0]?.split("，请")[0]}
        </p>
      ) : null}
    </li>
  );
}

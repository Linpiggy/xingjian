"use client";

import { Loader2, ShieldCheck, Sparkles, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button, Segmented } from "@/components/ui";
import { startAgent } from "@/features/agent/agent-client";
import { MapSlot, type Inset } from "@/features/map/map-slot";
import { requestReschedule } from "@/features/trip/reschedule-client";
import { TripGate } from "@/features/trip/trip-gate";
import { buildTrack } from "@/lib/crowd";
import { fortifyDay } from "@/lib/fortify";
import { percent } from "@/lib/format";
import type { Trip } from "@/lib/schema";
import {
  ASSUMPTIONS,
  RUNS,
  simulateTrip,
  isSteady,
  describeWeakest,
  type Condition,
  type DayForecast,
} from "@/lib/simulate";
import { useRehearsal } from "@/store/rehearsal";
import { useStage } from "@/store/stage";
import { useTrips, type TripRecord } from "@/store/trips";
import { LiveRate } from "./live-rate";
import { RehearsalBar } from "./rehearsal-bar";
import { TrajectoryChart } from "./trajectory-chart";
import { tripPath } from "@/lib/trip-path";

const CONDITIONS: { value: Condition; label: string }[] = [
  { value: "auto", label: "当天天气" },
  { value: "parents", label: "带上爸妈" },
  { value: "holiday", label: "节假日" },
  { value: "storm", label: "暴雨天" },
];

/** 大屏时左侧是结论、底部是播放条，路线显示在它们之间 */
const INSET: Inset = [80, 140, 420, 90];

export function PreviewPage({ id }: { id: string }) {
  return <TripGate id={id}>{(record) => <Preview record={record} />}</TripGate>;
}

function Preview({ record }: { record: TripRecord & { trip: Trip } }) {
  const { trip, request, id } = record;
  const router = useRouter();
  const commitEdit = useTrips((state) => state.commitEdit);
  const undo = useTrips((state) => state.undo);
  const [condition, setCondition] = useState<Condition>("auto");
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState<{ before: number; actions: string[] } | null>(
    null,
  );

  const forecast = useMemo(
    () => simulateTrip(trip, request, condition),
    [trip, request, condition],
  );
  const plans = useMemo(
    () => trip.days.map((day) => fortifyDay(day, trip, request, condition)),
    [trip, request, condition],
  );
  // 默认展示风险最大的一天
  const riskiest = [...forecast.days].sort((a, b) => a.success - b.success)[0];
  const active = forecast.days.find((day) => day.day === selected) ?? riskiest;
  const activeDay = active.day;
  const plan = plans[activeDay - 1];
  const risky = forecast.days.filter((day) => !isSteady(day.success));

  // 地图切到这一天，并从头播放
  const stops = trip.days[activeDay - 1];
  useEffect(() => {
    useStage.getState().show(activeDay);
    const track = buildTrack(stops, active);
    useRehearsal.getState().load(track ? [track] : []);
  }, [activeDay, stops, active]);
  useEffect(() => () => useRehearsal.getState().clear(), []);

  const fortify = async () => {
    if (!plan) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await requestReschedule({
        request,
        trip,
        day: plan.day,
        stops: plan.stops,
        label: "行程预演：自动加固",
      });
      setSelected(plan.day);
      setApplied({ before: active.success, actions: plan.actions });
      commitEdit(id, next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "加固失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  };

  const delegate = () => {
    const issues = risky.map((day) => `第${day.day}天${describeWeakest(day)}`).join("；");
    const instruction =
      `行程预演发现风险：${issues}。请调整这几天的站点取舍与顺序，留出缓冲。`.slice(
        0,
        300,
      );
    void startAgent(id, { mode: "revise", request, trip, instruction });
    router.push(tripPath(id));
  };

  return (
    <main id="main" className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="font-display text-2xl text-ink sm:text-3xl">
            <span className="inline-block">出发前，</span>
            <span className="inline-block">
              先把{request.city}走上 {RUNS} 遍
            </span>
          </h1>
          <p className="mt-1 max-w-2xl text-ink-soft">
            每一遍都随机遇到堵车、排队和晚出门，看看计划在哪里最容易断。
          </p>
        </div>
        <div className="w-full sm:w-auto">
          <Segmented
            label="出行条件"
            value={condition}
            options={CONDITIONS}
            onChange={(value) => {
              setCondition(value);
              setApplied(null);
            }}
          />
        </div>
      </div>

      <div
        className="mt-4 flex gap-1.5 overflow-x-auto"
        role="tablist"
        aria-label="选择天"
      >
        {forecast.days.map((day) => (
          <button
            key={day.day}
            type="button"
            role="tab"
            aria-selected={day.day === activeDay}
            onClick={() => {
              setSelected(day.day);
              setApplied(null);
            }}
            className={`flex h-11 shrink-0 items-center gap-2.5 rounded-md px-3.5 transition-colors ${
              day.day === activeDay ? "bg-pine-soft" : "hover:bg-paper-deep"
            }`}
          >
            <span className="text-sm text-ink-soft">第 {day.day} 天</span>
            <span
              className={`tabular font-display text-lg ${!isSteady(day.success) ? "text-clay" : "text-pine"}`}
            >
              {percent(day.success)}
            </span>
          </button>
        ))}
      </div>

      <section
        aria-label="预演结论"
        className="relative mt-4 overflow-hidden rounded-lg border border-line bg-card"
      >
        <MapSlot
          inset={INSET}
          className="h-[320px] lg:h-[clamp(420px,calc(100dvh-280px),660px)]"
        />
        <div className="p-5 lg:absolute lg:left-5 lg:top-5 lg:z-10 lg:max-h-[calc(100%-40px)] lg:w-[340px] lg:overflow-y-auto lg:rounded-lg lg:bg-card/95 lg:p-6 lg:shadow-float lg:backdrop-blur">
          <LiveRate key={activeDay} success={active.success} />
          <div className="mt-5 border-t border-line-soft pt-4">
            {applied ? (
              <div aria-label="加固结果" role="status">
                <p className="font-display text-lg text-pine-deep">
                  已按真实路线重排，{percent(applied.before)} 提高到{" "}
                  {percent(active.success)}
                </p>
                <Actions items={applied.actions} />
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => {
                    undo(id);
                    setApplied(null);
                  }}
                >
                  <Undo2 size={15} aria-hidden />
                  撤销加固
                </Button>
              </div>
            ) : (
              <>
                <p className="font-display text-lg text-ink">
                  {isSteady(active.success)
                    ? "这一天经得起波动"
                    : describeWeakest(active)}
                </p>
                {plan ? (
                  <>
                    <Actions items={plan.actions} />
                    <Button className="mt-4" onClick={fortify} disabled={busy}>
                      {busy ? (
                        <Loader2 size={16} className="animate-spin" aria-hidden />
                      ) : (
                        <ShieldCheck size={16} aria-hidden />
                      )}
                      {busy
                        ? "正在用真实路线重排"
                        : `一键加固，预计 ${percent(plan.after)}`}
                    </Button>
                  </>
                ) : !isSteady(active.success) ? (
                  <>
                    <p className="mt-1 text-sm text-ink-soft">
                      只调整顺序和时长不够，可以交给 Agent 重新取舍。
                    </p>
                    <Button className="mt-4" onClick={delegate}>
                      <Sparkles size={16} aria-hidden />让 Agent 重新取舍
                    </Button>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-ink-soft">
                    {risky.length
                      ? `第 ${risky.map((day) => day.day).join("、")} 天还需要加固。`
                      : trip.days.length > 1
                        ? `${trip.days.length} 天全都不误车、不吃闭门羹的概率是 ${percent(forecast.success)}。`
                        : "不误车，也不吃闭门羹。"}
                  </p>
                )}
              </>
            )}
            {error ? (
              <p role="alert" className="mt-3 text-sm text-danger">
                {error}
              </p>
            ) : null}
          </div>
        </div>
        <RehearsalBar className="mx-5 mb-5 border border-line shadow-none lg:absolute lg:bottom-5 lg:left-[380px] lg:right-5 lg:z-10 lg:m-0 lg:border-0 lg:shadow-float" />
      </section>

      <section className="mt-6 rounded-lg border border-line bg-card p-5 sm:p-7">
        <h2 className="mb-4 font-display text-xl text-ink">
          第 {activeDay} 天，每一遍走到哪
        </h2>
        <TrajectoryChart forecast={active} />
      </section>

      <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
        <Causes day={active} />
        <section>
          <h2 className="font-display text-xl text-ink">这个概率怎么来的</h2>
          <p className="mt-3 text-sm text-ink-soft">
            站间耗时来自高德真实路线，开放时间来自高德地点数据。堵车、排队等波动是经验假设，不是当地实测，适合用来比较方案和找薄弱点。
          </p>
          <details className="mt-3 text-sm text-ink-soft">
            <summary className="font-medium text-ink">查看全部假设</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
              <li>
                打车耗时波动约 ±{Math.round(ASSUMPTIONS.legSigma.taxi * 100)}
                %，公交约 ±{Math.round(ASSUMPTIONS.legSigma.transit * 100)}
                %，早晚高峰打车再加两成
              </li>
              <li>
                景点平均排队：平日 {ASSUMPTIONS.queueSight.normal} 分钟，周末{" "}
                {ASSUMPTIONS.queueSight.weekend} 分钟，节假日{" "}
                {ASSUMPTIONS.queueSight.holiday} 分钟
              </li>
              <li>
                带上爸妈：步行慢 {Math.round((ASSUMPTIONS.parents.walking - 1) * 100)}
                %，每站多待 {Math.round((ASSUMPTIONS.parents.stay - 1) * 100)}%
              </li>
              <li>
                落后计划 {ASSUMPTIONS.onTimeTolerance} 分钟以上时，会主动少待两成时间
              </li>
              <li>发车前 {ASSUMPTIONS.stationCutoff} 分钟未到站算误车</li>
            </ul>
          </details>
        </section>
      </div>
    </main>
  );
}

function Actions({ items }: { items: string[] }) {
  return (
    <ul className="mt-2 space-y-1 text-sm text-ink-soft">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function Causes({ day }: { day: DayForecast }) {
  const items = [
    { label: "排队", minutes: day.causes.queue, color: "bg-clay" },
    { label: "晚出门或晚点", minutes: day.causes.late, color: "bg-amber" },
    { label: "路上耽搁", minutes: day.causes.traffic, color: "bg-sky" },
  ];
  const max = Math.max(...items.map((item) => item.minutes), 1);
  return (
    <section>
      <h2 className="font-display text-xl text-ink">第 {day.day} 天，时间丢在哪</h2>
      <ul className="mt-3 space-y-2.5 text-sm">
        {items.map((item) => (
          <li key={item.label}>
            <p className="flex justify-between">
              <span className="text-ink-soft">{item.label}</span>
              <span className="tabular text-ink">
                平均 {Math.max(0, Math.round(item.minutes))} 分钟
              </span>
            </p>
            <div className="mt-1 h-1.5 rounded-full bg-paper-deep">
              <div
                className={`h-full rounded-full ${item.color}`}
                style={{ width: `${Math.max(0, (item.minutes / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

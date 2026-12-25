"use client";

import { Loader2, ShieldCheck, Sparkles, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Segmented } from "@/components/ui";
import { startAgent } from "@/features/agent/agent-client";
import { requestReschedule } from "@/features/trip/reschedule-client";
import { TripGate } from "@/features/trip/trip-gate";
import { fortifyDay } from "@/lib/fortify";
import { percent } from "@/lib/format";
import type { Trip } from "@/lib/schema";
import {
  ASSUMPTIONS,
  RUNS,
  simulateTrip,
  weakestLink,
  type Condition,
  type DayForecast,
} from "@/lib/simulate";
import { useStage, useStageHandlers } from "@/store/stage";
import { useTrips, type TripRecord } from "@/store/trips";
import { TrajectoryChart } from "./trajectory-chart";
import { tripPath } from "@/lib/trip-path";

const CONDITIONS: { value: Condition; label: string }[] = [
  { value: "auto", label: "按日期与天气" },
  { value: "holiday", label: "节假日高峰" },
  { value: "storm", label: "暴雨天" },
];

function verdict(success: number): string {
  if (success >= 0.9) {
    return "这份行程经得起波动";
  }
  return success >= 0.6 ? "大多数时候走得完，但有薄弱环节" : "照这样走，很可能出岔子";
}

function describeWeakest(day: DayForecast): string {
  const weakest = weakestLink(day);
  if (!weakest) {
    return "没有明显薄弱环节";
  }
  return weakest.reason === "train"
    ? `赶上 ${weakest.name}的概率只有 ${percent(weakest.probability)}`
    : `在「${weakest.name}」关门前玩到的概率只有 ${percent(weakest.probability)}`;
}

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
    () =>
      trip.days.flatMap((day) => {
        const plan = fortifyDay(day, trip, request, condition);
        return plan ? [plan] : [];
      }),
    [trip, request, condition],
  );
  // 默认展示风险最大的一天
  const riskiest = [...forecast.days].sort((a, b) => a.success - b.success)[0];
  const active =
    forecast.days.find((day) => day.day === selected) ?? riskiest ?? forecast.days[0];
  const activeDay = active.day;
  useEffect(() => {
    useStage.getState().show(activeDay);
  }, [activeDay]);
  const pickDay = useCallback((day: number) => setSelected(day || null), []);
  useStageHandlers({ onDay: pickDay });
  const risky = forecast.days.filter((day) => day.success < 0.9);

  const fortify = async () => {
    setBusy(true);
    setError(null);
    try {
      let next = trip;
      for (const plan of plans) {
        next = await requestReschedule({
          request,
          trip: next,
          day: plan.day,
          stops: plan.stops,
          label: "行程预演：自动加固",
        });
      }
      setApplied({
        before: forecast.success,
        actions: plans.flatMap((plan) =>
          plan.actions.map((action) => `第 ${plan.day} 天：${action}`),
        ),
      });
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
    <>
      <main id="main" className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
        <div>
          <div className="grid gap-8 border-b border-line pb-8 lg:grid-cols-[1fr_auto] lg:items-end">
            <div>
              <h1 className="font-display text-2xl text-ink sm:text-3xl">
                <span className="inline-block">出发前，</span>
                <span className="inline-block">
                  先把{request.city}走上 {RUNS} 遍
                </span>
              </h1>
              <p className="mt-3 max-w-2xl text-ink-soft">
                每一遍都随机遇到堵车、排队和晚出门，看看计划在哪里最容易断。
              </p>
              <div className="mt-5 max-w-md">
                <Segmented
                  label="出行条件"
                  value={condition}
                  options={CONDITIONS}
                  onChange={(value) => {
                    setCondition(value);
                    setSelected(null);
                    setApplied(null);
                  }}
                />
              </div>
            </div>
            <div className="lg:text-right" aria-live="polite">
              <p
                data-testid="success-rate"
                className={`tabular font-display text-5xl leading-none ${forecast.success >= 0.9 ? "text-pine" : "text-clay"}`}
              >
                {percent(forecast.success)}
              </p>
              <p className="mt-2 text-sm text-ink-soft">全程不误车、不吃闭门羹的概率</p>
              <p className="font-medium text-ink">{verdict(forecast.success)}</p>
            </div>
          </div>

          {applied ? (
            <section
              aria-label="加固结果"
              className="mt-6 rounded-lg border border-pine/30 bg-pine-soft/50 p-5"
            >
              <p className="font-medium text-pine-deep">
                已按真实路线重排：成功率 {percent(applied.before)} →{" "}
                {percent(forecast.success)}
              </p>
              <ul className="mt-2 space-y-1 text-sm text-ink-soft">
                {applied.actions.map((action) => (
                  <li key={action}>{action}</li>
                ))}
              </ul>
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => {
                  undo(id);
                  setApplied(null);
                }}
              >
                <Undo2 size={15} aria-hidden />
                撤销加固
              </Button>
            </section>
          ) : null}

          <div className="mt-8 grid gap-10">
            <section aria-label="模拟轨迹" className="min-w-0">
              <div className="mb-4 flex gap-2 overflow-x-auto" role="tablist">
                {forecast.days.map((day) => (
                  <button
                    key={day.day}
                    type="button"
                    role="tab"
                    aria-selected={day.day === active.day}
                    onClick={() => setSelected(day.day)}
                    className={`shrink-0 rounded-md border px-4 py-2 text-left transition-colors ${
                      day.day === active.day
                        ? "border-pine bg-pine-soft"
                        : "border-line bg-card hover:border-ink-faint"
                    }`}
                  >
                    <span className="block text-sm text-ink">第 {day.day} 天</span>
                    <span
                      className={`tabular text-sm font-medium ${day.success < 0.9 ? "text-clay" : "text-pine"}`}
                    >
                      {percent(day.success)}
                    </span>
                  </button>
                ))}
              </div>
              <div className="rounded-lg border border-line bg-card p-4 sm:p-6">
                <p className="mb-3 text-sm font-medium text-ink">
                  {describeWeakest(active)}
                </p>
                <TrajectoryChart forecast={active} />
              </div>
            </section>

            <aside className="grid gap-8 sm:grid-cols-2 sm:gap-10">
              <section>
                <h2 className="font-display text-xl text-ink">加固方案</h2>
                {plans.length ? (
                  <>
                    <ul className="mt-3 space-y-2 text-sm text-ink-soft">
                      {plans.map((plan) => (
                        <li key={plan.day}>
                          <span className="font-medium text-ink">
                            第 {plan.day} 天，预计 {percent(plan.before)} →{" "}
                            {percent(plan.after)}
                          </span>
                          {plan.actions.map((action) => (
                            <span key={action} className="block">
                              {action}
                            </span>
                          ))}
                        </li>
                      ))}
                    </ul>
                    <Button className="mt-4 w-full" onClick={fortify} disabled={busy}>
                      {busy ? (
                        <Loader2 size={16} className="animate-spin" aria-hidden />
                      ) : (
                        <ShieldCheck size={16} aria-hidden />
                      )}
                      {busy ? "正在用真实路线重排" : "一键加固"}
                    </Button>
                  </>
                ) : (
                  <p className="mt-3 text-sm text-ink-soft">
                    {risky.length
                      ? "算法没有找到不动锁定站点的改法，可以交给 Agent 重新取舍。"
                      : "每一天的成功率都在九成以上，不需要调整。"}
                  </p>
                )}
                {risky.length ? (
                  <Button
                    variant="secondary"
                    className="mt-2 w-full"
                    onClick={delegate}
                    disabled={busy}
                  >
                    <Sparkles size={16} aria-hidden />让 Agent 重新取舍
                  </Button>
                ) : null}
                {error ? (
                  <p role="alert" className="mt-3 text-sm text-danger">
                    {error}
                  </p>
                ) : null}
              </section>

              <Causes day={active} />

              <details className="text-sm text-ink-soft sm:col-span-2">
                <summary className="cursor-pointer font-medium text-ink">
                  这个概率怎么来的
                </summary>
                <div className="mt-2 space-y-2 leading-relaxed">
                  <p>
                    站间基准耗时来自高德真实路线，营业时间来自高德地点数据。波动部分是经验假设，不是当地实测统计：
                  </p>
                  <ul className="list-disc space-y-1 pl-5">
                    <li>
                      打车耗时波动约 ±{Math.round(ASSUMPTIONS.legSigma.taxi * 100)}
                      %，公交约 ±{Math.round(ASSUMPTIONS.legSigma.transit * 100)}
                      %，早晚高峰打车再加 两成
                    </li>
                    <li>
                      景点平均排队：平日 {ASSUMPTIONS.queueSight.normal} 分钟，周末{" "}
                      {ASSUMPTIONS.queueSight.weekend} 分钟，节假日{" "}
                      {ASSUMPTIONS.queueSight.holiday} 分钟
                    </li>
                    <li>
                      落后计划 {ASSUMPTIONS.onTimeTolerance}{" "}
                      分钟以上时，会主动少待两成时间
                    </li>
                    <li>发车前 {ASSUMPTIONS.stationCutoff} 分钟未到站算误车</li>
                  </ul>
                  <p>概率适合用来比较方案和找薄弱点，不是对当天的保证。</p>
                </div>
              </details>
            </aside>
          </div>
        </div>
      </main>
    </>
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
      <dl className="mt-3 space-y-2.5 text-sm">
        {items.map((item) => (
          <div key={item.label}>
            <div className="flex justify-between">
              <dt className="text-ink-soft">{item.label}</dt>
              <dd className="tabular text-ink">
                平均 {Math.max(0, Math.round(item.minutes))} 分钟
              </dd>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-paper-deep">
              <div
                className={`h-full rounded-full ${item.color}`}
                style={{ width: `${Math.max(0, (item.minutes / max) * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}

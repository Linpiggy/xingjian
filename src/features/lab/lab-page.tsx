/**
 * Agent 观测台：回放一次规划的完整调用链，并提供检索试验与对照评测结果。
 * 没有本地运行记录时展示一份真实录制的运行。
 */
"use client";

import { useMemo, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { TripNav } from "@/features/trip/trip-nav";
import evaluation from "@/data/evaluation.json";
import recorded from "@/data/runs/recorded.json";
import { runStats } from "@/lib/run-stats";
import type { AgentSpan } from "@/lib/schema";
import { useHydrated } from "@/lib/use-hydrated";
import { useTrips } from "@/store/trips";
import { RetrievalBench } from "./retrieval-bench";
import { Waterfall } from "./waterfall";

const TOOL_TEXT: Record<string, string> = {
  search_knowledge: "知识库检索",
  search_places: "地点搜索",
  search_nearby: "周边搜索",
  get_weather: "天气预报",
  search_trains: "车次查询",
  set_trains: "选定车次",
  arrange_places: "空间编排",
  set_hotel: "选定住处",
  verify_ticket: "门票核对",
  save_day_plan: "提交并校验单日行程",
  finalize_trip: "汇总成册",
};

const percent = (part: number, whole: number) =>
  whole ? `${Math.round((part / whole) * 100)}%` : "0%";
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`;

interface RunOption {
  key: string;
  label: string;
  spans: AgentSpan[];
}

export function LabPage({ tripId }: { tripId: string | null }) {
  const hydrated = useHydrated();
  const records = useTrips((state) => state.records);
  const order = useTrips((state) => state.order);
  const [selected, setSelected] = useState<string | null>(null);

  const options = useMemo<RunOption[]>(() => {
    const local = hydrated
      ? order.flatMap((id) =>
          (records[id]?.runs ?? [])
            .filter((run) => run.spans.length)
            .map((run) => ({
              key: `${id}/${run.id}`,
              label: `${records[id].request.city} ${records[id].request.days} 天，${run.mode === "plan" ? "规划" : "调整"}，${new Date(run.startedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}`,
              spans: run.spans,
            })),
        )
      : [];
    return [
      ...local,
      {
        key: "recorded",
        label: `${recorded.request.origin}到${recorded.request.city} ${recorded.request.days} 天，真实运行录制`,
        spans: recorded.spans as AgentSpan[],
      },
    ];
  }, [hydrated, order, records]);

  const own = tripId ? options.find((item) => item.key.startsWith(`${tripId}/`)) : null;
  const run =
    options.find((item) => item.key === selected) ?? own ?? options[options.length - 1];
  const stats = useMemo(() => runStats(run.spans), [run]);
  const maxTool = Math.max(1, ...stats.tools.map((tool) => tool.ms));

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-4 pb-24 sm:px-8">
        {tripId && hydrated && records[tripId] ? (
          <TripNav id={tripId} current="lab" />
        ) : null}
        <h1 className="pt-3 font-display text-3xl text-ink sm:text-4xl">Agent 观测台</h1>
        <p className="mt-3 max-w-2xl text-ink-soft">
          一份行程背后，模型想了几轮、调了哪些工具、哪一次被校验退回，都在这里。
        </p>

        <section aria-label="调用链" className="mt-8">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="run-select" className="text-sm font-medium text-ink">
              运行记录
            </label>
            <select
              id="run-select"
              value={run.key}
              onChange={(event) => setSelected(event.target.value)}
              className="h-11 max-w-full rounded-lg border border-line bg-card px-3 text-sm text-ink"
            >
              {options.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          {tripId && hydrated && !own ? (
            <p className="mt-2 text-sm text-ink-soft">
              这份行程没有留下调用链（示例、分享导入或旧版本生成），下面是一份录制好的运行。
            </p>
          ) : null}

          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-5 sm:grid-cols-4">
            <Metric
              label="总耗时"
              value={seconds(stats.totalMs)}
              note={`模型推理占 ${percent(stats.llmMs, stats.totalMs)}`}
            />
            <Metric
              label="推理轮数"
              value={`${stats.rounds} 轮`}
              note={`${stats.toolCalls} 次工具调用`}
            />
            <Metric
              label="Token"
              value={
                stats.prompt === null
                  ? "未提供"
                  : ((stats.prompt + (stats.completion ?? 0)) / 1000).toFixed(1) + "k"
              }
              note={
                stats.prompt === null
                  ? "模型服务没有返回用量"
                  : `输入缓存命中 ${percent(stats.cached ?? 0, stats.prompt)}`
              }
            />
            <Metric
              label="校验退回"
              value={`${stats.rejected} 次`}
              note="参数、来源与排程校验"
            />
          </dl>

          <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_260px]">
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-soft">
                <Legend color="bg-ink" text="模型推理" />
                <Legend color="bg-pine" text="工具执行" />
                <Legend color="bg-clay" text="被退回" />
                <span>点击任意一行查看参数和返回</span>
              </div>
              <Waterfall
                key={run.key}
                spans={run.spans}
                totalMs={Math.max(1, stats.totalMs)}
              />
            </div>
            <div>
              <h2 className="font-display text-xl text-ink">工具耗时</h2>
              <ul className="mt-3 space-y-3 text-sm">
                {stats.tools.map((tool) => (
                  <li key={tool.name}>
                    <div className="flex justify-between gap-2">
                      <span className="text-ink">
                        {TOOL_TEXT[tool.name] ?? tool.name}
                      </span>
                      <span className="tabular text-ink-soft">
                        {tool.count} 次，{seconds(tool.ms)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-paper-deep">
                      <div
                        className="h-full rounded-full bg-pine"
                        style={{ width: `${(tool.ms / maxTool) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mt-16">
          <h2 className="font-display text-2xl text-ink">知识库检索试验</h2>
          <p className="mb-5 mt-2 max-w-2xl text-sm text-ink-soft">
            Agent 用同一个检索器查资料。结果按 BM25 打分，同城条目加权 1.25 倍。
          </p>
          <RetrievalBench />
        </section>

        <section className="mt-16">
          <h2 className="font-display text-2xl text-ink">对照评测</h2>
          <p className="mt-2 max-w-2xl text-sm text-ink-soft">
            同一需求、同一模型，直接作答与经过 Agent 流程的差别。{evaluation.date}，
            {evaluation.cases} 个用例，样本较小，仅说明方法差异。
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-ink text-ink-soft">
                  {[
                    "方案",
                    "地点可核实",
                    "走不通的路段",
                    "营业时间冲突",
                    "正餐齐全",
                    "平均耗时",
                  ].map((head) => (
                    <th key={head} scope="col" className="py-2 pr-4 font-medium">
                      {head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular">
                {evaluation.groups.map((group) => (
                  <tr key={group.name} className="border-b border-line">
                    <th scope="row" className="py-3 pr-4 font-medium text-ink">
                      {group.name}
                    </th>
                    <td className="pr-4">
                      {percent(group.verified[0], group.verified[1])}（
                      {group.verified.join("/")}）
                    </td>
                    <td className="pr-4">{group.infeasible.join("/")}</td>
                    <td className="pr-4">{group.openingConflicts.join("/")}</td>
                    <td className="pr-4">{percent(group.mealRate, 1)}</td>
                    <td className="pr-4">{group.seconds} 秒</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="tabular mt-1 font-display text-2xl text-ink">{value}</dd>
      <dd className="text-xs text-ink-soft">{note}</dd>
    </div>
  );
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`size-2.5 rounded-sm ${color}`} aria-hidden />
      {text}
    </span>
  );
}

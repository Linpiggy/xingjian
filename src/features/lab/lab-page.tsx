/** Agent 观测台：逐日验收、完整调用链，以及检索试验与对照评测 */
"use client";

import { ArrowRight } from "lucide-react";
import { useMemo, useState } from "react";
import evaluation from "@/data/evaluation.json";
import { runStats } from "@/lib/run-stats";
import type { AgentSpan, DayCheck, TripRequest } from "@/lib/schema";
import { PASS_RATE, RUNS } from "@/lib/simulate";
import { CheckBadge } from "@/features/agent/check-badge";
import { useHydrated } from "@/store/use-hydrated";
import { useTrips, type AgentRun } from "@/store/trips";
import { RetrievalBench } from "./retrieval-bench";
import { Waterfall } from "./waterfall";
import { Select } from "@/components/select";
import { ButtonLink } from "@/components/ui";
import { Split } from "@/components/split";
import { isDemo } from "@/lib/trip-path";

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
  save_day_plan: "提交单日行程并预演",
  adjust_day: "按预演结果调整",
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

const describeRun = (run: AgentRun, request: TripRequest) =>
  `${request.city} ${request.days} 天，${run.mode === "plan" ? "规划" : "调整"}，${new Date(
    run.startedAt,
  ).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })}`;

/** 演示行程另外附上检索试验与对照评测 */
export function LabPage({ id }: { id: string }) {
  const demo = isDemo(id);
  const hydrated = useHydrated();
  const record = useTrips((state) => state.records[id]);
  const [selected, setSelected] = useState<string | null>(null);

  const options = useMemo<RunOption[]>(() => {
    return (hydrated ? (record?.runs ?? []) : [])
      .filter((run) => run.spans.length)
      .map((run) => ({
        key: run.id,
        label: describeRun(run, record.request),
        spans: run.spans,
      }));
  }, [hydrated, record]);
  const run = options.find((item) => item.key === selected) ?? options[0];

  if (!hydrated) {
    return null;
  }
  return (
    <main id="main" className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
      <h1 className="font-display text-2xl text-ink sm:text-3xl">Agent 观测台</h1>
      <p className="mt-2 max-w-2xl text-ink-soft">
        模型想了几轮、调了哪些工具、哪一版走不通被退回，都在这里。
      </p>
      {run ? (
        <RunView run={run} options={options} onSelect={setSelected} />
      ) : (
        <div className="mt-8 rounded-lg border border-dashed border-line px-6 py-14 text-center">
          <p className="text-ink">这份行程没有留下规划记录。</p>
          <p className="mt-1 text-sm text-ink-soft">
            从分享链接存下来的行程，或由较早版本生成的行程，不带这项记录。
          </p>
          <ButtonLink href="/demo/hangzhou/lab" variant="secondary" className="mt-5">
            看演示里的运行
          </ButtonLink>
        </div>
      )}
      {demo ? <Methods /> : null}
    </main>
  );
}

function RunView({
  run,
  options,
  onSelect,
}: {
  run: RunOption;
  options: RunOption[];
  onSelect: (key: string) => void;
}) {
  const stats = useMemo(() => runStats(run.spans), [run]);
  const maxTool = Math.max(1, ...stats.tools.map((tool) => tool.ms));
  const checks = useMemo(
    () => run.spans.flatMap((span) => (span.check ? [span.check] : [])),
    [run],
  );

  return (
    <section
      aria-label="调用链"
      className="mt-8 rounded-lg border border-line bg-card p-5 sm:p-8"
    >
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="run-select" className="text-sm font-medium text-ink">
          运行记录
        </label>
        <Select
          id="run-select"
          value={run.key}
          options={options.map((item) => ({ value: item.key, label: item.label }))}
          onChange={onSelect}
          className="w-full max-w-md"
        />
      </div>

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
          label="预演"
          value={`${checks.length * RUNS} 遍`}
          note={`退回 ${checks.filter((check) => !check.passed).length} 次`}
        />
      </dl>

      {checks.length ? <ReviewLog checks={checks} /> : null}

      <div className="mt-8">
        <Split
          name="lab"
          label="调整调用链与工具耗时的宽度"
          fixed="right"
          initial={280}
          min={220}
          max={480}
          left={
            <>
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
            </>
          }
          right={
            <>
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
            </>
          }
        />
      </div>
    </section>
  );
}

function Methods() {
  return (
    <>
      <section className="mt-16">
        <h2 className="font-display text-2xl text-ink">知识库检索试验</h2>
        <p className="mb-5 mt-2 max-w-2xl text-sm text-ink-soft">
          Agent 用同一个检索器查资料。结果按 BM25 打分，同城条目加权 1.25 倍。
        </p>
        <RetrievalBench />
      </section>

      <Evaluation />
    </>
  );
}

/** 逐日验收：每次提交的成功率、退回原因与最后采用的改法 */
function ReviewLog({ checks }: { checks: DayCheck[] }) {
  const days = [...new Set(checks.map((check) => check.day))].sort((a, b) => a - b);
  return (
    <div className="mt-8">
      <h2 className="font-display text-xl text-ink">逐日验收</h2>
      <p className="mt-1 text-sm text-ink-soft">
        每次提交都按真实路线排程，再预演 {RUNS} 遍；走不通就退回，由模型修改后重新提交。
      </p>
      <ol className="mt-4 divide-y divide-line-soft border-y border-line-soft">
        {days.map((day) => {
          const attempts = checks.filter((check) => check.day === day);
          const issues = attempts.flatMap((check) =>
            check.issues.slice(0, 1).map((issue) => issue.split("，请")[0]),
          );
          return (
            <li
              key={day}
              className="grid gap-x-6 gap-y-2 py-3.5 text-sm sm:grid-cols-[72px_auto_minmax(0,1fr)] sm:items-center"
            >
              <span className="font-medium text-ink">第 {day} 天</span>
              <ol className="flex items-center gap-1.5" aria-label="每次提交的成功率">
                {attempts.map((check, index) => (
                  <li key={index} className="flex items-center gap-1.5">
                    {index ? (
                      <ArrowRight size={14} className="text-ink-faint" aria-hidden />
                    ) : null}
                    <CheckBadge check={check} />
                  </li>
                ))}
              </ol>
              <span className="text-ink-soft">{issues.join("；") || "一次通过"}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Evaluation() {
  const { groups, cases, date } = evaluation;
  return (
    <section className="mt-16">
      <h2 className="font-display text-2xl text-ink">对照评测</h2>
      <p className="mt-2 max-w-2xl text-sm text-ink-soft">
        同样 {cases.length}{" "}
        个需求、同一个模型，三种做法。交出来的行程都用高德数据重新核对，再放进同一个模拟器预演。
      </p>
      <ol className="mt-6 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
        {groups.map((group, position) => {
          const best = group.key === "agent";
          const rates = cases.map((item) => item.success[position]);
          return (
            <li key={group.key} className={`p-6 ${best ? "bg-pine-soft" : "bg-card"}`}>
              <p className={`text-sm ${best ? "text-pine-deep" : "text-ink-soft"}`}>
                {group.name}
              </p>
              <p
                className={`tabular mt-1 font-display text-5xl leading-tight ${best ? "text-pine-deep" : "text-ink"}`}
              >
                {Math.round(group.success * 100)}%
              </p>
              <p className="text-sm text-ink-soft">平均走得通的概率</p>
              <ul className="mt-4 flex h-14 gap-1" aria-label="每个用例的成功率">
                {cases.map((item, index) => {
                  const text = `${item.label}：${percent(rates[index], 1)}`;
                  return (
                    <li
                      key={item.label}
                      title={text}
                      className="relative flex-1 overflow-hidden rounded-sm bg-ink/7"
                    >
                      <span className="sr-only">{text}</span>
                      <span
                        aria-hidden
                        className={`absolute inset-x-0 bottom-0 ${rates[index] < PASS_RATE ? "bg-clay" : "bg-pine"}`}
                        style={{ height: `${Math.max(5, rates[index] * 100)}%` }}
                      />
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-sm text-ink">
                {group.steady[1]} 份里 {group.steady[0]} 份走得通，最低{" "}
                {percent(Math.min(...rates), 1)}
              </p>
              <p className="text-sm text-ink-soft">平均用时 {group.seconds} 秒</p>
            </li>
          );
        })}
      </ol>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-ink text-ink-soft">
              {["方案", ...groups[0].checks.map((check) => check.label)].map((head) => (
                <th key={head} scope="col" className="py-2 pr-4 font-medium">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular">
            {groups.map((group) => (
              <tr key={group.key} className="border-b border-line">
                <th scope="row" className="py-3 pr-4 font-medium text-ink">
                  {group.name}
                </th>
                {group.checks.map(({ label, ratio }) => (
                  <td key={label} className="pr-4">
                    {percent(ratio[0], ratio[1])}
                    <span className="ml-1.5 text-ink-soft">{ratio.join("/")}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-ink-soft">
        评测于 {date}，成功率不低于 85% 算走得通。用例数量有限，只说明做法之间的差异。
      </p>
    </section>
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

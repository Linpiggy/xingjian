/** 首页的调用链缩略图：取自一次真实录制的规划 */
"use client";

import { ArrowUpRight } from "lucide-react";
import { useInView } from "motion/react";
import Link from "next/link";
import { useRef } from "react";
import { CheckBadge } from "@/features/agent/check-badge";
import type { ShowcaseData } from "@/server/showcase";

/** 每条线占一行，行高含间距 */
const ROW = 8;
/** 整条链画完用时 */
const DRAW_MS = 1600;
/** 右侧留给说明文字的宽度，按总时长的比例 */
const ROOM = 1.16;

export function RunPanel({ run }: { run: ShowcaseData["run"] }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { once: true, amount: 0.3 });
  const at = (ms: number) => `${(ms / run.totalMs / ROOM) * 100}%`;
  const delay = (ms: number) => `${(ms / run.totalMs) * DRAW_MS}ms`;
  return (
    <article className="grid gap-x-12 gap-y-9 rounded-lg border border-line bg-card p-6 sm:p-9 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="flex flex-col">
        <h3 className="font-display text-2xl text-ink">它怎么想的，全部摊开</h3>
        <p className="mt-2 text-sm text-ink-soft">{run.label}，一次真实规划的全过程。</p>
        <dl className="mt-7 grid grid-cols-3 gap-4">
          {[
            [run.rounds, "轮推理"],
            [run.toolCalls, "次工具"],
            [Math.round(run.totalMs / 1000), "秒完成"],
          ].map(([value, unit]) => (
            <div key={unit} className="flex flex-col-reverse">
              <dt className="mt-1 text-sm text-ink-soft">{unit}</dt>
              <dd className="tabular font-display text-4xl leading-none text-ink">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <ul className="mt-8 space-y-3 border-t border-line-soft pt-6 text-sm">
          {run.reviews.map(({ day, rates }) => (
            <li
              key={day}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap"
            >
              <span className="text-ink">第 {day} 天</span>
              {rates.map((rate, index) => (
                <CheckBadge key={index} check={rate} />
              ))}
              {rates.length > 1 ? null : <span className="text-ink-soft">一次通过</span>}
            </li>
          ))}
        </ul>
        <Link
          href="/demo/hangzhou/lab"
          className="mt-auto inline-flex h-11 items-center gap-1.5 self-start pt-4 text-sm font-medium text-pine underline-offset-4 hover:underline"
        >
          打开观测台
          <ArrowUpRight size={16} aria-hidden />
        </Link>
      </div>
      <div ref={ref} className="flex flex-col justify-between gap-6">
        <div className="relative" style={{ height: run.spans.length * ROW }} aria-hidden>
          {run.spans.map((span, row) => (
            <span
              key={span.id}
              className={`absolute h-[5px] origin-left rounded-full transition-transform duration-500 ease-out ${!span.ok ? "bg-clay" : span.kind === "llm" ? "bg-ink" : "bg-pine"}`}
              style={{
                top: row * ROW,
                left: at(span.startMs),
                width: at(Math.max(run.totalMs * 0.005, span.durationMs)),
                transform: visible ? "scaleX(1)" : "scaleX(0)",
                transitionDelay: delay(span.startMs),
              }}
            />
          ))}
          {run.notes.map((note) => (
            <span
              key={note.row}
              className={`absolute hidden -translate-y-1/2 whitespace-nowrap text-xs transition-opacity duration-500 sm:block ${note.failed ? "pr-3 font-medium text-clay" : "pl-3 text-ink-soft"}`}
              style={{
                // 上一行的推理线在左侧收尾，下一行从右侧开始：说明文字各让开半行
                top: note.row * ROW + 2.5 + (note.failed ? 6 : note.single ? -5 : 0),
                ...(note.failed
                  ? { right: `calc(100% - ${at(note.startMs)})` }
                  : { left: at(note.endMs) }),
                opacity: visible ? 1 : 0,
                transitionDelay: delay(note.endMs),
              }}
            >
              {note.text}
            </span>
          ))}
        </div>
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-soft">
          {[
            ["bg-ink", "模型推理"],
            ["bg-pine", "工具执行"],
            ["bg-clay", "没通过，退回"],
          ].map(([color, label]) => (
            <span key={label} className="flex items-center gap-1.5">
              <span className={`h-1.5 w-4 rounded-full ${color}`} />
              {label}
            </span>
          ))}
        </p>
      </div>
    </article>
  );
}

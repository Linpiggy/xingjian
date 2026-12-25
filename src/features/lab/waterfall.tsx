"use client";

import { useState } from "react";
import type { AgentSpan } from "@/lib/schema";

const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} 秒`;

function pretty(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    // 截断后的 JSON 无法解析，原样展示
    return text;
  }
}

/** 调用链瀑布图：同一时间并排的条表示并行执行；点击一行查看参数与返回 */
export function Waterfall({ spans, totalMs }: { spans: AgentSpan[]; totalMs: number }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const ordered = [...spans].sort(
    (a, b) => a.startMs - b.startMs || a.durationMs - b.durationMs,
  );
  return (
    <ol className="overflow-hidden rounded-lg border border-line bg-card">
      {ordered.map((span) => {
        const open = openId === span.id;
        const color = !span.ok ? "bg-clay" : span.kind === "llm" ? "bg-ink" : "bg-pine";
        return (
          <li key={span.id} className="border-b border-line-soft last:border-0">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : span.id)}
              className="grid w-full grid-cols-[minmax(0,1fr)_64px] items-center gap-x-3 gap-y-1 px-4 py-2 text-left hover:bg-paper sm:grid-cols-[260px_minmax(0,1fr)_64px]"
            >
              <span
                className={`truncate text-sm ${span.kind === "llm" ? "font-medium text-ink" : "text-ink-soft sm:pl-4"}`}
              >
                {span.label}
              </span>
              <span className="relative order-3 col-span-2 h-3 sm:order-none sm:col-span-1">
                <span
                  className={`absolute inset-y-0 rounded-sm ${color}`}
                  style={{
                    left: `${(span.startMs / totalMs) * 100}%`,
                    width: `${Math.max(0.4, (span.durationMs / totalMs) * 100)}%`,
                  }}
                />
              </span>
              <span className="tabular text-right text-xs text-ink-soft">
                {seconds(span.durationMs)}
              </span>
            </button>
            {open ? (
              <div className="space-y-3 border-t border-line-soft bg-paper px-4 py-4 text-sm">
                <p className="text-ink">
                  {span.ok ? "" : "被退回："}
                  {span.summary}
                </p>
                {span.usage ? (
                  <p className="tabular text-ink-soft">
                    输入 {span.usage.prompt.toLocaleString()} Token（缓存命中{" "}
                    {span.usage.cached.toLocaleString()}），输出{" "}
                    {span.usage.completion.toLocaleString()} Token
                  </p>
                ) : null}
                {[
                  { title: "参数", text: span.input },
                  { title: span.kind === "llm" ? "模型说明" : "返回", text: span.output },
                ]
                  .filter((block) => block.text)
                  .map((block) => (
                    <div key={block.title}>
                      <p className="text-xs text-ink-soft">
                        {block.title}
                        {block.text.length >= 500 ? "（仅保留开头）" : ""}
                      </p>
                      <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-card p-3 text-xs leading-relaxed text-ink">
                        {pretty(block.text)}
                      </pre>
                    </div>
                  ))}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

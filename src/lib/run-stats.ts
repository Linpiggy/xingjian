/** 从一次 Agent 运行的调用链汇总观测指标（纯计算，前端与测试共用） */
import type { AgentSpan } from "./schema";

export interface RunStats {
  totalMs: number;
  /** 模型推理累计耗时 */
  llmMs: number;
  /** 至少有一个工具在执行的墙钟时间（并行只计一次） */
  toolWallMs: number;
  /** 所有工具耗时之和；与墙钟时间之差即并行节省 */
  toolSumMs: number;
  rounds: number;
  toolCalls: number;
  rejected: number;
  prompt: number | null;
  completion: number | null;
  cached: number | null;
  tools: { name: string; count: number; ms: number }[];
}

export function runStats(spans: AgentSpan[]): RunStats {
  const llm = spans.filter((span) => span.kind === "llm");
  const tools = spans.filter((span) => span.kind === "tool");
  const usage = llm.flatMap((span) => (span.usage ? [span.usage] : []));
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

  let wall = 0;
  let end = -Infinity;
  for (const span of [...tools].sort((a, b) => a.startMs - b.startMs)) {
    const stop = span.startMs + span.durationMs;
    wall += Math.max(0, stop - Math.max(span.startMs, end));
    end = Math.max(end, stop);
  }

  const grouped = new Map<string, { name: string; count: number; ms: number }>();
  for (const span of tools) {
    const item = grouped.get(span.name) ?? { name: span.name, count: 0, ms: 0 };
    grouped.set(span.name, {
      ...item,
      count: item.count + 1,
      ms: item.ms + span.durationMs,
    });
  }
  return {
    totalMs: Math.max(0, ...spans.map((span) => span.startMs + span.durationMs)),
    llmMs: sum(llm.map((span) => span.durationMs)),
    toolWallMs: wall,
    toolSumMs: sum(tools.map((span) => span.durationMs)),
    rounds: llm.length,
    toolCalls: tools.length,
    rejected: tools.filter((span) => !span.ok).length,
    prompt: usage.length ? sum(usage.map((item) => item.prompt)) : null,
    completion: usage.length ? sum(usage.map((item) => item.completion)) : null,
    cached: usage.length ? sum(usage.map((item) => item.cached)) : null,
    tools: [...grouped.values()].sort((a, b) => b.ms - a.ms),
  };
}

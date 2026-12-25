/**
 * Agent 主循环（ReAct 风格）：
 *   模型思考 → 调用工具（可并行）→ 观察结果 → 再思考 … → finalize_trip
 * 循环由服务端掌控：限制最大轮数、校验每个工具参数、捕获工具异常并反馈给模型自我修正。
 */
import type { AgentEvent, AgentInput } from "@/lib/schema";
import { AppError } from "@/server/errors";
import {
  assistantMessage,
  llmConfigFromEnv,
  streamCompletion,
  type ChatMessage,
  type ToolCall,
} from "@/server/llm/client";
import { amapFromEnv } from "@/server/providers/amap";
import { assertSafe, looksLikeInjection, userText } from "./guard";
import { planMessage, reviseMessage, SYSTEM_PROMPT } from "./prompts";
import { AgentSession } from "./session";
import type { ToolOutcome } from "./outcome";
import { isToolName, tools, toolSpecs } from "./tools";

/** 推理轮数上限随天数增加；用完时若每天都已排好则直接汇总交付 */
const maxRounds = (days: number) => 16 + days * 2;
const MAX_NUDGES = 2;
/** 检索这么多轮还没有提交任何一天时提醒 */
const RESEARCH_ROUNDS = 7;
/** 写入调用链的参数与返回只保留开头，避免撑大浏览器本地存储 */
const SPAN_TEXT_LIMIT = 500;

const DAY_TOOLS = new Set(["save_day_plan", "adjust_day"]);

function dayOf(call: ToolCall): number | null {
  try {
    const { day } = JSON.parse(call.arguments) as { day?: unknown };
    return typeof day === "number" ? day : null;
  } catch {
    return null;
  }
}

export async function executeTool(
  call: ToolCall,
  session: AgentSession,
): Promise<ToolOutcome> {
  if (!isToolName(call.name)) {
    return {
      ok: false,
      content: JSON.stringify({ error: `不存在工具 ${call.name}` }),
      summary: "未知工具",
    };
  }
  const tool = tools[call.name];
  let raw: unknown;
  try {
    raw = call.arguments.trim() ? JSON.parse(call.arguments) : {};
  } catch {
    return {
      ok: false,
      content: JSON.stringify({ error: "参数不是合法 JSON，请重新调用" }),
      summary: "参数格式错误，已要求模型重试",
    };
  }
  const parsed = tool.schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join(".") || "参数"}：${issue.message}`)
      .join("；");
    return {
      ok: false,
      content: JSON.stringify({ error: `参数校验失败：${issues}` }),
      summary: "参数未通过校验，已要求模型修正",
    };
  }
  try {
    // 每个工具的 run 与自身 schema 配套，这里经 safeParse 后类型安全
    return await (tool.run as (args: unknown, s: AgentSession) => Promise<ToolOutcome>)(
      parsed.data,
      session,
    );
  } catch (error) {
    // 目的地没有地图数据时继续检索只会反复失败，直接结束并告诉用户原因
    if (
      error instanceof AppError &&
      error.code === "not_covered" &&
      session.places.size === 0
    ) {
      throw error;
    }
    const message = error instanceof AppError ? error.message : "工具执行失败";
    return { ok: false, content: JSON.stringify({ error: message }), summary: message };
  }
}

export function labelOf(call: ToolCall, session: AgentSession): string {
  if (!isToolName(call.name)) {
    return call.name;
  }
  try {
    const tool = tools[call.name];
    const parsed = tool.schema.safeParse(JSON.parse(call.arguments || "{}"));
    if (parsed.success) {
      return (tool.label as (args: unknown, s: AgentSession) => string)(
        parsed.data,
        session,
      );
    }
  } catch {
    // 参数不是合法 JSON，与校验不通过同样处理
  }
  return "参数有误，重新提交";
}

export async function runAgent(
  input: AgentInput,
  emit: (event: AgentEvent) => void,
  signal: AbortSignal,
  /** 仅对照评测会关闭预演闭环 */
  { rehearse = true } = {},
): Promise<void> {
  const extra = input.mode === "revise" ? input.instruction : "";
  const text = userText(input.request, extra);
  assertSafe(`${input.request.city}\n${text}`);
  const injection = looksLikeInjection(text);
  const llm = llmConfigFromEnv();
  const amap = amapFromEnv();
  const session = new AgentSession(
    input.request,
    amap,
    emit,
    input.mode === "revise" ? input.trip : null,
  );
  session.rehearse = rehearse;

  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content:
        input.mode === "plan"
          ? planMessage(input.request, injection)
          : reviseMessage(input.request, input.trip, input.instruction, injection),
    },
  ];
  emit({
    type: "status",
    message:
      input.mode === "plan" ? "Agent 已启动，正在理解你的需求" : "正在理解调整要求",
  });

  const runStart = performance.now();
  const elapsed = () => Math.round(performance.now() - runStart);
  const specs = toolSpecs();
  let nudges = 0;
  const limit = maxRounds(input.request.days);
  let researching = 0;
  for (let round = 0; round < limit; round += 1) {
    if (signal.aborted) {
      return;
    }
    if (round === limit - 4) {
      messages.push({
        role: "user",
        content:
          "剩余步数不多：请立刻并行提交还没有安排的天，然后调用 finalize_trip，不再检索。",
      });
    }
    const llmStart = elapsed();
    const result = await streamCompletion(llm, {
      messages,
      tools: specs,
      signal,
      onText: (delta) => emit({ type: "thought", delta }),
    });
    messages.push(assistantMessage(result));
    emit({
      type: "span",
      span: {
        id: `llm-${round}`,
        kind: "llm",
        name: llm.model,
        label: `第 ${round + 1} 轮推理`,
        round,
        startMs: llmStart,
        durationMs: elapsed() - llmStart,
        ok: true,
        summary: result.toolCalls.length
          ? `决定调用 ${result.toolCalls.length} 个工具`
          : "没有调用工具",
        input: "",
        output: result.content.slice(0, SPAN_TEXT_LIMIT),
        usage: result.usage,
        check: null,
      },
    });
    if (result.content) {
      emit({ type: "thought", delta: "\n" });
    }

    if (!result.toolCalls.length) {
      if (session.finalTrip) {
        break;
      }
      if (result.finishReason === "length") {
        throw new AppError("ai_invalid", "模型输出被截断，请减少天数后重试");
      }
      if (nudges >= MAX_NUDGES) {
        throw new AppError("ai_invalid", "模型未能完成规划，请稍后重试");
      }
      nudges += 1;
      messages.push({
        role: "user",
        content:
          "请继续通过工具完成规划：提交所有天的 save_day_plan，然后调用 finalize_trip。",
      });
      continue;
    }

    const labels = result.toolCalls.map((call) => labelOf(call, session));
    result.toolCalls.forEach((call, i) => {
      emit({ type: "tool_call", id: call.id, name: call.name, label: labels[i] });
    });
    // 本轮要重新提交的天先让出景点，两天之间互换才不会被当成重复
    for (const call of result.toolCalls) {
      const day = DAY_TOOLS.has(call.name) ? dayOf(call) : null;
      if (day !== null) {
        session.claims.delete(day);
      }
    }
    // 同一轮的工具并行执行，高德适配器按接口分道限速
    const outcomes = await Promise.all(
      result.toolCalls.map(async (call, i) => {
        const startMs = elapsed();
        const outcome = await executeTool(call, session);
        emit({
          type: "span",
          span: {
            id: `${round}-${i}`,
            kind: "tool",
            name: call.name,
            label: labels[i],
            round,
            startMs,
            durationMs: elapsed() - startMs,
            ok: outcome.ok,
            summary: outcome.summary,
            input: call.arguments.slice(0, SPAN_TEXT_LIMIT),
            output: outcome.content.slice(0, SPAN_TEXT_LIMIT),
            usage: null,
            check: outcome.check ?? null,
          },
        });
        return outcome;
      }),
    );
    result.toolCalls.forEach((call, i) => {
      const outcome = outcomes[i];
      emit({
        type: "tool_result",
        id: call.id,
        ok: outcome.ok,
        summary: outcome.summary,
        ...(outcome.places ? { places: outcome.places } : {}),
        ...(outcome.check ? { check: outcome.check } : {}),
      });
      messages.push({ role: "tool", tool_call_id: call.id, content: outcome.content });
    });

    if (session.finalTrip) {
      emit({ type: "trip", trip: session.finalTrip });
      return;
    }
    // 迟迟不提交时提醒一次，避免把步数花在反复核对上
    researching = outcomes.some((outcome) => outcome.check) ? -limit : researching + 1;
    if (input.mode === "plan" && researching === RESEARCH_ROUNDS) {
      messages.push({
        role: "user",
        content: `资料已经足够。请停止检索，补齐住宿后在下一轮并行提交全部 ${input.request.days} 天，细节可以在排程反馈后再调整。`,
      });
    }
  }

  // 步数用完但每天都已排好：用默认标题汇总，不让已完成的工作作废
  if (!session.finalTrip && !session.remainingDays().length) {
    session.textReturned = true;
    await tools.finalize_trip.run(
      tools.finalize_trip.schema.parse({ title: "", subtitle: "", overview: "" }),
      session,
    );
  }
  if (session.finalTrip) {
    emit({ type: "trip", trip: session.finalTrip });
    return;
  }
  throw new AppError(
    "ai_invalid",
    `没能为“${input.request.city}”排出行程，请检查地名是否正确，或减少要求后重试`,
  );
}

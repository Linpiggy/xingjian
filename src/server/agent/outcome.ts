import type { DayCheck, Place } from "@/lib/schema";

/** 一次工具执行的结果 */
export interface ToolOutcome {
  ok: boolean;
  /** 返回给模型的内容（JSON 字符串） */
  content: string;
  /** 给前端的一句话摘要 */
  summary: string;
  places?: Place[];
  finished?: boolean;
  check?: DayCheck;
}

export const ok = (
  data: unknown,
  summary: string,
  extra: Partial<ToolOutcome> = {},
): ToolOutcome => ({ ok: true, content: JSON.stringify(data), summary, ...extra });

export const fail = (message: string): ToolOutcome => ({
  ok: false,
  content: JSON.stringify({ error: message }),
  summary: message,
});

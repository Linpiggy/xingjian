/** 旅行账本与回忆录的数据契约，以及记账相关的纯计算。金额一律为人民币、整单总额。 */
import { z } from "zod";
import type { Budget, Trip } from "./schema";

export const EXPENSE_CATEGORIES = [
  "meals",
  "tickets",
  "transport",
  "hotel",
  "intercity",
  "other",
] as const;
export const expenseCategorySchema = z.enum(EXPENSE_CATEGORIES);
export type ExpenseCategory = z.infer<typeof expenseCategorySchema>;

export const CATEGORY_TEXT: Record<ExpenseCategory, string> = {
  meals: "餐饮",
  tickets: "门票",
  transport: "市内交通",
  hotel: "住宿",
  intercity: "往返车票",
  other: "其他",
};

export interface Expense {
  id: string;
  title: string;
  category: ExpenseCategory;
  /** 整单金额，不是人均 */
  amount: number;
  /** 属于行程第几天；null 表示行前或不确定 */
  day: number | null;
  /** 付款人序号，从 0 开始 */
  payer: number;
  source: "manual" | "receipt";
}

/** 视觉模型对小票的识别结果；读不清的字段为 null，由用户补全 */
export const receiptSchema = z.object({
  merchant: z.string().max(60).nullable().catch(null),
  amount: z.coerce.number().positive().max(1_000_000).nullable().catch(null),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .catch(null),
  category: expenseCategorySchema.catch("other"),
  isReceipt: z.boolean().catch(false),
});
export type Receipt = z.infer<typeof receiptSchema>;

export interface LedgerRow {
  category: ExpenseCategory;
  /** 人均计划；null 表示行程里没有估算 */
  planned: number | null;
  /** 人均已花 */
  spent: number;
}

export function ledgerRows(
  expenses: Expense[],
  budget: Budget,
  travelers: number,
): LedgerRow[] {
  return EXPENSE_CATEGORIES.map((category) => ({
    category,
    planned: category === "other" ? null : budget[category],
    spent:
      expenses
        .filter((item) => item.category === category)
        .reduce((sum, item) => sum + item.amount, 0) / travelers,
  }));
}

export interface Transfer {
  from: number;
  to: number;
  amount: number;
}

/** 平摊结算：每次让欠得最多的人付给垫得最多的人，转账次数不超过人数减一。按分计算避免浮点误差 */
export function settle(expenses: Expense[], travelers: number): Transfer[] {
  const total = expenses.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
  const share = Math.floor(total / travelers);
  const remainder = total - share * travelers;
  // 除不尽的几分钱由前几位各多承担一分
  const balance = Array.from(
    { length: travelers },
    (_, index) => -(share + (index < remainder ? 1 : 0)),
  );
  for (const item of expenses) {
    balance[Math.min(item.payer, travelers - 1)] += Math.round(item.amount * 100);
  }
  const transfers: Transfer[] = [];
  for (let step = 0; step < travelers; step += 1) {
    const from = balance.indexOf(Math.min(...balance));
    const to = balance.indexOf(Math.max(...balance));
    const amount = Math.min(-balance[from], balance[to]);
    if (amount <= 0) {
      break;
    }
    balance[from] += amount;
    balance[to] -= amount;
    transfers.push({ from, to, amount: amount / 100 });
  }
  return transfers;
}

export function dayOfDate(trip: Trip, date: string | null): number | null {
  return trip.days.find((day) => day.date === date)?.day ?? null;
}

export function expensesToCsv(expenses: Expense[]): string {
  // 以 = + - @ 开头的单元格会被表格软件当成公式执行，前置单引号
  const cell = (value: string) =>
    `"${value.replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  return [
    "天,类别,名称,金额,付款人",
    ...expenses.map((item) =>
      [
        item.day ?? "",
        CATEGORY_TEXT[item.category],
        cell(item.title),
        item.amount,
        `旅伴${item.payer + 1}`,
      ].join(","),
    ),
  ].join("\r\n");
}

/** 一张旅行照片的识别结果；stopIndex 对应请求中的站点序号 */
export const photoNoteSchema = z.object({
  stopIndex: z.number().int().min(0).nullable().catch(null),
  caption: z.string().max(80).catch(""),
});

export const memoirTextSchema = z.object({
  title: z.string().min(1).max(40),
  opening: z.string().max(400),
  chapters: z
    .array(z.object({ day: z.number().int().min(1), text: z.string().min(1).max(900) }))
    .min(1)
    .max(7),
  closing: z.string().max(300),
});
export type MemoirText = z.infer<typeof memoirTextSchema>;

export interface MemoirPhoto {
  id: string;
  /** 形如 “2-3”：第 2 天第 4 站；null 表示没有匹配到站点 */
  stop: string | null;
  caption: string;
  /** 演示行程自带照片的地址；用户自己的照片存放在 IndexedDB */
  src?: string;
}

export interface Memoir {
  photos: MemoirPhoto[];
  note: string;
  text: MemoirText | null;
}

export const describeInputSchema = z.object({
  mode: z.literal("describe"),
  image: z
    .string()
    .max(4_000_000, "图片太大，请换一张")
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, "图片格式无效"),
  city: z.string().trim().min(1).max(20),
  stops: z.array(z.string().max(60)).min(1).max(84),
});

export const writeInputSchema = z.object({
  mode: z.literal("write"),
  city: z.string().trim().min(1).max(20),
  days: z
    .array(
      z.object({
        day: z.number().int().min(1).max(7),
        date: z.string().max(10),
        theme: z.string().max(60),
        weather: z.string().max(20).nullable(),
        stops: z.array(z.string().max(60)).max(12),
        photos: z
          .array(z.object({ stop: z.string().max(60), caption: z.string().max(80) }))
          .max(12),
      }),
    )
    .min(1)
    .max(7),
  events: z.array(z.string().max(120)).max(30),
  note: z.string().trim().max(500),
});
export type WriteInput = z.infer<typeof writeInputSchema>;

export const memoirInputSchema = z.discriminatedUnion("mode", [
  describeInputSchema,
  writeInputSchema,
]);

import type { Expense } from "@/lib/companion";

/** 演示行程：由 Agent 实际生成后保存下来的两份数据 */
export const DEMOS = [
  {
    key: "hangzhou",
    city: "杭州",
    title: "两天，灵隐听钟，西湖看落日",
    meta: "2 天，情侣，上海出发，含往返高铁",
  },
  {
    key: "chengdu",
    city: "成都",
    title: "三天，熊猫与慢生活",
    meta: "3 天，亲子，孩子不吃辣，轻松节奏",
  },
] as const;
export type DemoKey = (typeof DEMOS)[number]["key"];

export const demoFor = (key: string) => DEMOS.find((item) => item.key === key);

const spend = (
  id: string,
  title: string,
  category: Expense["category"],
  amount: number,
  day: number | null,
  payer: number,
): Expense => ({
  id: `demo-${id}`,
  title,
  category,
  amount,
  day,
  payer,
  source: "manual",
});

/** 预置几笔花费，打开账本就能看到对照与结算的样子 */
export const DEMO_EXPENSES: Record<DemoKey, Expense[]> = {
  hangzhou: [
    spend("1", "飞来峰与灵隐寺门票", "tickets", 150, 1, 0),
    spend("2", "晚餐杭帮菜", "meals", 236, 1, 1),
    spend("3", "打车去西溪", "transport", 38, 1, 0),
    spend("4", "湖滨一晚", "hotel", 420, 1, 0),
    spend("5", "雷峰塔门票", "tickets", 80, 2, 1),
  ],
  chengdu: [
    spend("1", "熊猫基地门票", "tickets", 165, 1, 0),
    spend("2", "不辣的家常川菜", "meals", 188, 1, 1),
    spend("3", "地铁与打车", "transport", 64, 1, 0),
  ],
};

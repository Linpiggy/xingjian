/** 旅行账本：手动或拍小票记账，对照人均预算，并算出同行人之间怎么结清 */
"use client";

import { ArrowRight, Download, Loader2, ReceiptText, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button, Field, IconButton, inputClass } from "@/components/ui";
import { compressImage } from "@/features/media/compress";
import { TripGate } from "@/features/trip/trip-gate";
import {
  CATEGORY_TEXT,
  dayOfDate,
  EXPENSE_CATEGORIES,
  expensesToCsv,
  ledgerRows,
  settle,
  type Expense,
  type ExpenseCategory,
  type Receipt,
} from "@/lib/companion";
import type { Trip } from "@/lib/schema";
import { useTrips, type TripRecord } from "@/store/trips";
import { Select } from "@/components/select";
import { Split } from "@/components/split";

const yuan = (value: number) =>
  `¥${value.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`;

interface Draft {
  title: string;
  category: ExpenseCategory;
  amount: string;
  day: string;
  payer: string;
  source: Expense["source"];
}

const EMPTY: Draft = {
  title: "",
  category: "meals",
  amount: "",
  day: "",
  payer: "0",
  source: "manual",
};

export function LedgerPage({ id }: { id: string }) {
  return <TripGate id={id}>{(record) => <Ledger record={record} />}</TripGate>;
}

function Ledger({ record }: { record: TripRecord & { trip: Trip } }) {
  const { id, trip, request } = record;
  const { travelers } = request;
  const setExpenses = useTrips((state) => state.setExpenses);
  const expenses = record.expenses ?? [];
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const rows = ledgerRows(expenses, trip.budget, travelers);
  const total = expenses.reduce((sum, item) => sum + item.amount, 0);
  const perPerson = total / travelers;
  const limit = request.budgetPerPerson ?? trip.budget.total;
  const left = limit - perPerson;
  const transfers = travelers > 1 ? settle(expenses, travelers) : [];
  const scale = Math.max(1, ...rows.map((row) => Math.max(row.planned ?? 0, row.spent)));

  const patch = (value: Partial<Draft>) => setDraft((state) => ({ ...state, ...value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const amount = Math.round(Number(draft.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage({ error: true, text: "请填写大于 0 的金额" });
      return;
    }
    setExpenses(id, [
      {
        id: crypto.randomUUID(),
        title: draft.title.trim() || CATEGORY_TEXT[draft.category],
        category: draft.category,
        amount,
        day: draft.day ? Number(draft.day) : null,
        payer: Number(draft.payer),
        source: draft.source,
      },
      ...expenses,
    ]);
    setDraft({ ...EMPTY, day: draft.day, payer: draft.payer });
    setMessage(null);
  };

  const readReceipt = async (picked: File) => {
    setReading(true);
    setMessage(null);
    try {
      const image = await compressImage(picked, 1600);
      const response = await fetch("/api/receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image }),
      });
      const body = (await response.json()) as { receipt?: Receipt; message?: string };
      if (!response.ok || !body.receipt) {
        throw new Error(body.message ?? "识别失败，可以手动填写");
      }
      const { receipt } = body;
      patch({
        title: receipt.merchant ?? "",
        category: receipt.category,
        amount: receipt.amount?.toString() ?? "",
        day: dayOfDate(trip, receipt.date)?.toString() ?? draft.day,
        source: "receipt",
      });
      setMessage({
        error: receipt.amount === null,
        text:
          receipt.amount === null
            ? "金额没看清，请补上后再入账"
            : "已读出小票，核对后点“记一笔”入账",
      });
    } catch (cause) {
      setMessage({
        error: true,
        text: cause instanceof Error ? cause.message : "识别失败，可以手动填写",
      });
    } finally {
      setReading(false);
      if (file.current) {
        file.current.value = "";
      }
    }
  };

  const exportCsv = () => {
    // 前置 BOM，Excel 才会按 UTF-8 打开
    const url = URL.createObjectURL(
      new Blob(["\ufeff", expensesToCsv(expenses)], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${request.city}旅行账本.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <main id="main" className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
        <h1 className="font-display text-2xl text-ink sm:text-3xl">
          {request.city}旅行账本
        </h1>

        <div className="mt-6">
          <Split
            name="ledger"
            label="调整记账与统计的宽度"
            initial={360}
            min={280}
            max={520}
            left={
              <div className="space-y-6">
                <section aria-label="花费合计" aria-live="polite">
                  <p className="text-sm text-ink-soft">人均已花</p>
                  <p
                    data-testid="spent"
                    className="tabular font-display text-5xl leading-tight text-ink"
                  >
                    {yuan(perPerson)}
                  </p>
                  <p className={`text-sm ${left < 0 ? "text-danger" : "text-pine"}`}>
                    {left < 0
                      ? `比${request.budgetPerPerson === null ? "计划" : "预算"}多花了 ${yuan(-left)}`
                      : `距离${request.budgetPerPerson === null ? "计划" : "预算"} ${yuan(limit)} 还剩 ${yuan(left)}`}
                  </p>
                </section>

                <form
                  onSubmit={submit}
                  aria-label="记一笔"
                  className="space-y-4 rounded-lg border border-line bg-card p-5"
                >
                  <input
                    ref={file}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="上传小票"
                    className="sr-only"
                    onChange={(event) => {
                      const picked = event.target.files?.[0];
                      if (picked) {
                        void readReceipt(picked);
                      }
                    }}
                  />
                  <Button
                    variant="secondary"
                    className="w-full"
                    disabled={reading}
                    onClick={() => file.current?.click()}
                  >
                    {reading ? (
                      <Loader2 size={17} className="animate-spin" aria-hidden />
                    ) : (
                      <ReceiptText size={17} aria-hidden />
                    )}
                    {reading ? "正在读小票" : "拍小票自动填写"}
                  </Button>
                  {message ? (
                    <p
                      role={message.error ? "alert" : "status"}
                      className={`text-sm ${message.error ? "text-danger" : "text-pine"}`}
                    >
                      {message.text}
                    </p>
                  ) : null}
                  <Field label="金额（整单，元）" htmlFor="expense-amount">
                    <input
                      id="expense-amount"
                      type="number"
                      inputMode="decimal"
                      min="0.01"
                      max="1000000"
                      step="0.01"
                      required
                      value={draft.amount}
                      onChange={(event) => patch({ amount: event.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="花在哪" htmlFor="expense-title">
                    <input
                      id="expense-title"
                      maxLength={40}
                      value={draft.title}
                      placeholder="例如：晚餐"
                      onChange={(event) => patch({ title: event.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="类别" htmlFor="expense-category">
                      <Select
                        id="expense-category"
                        value={draft.category}
                        options={EXPENSE_CATEGORIES.map((item) => ({
                          value: item,
                          label: CATEGORY_TEXT[item],
                        }))}
                        onChange={(category) => patch({ category })}
                      />
                    </Field>
                    <Field label="哪一天" htmlFor="expense-day">
                      <Select
                        id="expense-day"
                        value={draft.day}
                        options={[
                          { value: "", label: "行前或不确定" },
                          ...trip.days.map((day) => ({
                            value: String(day.day),
                            label: `第 ${day.day} 天`,
                          })),
                        ]}
                        onChange={(day) => patch({ day })}
                      />
                    </Field>
                  </div>
                  {travelers > 1 ? (
                    <Field label="谁付的" htmlFor="expense-payer">
                      <Select
                        id="expense-payer"
                        value={draft.payer}
                        options={Array.from({ length: travelers }, (_, index) => ({
                          value: String(index),
                          label: `旅伴 ${index + 1}`,
                        }))}
                        onChange={(payer) => patch({ payer })}
                      />
                    </Field>
                  ) : null}
                  <Button type="submit" className="w-full" disabled={reading}>
                    记一笔
                  </Button>
                </form>
              </div>
            }

            right={
              <div className="space-y-10">
                <section>
                  <h2 className="font-display text-xl text-ink">计划与实际（人均）</h2>
                  <ul className="mt-4 space-y-4">
                    {rows.map((row) => (
                      <li key={row.category}>
                        <div className="flex justify-between text-sm">
                          <span className="text-ink">{CATEGORY_TEXT[row.category]}</span>
                          <span className="tabular text-ink-soft">
                            <span
                              className={
                                row.planned !== null && row.spent > row.planned
                                  ? "font-medium text-danger"
                                  : "text-ink"
                              }
                            >
                              {yuan(row.spent)}
                            </span>{" "}
                            / {row.planned === null ? "未估算" : yuan(row.planned)}
                          </span>
                        </div>
                        <div className="relative mt-1.5 h-2.5 rounded-full bg-paper-deep">
                          {row.planned ? (
                            <span
                              className="absolute inset-y-0 left-0 rounded-full border border-ink-faint"
                              style={{ width: `${(row.planned / scale) * 100}%` }}
                            />
                          ) : null}
                          <span
                            className={`absolute inset-y-0 left-0 rounded-full ${
                              row.planned !== null && row.spent > row.planned
                                ? "bg-clay"
                                : "bg-pine"
                            }`}
                            style={{ width: `${(row.spent / scale) * 100}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs text-ink-soft">
                    空心条是手册里的估算，实心条是已经记下的花费。
                  </p>
                </section>

                {travelers > 1 && expenses.length ? (
                  <section aria-label="结算">
                    <h2 className="font-display text-xl text-ink">平摊结算</h2>
                    {transfers.length ? (
                      <ul className="mt-3 space-y-2">
                        {transfers.map((item, index) => (
                          <li
                            key={index}
                            className="flex items-center gap-2 text-sm text-ink"
                          >
                            旅伴 {item.from + 1}
                            <ArrowRight
                              size={15}
                              className="text-ink-soft"
                              aria-label="付给"
                            />
                            旅伴 {item.to + 1}
                            <span className="tabular ml-auto font-medium">
                              {yuan(item.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-3 text-sm text-ink-soft">已经两清，不用转账。</p>
                    )}
                  </section>
                ) : null}

                <section>
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl text-ink">明细</h2>
                    {expenses.length ? (
                      <Button variant="ghost" size="sm" onClick={exportCsv}>
                        <Download size={15} aria-hidden />
                        导出表格
                      </Button>
                    ) : null}
                  </div>
                  {expenses.length ? (
                    <ul className="mt-2 divide-y divide-line">
                      {expenses.map((item) => (
                        <li key={item.id} className="flex items-center gap-3 py-3">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-ink">{item.title}</p>
                            <p className="text-xs text-ink-soft">
                              {[
                                item.day ? `第 ${item.day} 天` : "行前或不确定",
                                CATEGORY_TEXT[item.category],
                                travelers > 1 ? `旅伴 ${item.payer + 1} 付` : null,
                                item.source === "receipt" ? "来自小票" : null,
                              ]
                                .filter(Boolean)
                                .join("，")}
                            </p>
                          </div>
                          <span className="tabular text-ink">{yuan(item.amount)}</span>
                          <IconButton
                            tone="danger"
                            aria-label={`删除 ${item.title}`}
                            onClick={() =>
                              setExpenses(
                                id,
                                expenses.filter((other) => other.id !== item.id),
                              )
                            }
                          >
                            <Trash2 size={16} aria-hidden />
                          </IconButton>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm text-ink-soft">
                      还没有花费。记下第一笔，就能看到和计划差多少。
                    </p>
                  )}
                </section>
              </div>
            }
          />
        </div>
      </main>
    </>
  );
}

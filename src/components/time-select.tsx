/** 时间下拉：半小时粒度 + “不限”，替代浏览器默认的 time 输入框 */
"use client";

import { Clock } from "lucide-react";
import { Select, type SelectOption } from "./select";

function period(time: string): string {
  const hour = Number(time.slice(0, 2));
  return hour < 12 ? "上午" : hour < 14 ? "中午" : hour < 18 ? "下午" : "晚上";
}

const OPTIONS: SelectOption<string | null>[] = [
  { value: null, label: "不限" },
  ...Array.from({ length: 36 }, (_, i) => {
    const minutes = 6 * 60 + i * 30;
    const value = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${minutes % 60 ? "30" : "00"}`;
    return { value, label: value, hint: period(value) };
  }),
];

export function TimeSelect({
  id,
  value,
  onChange,
  placeholder,
}: {
  id?: string;
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder: string;
}) {
  return (
    <Select
      id={id}
      value={value}
      options={OPTIONS}
      onChange={onChange}
      placeholder={placeholder}
      icon={<Clock size={16} aria-hidden />}
    />
  );
}

/** 一次提交的验收结果：通过或走不通时显示成功率，走得通但收尾、用餐太晚时显示“太赶” */
import { Check, X } from "lucide-react";
import { percent } from "@/lib/format";
import type { DayCheck } from "@/lib/schema";
import { PASS_RATE } from "@/lib/simulate";

export function CheckBadge({
  check: { passed, success },
  muted = false,
}: {
  check: Pick<DayCheck, "passed" | "success">;
  muted?: boolean;
}) {
  const Icon = passed ? Check : X;
  return (
    <span
      className={`tabular inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium ${
        passed ? "bg-pine-soft text-pine-deep" : "bg-clay-soft text-clay"
      } ${muted ? "opacity-60" : ""}`}
    >
      <Icon size={13} aria-label={passed ? "通过" : "退回"} />
      {!passed && success >= PASS_RATE ? "太赶" : percent(success)}
    </span>
  );
}

/** 载入演示数据后再显示页面。演示行程只存在于内存中，刷新即恢复原样 */
"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import type { Memoir } from "@/lib/companion";
import { tripRequestSchema, tripSchema } from "@/lib/schema";
import { demoId } from "@/lib/trip-path";
import { useTrips, type AgentRun } from "@/store/trips";
import { DEMO_EXPENSES, type DemoKey } from "./demos";

const LOADERS: Record<DemoKey, () => Promise<{ default: unknown }[]>> = {
  hangzhou: () =>
    Promise.all([
      import("@/data/samples/hangzhou.json"),
      import("@/data/runs/hangzhou.json"),
      import("@/data/memoirs/hangzhou.json"),
    ]),
  chengdu: () =>
    Promise.all([
      import("@/data/samples/chengdu.json"),
      import("@/data/runs/chengdu.json"),
      import("@/data/memoirs/chengdu.json"),
    ]),
};

export function DemoLoader({ demo, children }: { demo: DemoKey; children: ReactNode }) {
  const id = demoId(demo);
  const loaded = useTrips((state) => Boolean(state.records[id]));
  const loadDemo = useTrips((state) => state.loadDemo);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (loaded) {
      return;
    }
    LOADERS[demo]()
      .then(([sample, run, memoir]) => {
        const data = sample.default as { request: unknown; trip: unknown };
        const { startedAt, spans } = run.default as Pick<AgentRun, "startedAt" | "spans">;
        loadDemo(id, tripRequestSchema.parse(data.request), tripSchema.parse(data.trip), {
          expenses: DEMO_EXPENSES[demo],
          memoir: memoir.default as Memoir,
          runs: [{ id: "recorded", mode: "plan", startedAt, spans }],
        });
      })
      .catch(() => setFailed(true));
  }, [loaded, demo, id, loadDemo, attempt]);

  if (loaded) {
    return children;
  }
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-5 text-center">
      {failed ? (
        <div role="alert">
          <p className="text-ink">演示数据没有加载成功。</p>
          <Button
            className="mt-4"
            onClick={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            重新加载
          </Button>
        </div>
      ) : (
        <Loader2
          size={22}
          className="animate-spin text-ink-soft"
          aria-label="正在打开演示"
        />
      )}
    </main>
  );
}

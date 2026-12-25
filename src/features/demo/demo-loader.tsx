/** 载入演示数据后再显示页面。演示行程只存在于内存中，刷新即恢复原样 */
"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { tripRequestSchema, tripSchema } from "@/lib/schema";
import { demoId } from "@/lib/trip-path";
import { useTrips } from "@/store/trips";
import { DEMO_EXPENSES, type DemoKey } from "./demos";

const LOADERS: Record<DemoKey, () => Promise<{ default: unknown }>> = {
  hangzhou: () => import("@/data/samples/hangzhou.json"),
  chengdu: () => import("@/data/samples/chengdu.json"),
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
      .then((module) => {
        const data = module.default as { request: unknown; trip: unknown };
        loadDemo(
          id,
          tripRequestSchema.parse(data.request),
          tripSchema.parse(data.trip),
          DEMO_EXPENSES[demo],
        );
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

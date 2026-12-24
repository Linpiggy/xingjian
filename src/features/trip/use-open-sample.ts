/** 打开示例手册：数据按需加载；同一份示例已在本地时直接复用，不重复占用行程名额 */
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { tripRequestSchema, tripSchema } from "@/lib/schema";
import { useTrips } from "@/store/trips";

const LOADERS = {
  hangzhou: { city: "杭州", load: () => import("@/data/samples/hangzhou.json") },
  chengdu: { city: "成都", load: () => import("@/data/samples/chengdu.json") },
};
export type SampleKey = keyof typeof LOADERS;

export function useOpenSample() {
  const router = useRouter();
  const importSample = useTrips((state) => state.importSample);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** view 是行程内的子页面，如 “/preview”；空字符串为手册 */
  const open = async (key: SampleKey, view = "") => {
    setLoading(`${key}${view}`);
    setError(null);
    try {
      const { city, load } = LOADERS[key];
      const { order, records } = useTrips.getState();
      let id = order.find(
        (item) =>
          records[item]?.sample &&
          records[item].trip &&
          records[item].request.city === city,
      );
      if (!id) {
        const data = (await load()).default as unknown as {
          request: unknown;
          trip: unknown;
        };
        id = importSample(
          tripRequestSchema.parse(data.request),
          tripSchema.parse(data.trip),
        );
      }
      router.push(`/plan/${id}${view}`);
    } catch {
      setError("示例加载失败，请刷新后重试");
      setLoading(null);
    }
  };
  return { open, loading, error };
}

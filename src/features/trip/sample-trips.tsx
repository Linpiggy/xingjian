/**
 * 首页示例手册：两份由 Agent 实际生成的行程，点击时才按需加载（不增加首屏体积），
 * 导入本地后可以像自己的行程一样浏览、手动编辑和让 AI 调整。
 */
"use client";

import { ArrowUpRight, Loader2 } from "lucide-react";
import Image from "next/image";
import { destinationFor } from "@/lib/destinations";
import { useOpenSample } from "./use-open-sample";

const SAMPLES = [
  {
    key: "hangzhou",
    city: "杭州",
    title: "两天，灵隐听钟，西湖看落日",
    meta: "2 天 · 情侣 · 上海出发，含往返高铁",
  },
  {
    key: "chengdu",
    city: "成都",
    title: "三天，熊猫与慢生活",
    meta: "3 天 · 亲子 · 孩子不吃辣 · 轻松节奏",
  },
] as const;

export function SampleTrips() {
  const { open, loading, error } = useOpenSample();

  return (
    <div>
      <div className="grid gap-4 md:grid-cols-2">
        {SAMPLES.map((sample) => {
          const photo = destinationFor(sample.city)?.photo;
          return (
            <button
              key={sample.key}
              type="button"
              onClick={() => void open(sample.key)}
              disabled={loading !== null}
              className="group relative flex min-h-[340px] flex-col justify-end overflow-hidden rounded-2xl bg-ink p-6 text-left text-white disabled:opacity-80 sm:min-h-[420px] sm:p-8"
            >
              {photo ? (
                <Image
                  src={photo}
                  alt=""
                  fill
                  sizes="(min-width: 768px) 50vw, 100vw"
                  className="object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
              ) : null}
              <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/5" />
              <span className="relative">
                <span className="block font-display text-3xl leading-snug sm:text-4xl">
                  {sample.title}
                </span>
                <span className="mt-2 block text-[15px] text-white/90">
                  {sample.meta}
                </span>
                <span className="mt-5 inline-flex h-11 items-center gap-2 rounded-lg bg-white px-4 text-[15px] font-medium text-ink">
                  {loading === sample.key ? (
                    <Loader2 size={16} className="animate-spin" aria-hidden />
                  ) : (
                    <ArrowUpRight size={16} aria-hidden />
                  )}
                  翻开看看
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

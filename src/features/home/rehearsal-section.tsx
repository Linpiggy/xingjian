/** 滚动到附近才加载地图与演示数据 */
"use client";

import dynamic from "next/dynamic";
import { LazyMount } from "@/components/lazy-mount";

const Placeholder = () => (
  <div className="h-[640px] rounded-lg border border-line bg-paper-deep lg:h-[min(720px,82vh)]" />
);

const RehearsalShowcase = dynamic(() => import("./rehearsal-showcase"), {
  ssr: false,
  loading: Placeholder,
});

export function RehearsalSection() {
  return (
    <LazyMount placeholder={<Placeholder />}>
      <RehearsalShowcase />
    </LazyMount>
  );
}

import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { DemoCards } from "@/features/demo/demo-cards";

export const metadata: Metadata = { title: "演示 · 行间" };

export default function DemoIndexPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-7xl px-5 pb-24 pt-4 sm:px-8">
        <h1 className="font-display text-2xl text-ink sm:text-3xl">先看演示</h1>
        <p className="mb-8 mt-2 text-ink-soft">
          两份行程都由行间实际生成，每个功能都可以直接操作。改动不会保存，也不会进入我的行程。
        </p>
        <DemoCards full />
      </main>
    </>
  );
}

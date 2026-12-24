"use client";

import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui";

/** 页面渲染出错时的兜底：行程数据仍在浏览器中，可以重试或返回列表 */
export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="mx-auto max-w-7xl px-5 pb-24 pt-[18vh] sm:px-8">
      <h1 className="font-display text-4xl text-ink sm:text-6xl">这一页没能打开</h1>
      <p role="alert" className="mt-4 max-w-md text-[17px] text-ink-soft">
        行程仍保存在这个浏览器里，没有丢失。可以再试一次。
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button size="lg" onClick={retry}>
          <RotateCcw size={17} aria-hidden />
          再试一次
        </Button>
        <Link
          href="/trips"
          className="inline-flex h-13 items-center rounded-lg px-5 text-ink-soft hover:bg-paper-deep hover:text-ink"
        >
          我的行程
        </Link>
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = { title: "没有这一页 · 行间" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-7xl px-5 pb-24 pt-[14vh] sm:px-8">
        <h1 className="font-display text-[clamp(2.4rem,6vw,5rem)] leading-tight text-ink">
          这条路走不通
        </h1>
        <p className="mt-4 max-w-md text-[17px] text-ink-soft">
          页面不存在，或者这座城市还没有收录笔记。换个方向继续走。
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/"
            className="inline-flex h-12 items-center rounded-lg bg-pine px-6 font-medium text-on-pine hover:bg-pine-deep"
          >
            回到首页
          </Link>
          <Link
            href="/explore"
            className="inline-flex h-12 items-center rounded-lg border border-line bg-card px-6 font-medium text-ink hover:border-ink-faint"
          >
            看看有哪些城市
          </Link>
        </div>
      </main>
    </>
  );
}

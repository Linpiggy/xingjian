import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { ButtonLink } from "@/components/ui";

export const metadata: Metadata = { title: "没有这一页 · 行间" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-7xl px-5 pb-24 pt-[14vh] sm:px-8">
        <h1 className="font-display text-2xl text-ink sm:text-3xl">这条路走不通</h1>
        <p className="mt-4 max-w-md text-base text-ink-soft">
          页面不存在，或者这座城市还没有收录笔记。换个方向继续走。
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/">回到首页</ButtonLink>
          <ButtonLink href="/explore" variant="secondary">
            看看有哪些城市
          </ButtonLink>
        </div>
      </main>
    </>
  );
}

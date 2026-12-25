import Link from "next/link";
import { DemoCards } from "@/features/demo/demo-cards";
import { CompanionPanels } from "@/features/home/companion-panels";
import { Hero } from "@/features/home/hero";
import { RehearsalSection } from "@/features/home/rehearsal-section";
import { RunPanel } from "@/features/home/run-panel";
import { showcaseData } from "@/server/showcase";

const SECTION = "mx-auto max-w-7xl px-5 pt-20 sm:px-8 lg:pt-28";
const TITLE = "font-display text-2xl text-ink sm:text-3xl";

export default function HomePage() {
  const { incidents, memoir, run } = showcaseData();
  return (
    <>
      <main id="main" className="pb-24">
        <Hero />
        <section id="rehearsal" aria-labelledby="rehearsal-title" className={SECTION}>
          <h2 id="rehearsal-title" className={TITLE}>
            <span className="inline-block">看上去没问题的行程，</span>
            <span className="inline-block">走起来呢？</span>
          </h2>
          <p className="mb-8 mt-2 max-w-3xl text-ink-soft">
            地图上的每个点，是按同一份计划出发的一次旅行。堵车、排队、晚出门各不相同，走不通的会变红。
          </p>
          <RehearsalSection />
        </section>
        <section aria-label="AI 怎么工作" className="mx-auto max-w-7xl px-5 pt-4 sm:px-8">
          <RunPanel run={run} />
        </section>
        <section aria-labelledby="companion-title" className={SECTION}>
          <h2 id="companion-title" className={TITLE}>
            从出门，到写完游记
          </h2>
          <p className="mb-8 mt-2 max-w-3xl text-ink-soft">
            行程、花费和照片都在同一份手册里，路上出了变化也接得住。
          </p>
          <CompanionPanels incidents={incidents} memoir={memoir} />
        </section>
        <section id="samples" className={SECTION}>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className={TITLE}>先看演示</h2>
              <p className="mt-2 max-w-2xl text-ink-soft">
                两份由行间实际生成的行程，可以随意操作，不会混进你自己的行程。
              </p>
            </div>
            <Link href="/demo" className="text-pine underline-offset-4 hover:underline">
              演示里能做什么
            </Link>
          </div>
          <DemoCards />
        </section>
      </main>
      <footer className="border-t border-line text-xs text-ink-soft">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-x-8 gap-y-2 px-5 py-8 sm:px-8">
          <p>
            地点、路线与天气数据：高德开放平台。行程由 AI
            生成，票价与开放时间请以官方公告为准。
          </p>
          <Link href="/credits" className="underline-offset-4 hover:underline">
            图片来源
          </Link>
        </div>
      </footer>
    </>
  );
}

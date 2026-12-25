import Link from "next/link";
import { AgentStory } from "@/features/home/agent-story";
import { DestinationGallery } from "@/features/home/destination-gallery";
import { FeatureShowcase } from "@/features/home/feature-showcase";
import { Hero } from "@/features/home/hero";
import { MapPicker } from "@/features/home/map-picker";
import { DemoCards } from "@/features/demo/demo-cards";
import { showcaseData } from "@/server/showcase";

export default function HomePage() {
  const section = "mx-auto max-w-7xl px-5 pt-20 sm:px-8 lg:pt-28";
  return (
    <>
      <main id="main" className="pb-24">
        <Hero />
        <section className="mx-auto max-w-7xl px-5 pt-16 sm:px-8 lg:pt-20">
          <h2 className="font-display text-2xl text-ink sm:text-3xl">在地图上选</h2>
          <p className="mb-8 mt-2 text-ink-soft">
            拖动地图，点一座城市，或者在任意位置落一枚图钉。
          </p>
          <MapPicker />
        </section>
        <FeatureShowcase data={showcaseData()} />
        <AgentStory />
        <section id="samples" className={section}>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl text-ink sm:text-3xl">先看演示</h2>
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
        <section className={section}>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <h2 className="font-display text-2xl text-ink sm:text-3xl">从一座城市开始</h2>
            <Link
              href="/explore"
              className="text-pine underline-offset-4 hover:underline"
            >
              看全部目的地
            </Link>
          </div>
          <DestinationGallery />
        </section>
      </main>
      <footer className="border-t border-line px-5 py-8 text-xs text-ink-soft sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-x-8 gap-y-2">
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

import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { DestinationCard } from "@/features/explore/destination-card";
import { MapPicker } from "@/features/explore/map-picker";
import { DESTINATIONS } from "@/lib/destinations";
import { discoverCities, guideCities } from "@/server/rag/retriever";
import { inputClass } from "@/components/styles";
import { Button } from "@/components/ui";

export const metadata: Metadata = { title: "目的地 · 行间" };

const IDEAS = ["看园林", "博物馆", "夜景", "带孩子看熊猫", "海边散步", "吃早茶"];

/** 目的地索引：可以按“想要什么体验”反查城市，结果来自知识库检索，不经过模型 */
export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q } = await searchParams;
  const query = (Array.isArray(q) ? q[0] : (q ?? "")).trim().slice(0, 60);
  const matches = query ? discoverCities(query) : [];
  const guided = new Set(guideCities());

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-7xl px-5 pb-24 pt-4 sm:px-8">
        <h1 className="font-display text-2xl text-ink sm:text-3xl">还没想好去哪？</h1>
        <p className="mt-2 text-ink-soft">
          说说想要什么体验，从城市笔记里帮你找。实在选不出来，就
          <Link href="/" className="text-pine underline underline-offset-4">
            扔一支飞镖
          </Link>
          。
        </p>
        <form action="/explore" className="mt-6 flex max-w-xl gap-2">
          <input
            key={query}
            name="q"
            defaultValue={query}
            maxLength={60}
            aria-label="想要什么体验"
            placeholder="例如：想看园林，吃点清淡的"
            className={`${inputClass} min-w-0 flex-1`}
          />
          <Button type="submit">
            <Search size={17} aria-hidden />
            找城市
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {IDEAS.map((idea) => (
            <Link
              key={idea}
              href={`/explore?q=${encodeURIComponent(idea)}`}
              className="py-1 text-pine underline-offset-4 hover:underline"
            >
              {idea}
            </Link>
          ))}
        </div>

        {query ? (
          <section aria-label="匹配结果" className="mt-10">
            <h2 className="font-display text-2xl text-ink">
              {matches.length
                ? `“${query}”，可以去这些城市`
                : `没有找到和“${query}”相关的城市`}
            </h2>
            {matches.length ? (
              <ol className="mt-4 divide-y divide-line border-y border-line">
                {matches.map((match) => (
                  <li
                    key={match.city}
                    className="grid gap-x-8 gap-y-2 py-5 sm:grid-cols-[140px_minmax(0,1fr)]"
                  >
                    <Link
                      href={`/explore/${encodeURIComponent(match.city)}`}
                      className="font-display text-3xl text-ink hover:text-pine"
                    >
                      {match.city}
                    </Link>
                    <div className="space-y-2">
                      {match.reasons.map((reason) => (
                        <p key={reason.id} className="text-sm text-ink-soft">
                          <span className="font-medium text-ink">{reason.title}</span>
                          <span className="mt-0.5 line-clamp-2">{reason.content}</span>
                        </p>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-ink-soft">
                换个说法试试，或者从下面的城市里挑一座。
              </p>
            )}
          </section>
        ) : null}

        {query ? null : (
          <section className="mt-12">
            <h2 className="font-display text-2xl text-ink">在地图上选</h2>
            <p className="mb-5 mt-1 text-ink-soft">
              {process.env.NEXT_PUBLIC_AMAP_JS_KEY
                ? "点一座城市，或者在任意位置落一枚图钉。"
                : "点一座城市，看看怎么玩。"}
            </p>
            <MapPicker />
          </section>
        )}

        <section className="mt-14">
          <h2 className="font-display text-2xl text-ink">有玩法笔记的城市</h2>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {DESTINATIONS.filter((item) => guided.has(item.city)).map((item, index) => (
              <li key={item.city} className={index === 0 ? "col-span-2" : ""}>
                <DestinationCard
                  item={item}
                  className="h-36 sm:h-52 lg:h-56"
                  sizes={index === 0 ? "(min-width: 1024px) 50vw, 100vw" : undefined}
                />
              </li>
            ))}
          </ul>
        </section>
        <section className="mt-14">
          <h2 className="font-display text-2xl text-ink">还可以去</h2>
          <p className="mt-1 text-ink-soft">
            这些地方暂时没有笔记，规划时直接查询高德实时数据。
          </p>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
            {DESTINATIONS.filter((item) => !guided.has(item.city)).map((item) => (
              <li key={item.city}>
                <DestinationCard
                  item={item}
                  className="h-36 sm:h-52 lg:h-56"
                  sizes="(min-width: 640px) 33vw, 50vw"
                />
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}

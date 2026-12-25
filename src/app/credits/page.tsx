import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { DEMO_PHOTOS, DESTINATIONS, galleryOf } from "@/lib/destinations";

export const metadata: Metadata = { title: "图片来源 · 行间" };

export default function CreditsPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-5 pb-24 pt-6 sm:px-8 sm:pt-10">
        <h1 className="font-display text-2xl text-ink sm:text-3xl">图片来源</h1>
        <p className="mt-2 text-ink-soft">
          目的地照片来自 Wikimedia Commons，经过缩放。行程中的地点实景图来自高德地图。
          飞镖用的纸质地图由高德行政区数据简化绘制，仅作示意。
        </p>
        <ul className="mt-8 divide-y divide-line-soft text-sm">
          {[
            ...DESTINATIONS.flatMap((item) => [
              { name: item.city, credit: item.credit },
              ...galleryOf(item.city).map((photo) => ({
                name: `${item.city} · ${photo.caption}`,
                credit: photo.credit,
              })),
            ]),
            ...DEMO_PHOTOS.map((photo) => ({
              name: `演示照片 · ${photo.caption}`,
              credit: photo.credit,
            })),
          ].map(({ name, credit }) => (
            <li
              key={name}
              className="flex flex-wrap items-baseline justify-between gap-x-6 py-2.5"
            >
              <a
                href={credit.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="text-ink underline-offset-4 hover:underline"
              >
                {name}
              </a>
              <span className="text-ink-soft">
                {credit.author}，
                {credit.licenseUrl ? (
                  <a
                    href={credit.licenseUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline-offset-4 hover:underline"
                  >
                    {credit.license}
                  </a>
                ) : (
                  credit.license
                )}
              </span>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}

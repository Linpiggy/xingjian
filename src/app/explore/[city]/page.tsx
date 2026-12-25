import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { GuidePicker } from "@/features/explore/guide-picker";
import { destinationFor, galleryOf } from "@/lib/destinations";
import { guideCities, guidesOf, sourceOf } from "@/server/rag/retriever";

type Props = { params: Promise<{ city: string }> };

/** 动态段可能已解码也可能仍是百分号编码，统一解码；非法编码视为不存在 */
function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    notFound();
  }
}

export function generateStaticParams() {
  return guideCities().map((city) => ({ city }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${decode((await params).city)}怎么玩 · 行间` };
}

export default async function CityPage({ params }: Props) {
  const city = decode((await params).city);
  const guides = guidesOf(city);
  if (!guides.length) {
    notFound();
  }
  const destination = destinationFor(city);
  const gallery = galleryOf(city);
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-7xl px-5 pb-32 sm:px-8">
        <header
          className={`relative flex min-h-[280px] flex-col justify-end overflow-hidden rounded-lg p-6 text-white sm:min-h-[380px] sm:p-10 ${destination ? "bg-ink" : "paper-grain bg-pine-deep"}`}
        >
          {destination ? (
            <>
              <Image
                src={destination.photo}
                alt={`${city}风光`}
                fill
                priority
                sizes="(min-width: 1280px) 1216px, 100vw"
                className="object-cover"
              />
              <span className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/60 to-transparent" />
              <a
                href={destination.credit.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="absolute right-4 top-3 text-xs text-white/80 hover:underline"
              >
                {destination.credit.author}，{destination.credit.license}
              </a>
            </>
          ) : null}
          <h1 className="relative font-display text-4xl sm:text-5xl">{city}</h1>
          {destination ? (
            <p className="relative mt-2 text-lg text-white/90">{destination.tagline}</p>
          ) : null}
        </header>
        {gallery.length ? (
          <ul className="mt-4 grid gap-4 sm:grid-cols-3">
            {gallery.map((photo) => (
              <li key={photo.src}>
                <span className="relative block aspect-[3/2] overflow-hidden rounded-lg bg-paper-deep">
                  <Image
                    src={photo.src}
                    alt={photo.caption}
                    fill
                    sizes="(min-width: 640px) 33vw, 100vw"
                    className="object-cover"
                  />
                </span>
                <span className="mt-2 flex justify-between gap-4 text-sm text-ink">
                  {photo.caption}
                  <a
                    href={photo.credit.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 truncate text-xs text-ink-faint underline-offset-4 hover:underline"
                  >
                    {photo.credit.author}，{photo.credit.license}
                  </a>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <GuidePicker
          city={city}
          guides={guides.map((guide) => ({
            id: guide.id,
            title: guide.title,
            tags: guide.tags,
            content: guide.content,
            source: guide.reference
              ? { text: sourceOf(guide), url: guide.reference.url }
              : null,
          }))}
          general={guidesOf(null).map(({ id, title, content }) => ({
            id,
            title,
            content,
          }))}
        />
        <p className="mt-10 text-xs text-ink-soft">
          票价、开放和预约政策可能变化，出行前请再看一眼官方公告。
        </p>
      </main>
    </>
  );
}

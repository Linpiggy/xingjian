/** 首页“路上与归来”：突发应对、记账与回忆录，数据来自演示里的杭州行程 */
"use client";

import { Armchair, ArrowUpRight, Clock3, CloudRain, DoorClosed } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { PlacePhoto } from "@/components/place-photo";
import { tileClass } from "@/components/ui";
import { demoId, tripPath } from "@/lib/trip-path";
import type { ShowcaseData } from "@/server/showcase";
import { Reveal } from "./reveal";

const INCIDENT_ICON = {
  late: Clock3,
  rain: CloudRain,
  closed: DoorClosed,
  tired: Armchair,
};

const STATE = {
  done: { label: "已走完", style: "bg-pine text-on-pine" },
  keep: { label: "照原计划", style: "bg-card text-ink" },
  short: { label: "缩短", style: "bg-amber-soft text-amber" },
  new: { label: "新换", style: "bg-sky text-white" },
  drop: { label: "去掉", style: "bg-clay text-white" },
};

const DEMO = demoId("hangzhou");

function Entry({ view, children }: { view: string; children: ReactNode }) {
  return (
    <Link
      href={tripPath(DEMO, view)}
      className="inline-flex h-11 items-center gap-1.5 text-sm font-medium text-pine underline-offset-4 hover:underline"
    >
      {children}
      <ArrowUpRight size={16} aria-hidden />
    </Link>
  );
}

export function CompanionPanels({
  incidents,
  memoir,
}: Pick<ShowcaseData, "incidents" | "memoir">) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <Reveal className="lg:col-span-12">
        <LivePanel
          incidents={incidents}
          link={<Entry view="/live">进入旅途模式</Entry>}
        />
      </Reveal>
      <Reveal className="lg:col-span-7">
        <MemoirPanel memoir={memoir} />
      </Reveal>
      <Reveal className="lg:col-span-5" delay={0.08}>
        <LedgerPanel link={<Entry view="/ledger">打开账本</Entry>} />
      </Reveal>
    </div>
  );
}

function LivePanel({
  incidents,
  link,
}: {
  incidents: ShowcaseData["incidents"];
  link: ReactNode;
}) {
  const [active, setActive] = useState(
    () => incidents.find((item) => item.key === "rain")?.key ?? incidents[0]?.key,
  );
  const current = incidents.find((item) => item.key === active) ?? incidents[0];
  if (!current) {
    return null;
  }
  return (
    <article className="flex h-full flex-col rounded-lg border border-line bg-card p-6 sm:p-9">
      <h3 className="font-display text-2xl text-ink">计划赶不上变化时</h3>
      <p className="mt-2 text-sm text-ink-soft">
        说一声发生了什么，剩下的半天马上重新排好。
      </p>
      <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group">
        {incidents.map((item) => {
          const Icon = INCIDENT_ICON[item.key];
          const selected = item.key === current.key;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={selected}
              onClick={() => setActive(item.key)}
              className={`flex h-11 items-center justify-center gap-2 ${tileClass(selected)}`}
            >
              <Icon size={17} aria-hidden />
              {item.label}
            </button>
          );
        })}
      </div>
      <div key={current.key} aria-live="polite" className="mt-7 animate-rise">
        <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="font-display text-xl text-pine">{current.title}</span>
          <span className="text-sm text-ink-soft">{current.detail}</span>
          <span className="tabular text-sm text-ink sm:ml-auto">
            预计 {current.finish} 结束
          </span>
        </p>
        <ol className="mt-5 flex snap-x gap-3 overflow-x-auto pb-1">
          {current.stops.map((stop) => (
            <li
              key={stop.id}
              className="w-36 shrink-0 snap-start sm:w-auto sm:min-w-0 sm:flex-1"
            >
              <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-paper-deep">
                {stop.photo ? (
                  <PlacePhoto
                    src={stop.photo}
                    alt=""
                    className={`size-full object-cover ${stop.state === "drop" ? "opacity-40 grayscale" : ""}`}
                  />
                ) : null}
                <span
                  className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-xs font-medium ${STATE[stop.state].style}`}
                >
                  {STATE[stop.state].label}
                </span>
              </div>
              <p
                className={`mt-2 truncate text-sm ${stop.state === "drop" ? "text-ink-soft line-through" : "text-ink"}`}
              >
                {stop.name}
              </p>
            </li>
          ))}
        </ol>
      </div>
      <div className="mt-auto pt-6">{link}</div>
    </article>
  );
}

function LedgerPanel({ link }: { link: ReactNode }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg bg-clay-soft p-6 sm:p-9">
      <h3 className="font-display text-2xl text-ink">小票拍一下，账就记好了</h3>
      <p className="mt-2 text-sm text-ink-soft">
        认出店名、日期和实付金额，再算好同行人之间谁该给谁。
      </p>
      <div className="mt-8 grid grid-cols-[0.85fr_1fr] items-center gap-5 sm:gap-7">
        <div className="-rotate-3 bg-white px-4 py-5 text-xs leading-relaxed text-ink shadow-float">
          <p className="text-center text-sm font-medium">藕香居餐厅</p>
          <p className="mt-2 border-t border-dashed border-ink-faint pt-2">
            2026-12-27 12:24
          </p>
          {[
            ["龙井虾仁", "98.00"],
            ["宋嫂鱼羹", "68.00"],
            ["西湖莼菜汤", "48.00"],
            ["米饭 ×2", "6.00"],
            ["会员优惠", "-12.00"],
          ].map(([name, price]) => (
            <p key={name} className="tabular flex justify-between">
              <span>{name}</span>
              <span>{price}</span>
            </p>
          ))}
          <p className="tabular mt-2 flex justify-between border-t border-dashed border-ink-faint pt-2 text-sm font-medium">
            <span>实付</span>
            <span>208.00</span>
          </p>
        </div>
        <dl className="space-y-3 text-sm">
          {[
            ["金额", "¥208"],
            ["类别", "餐饮"],
            ["日期", "第 2 天"],
            ["结算", "旅伴 1 给旅伴 2 ¥104"],
          ].map(([term, value]) => (
            <div key={term}>
              <dt className="text-xs text-ink-soft">{term}</dt>
              <dd className="tabular font-medium text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-auto flex items-center justify-between gap-4 pt-7">
        {link}
        <span className="text-xs text-ink-soft">模拟小票</span>
      </div>
    </article>
  );
}

function MemoirPanel({ memoir }: { memoir: ShowcaseData["memoir"] }) {
  const cover = memoir.photos[memoir.photos.length - 1];
  return (
    <article className="grid h-full overflow-hidden rounded-lg border border-line bg-card sm:grid-cols-[0.72fr_1fr]">
      <Photo
        {...cover}
        sizes="(min-width: 640px) 45vw, 100vw"
        className="min-h-[220px]"
        focus="47% 50%"
      />
      <div className="flex flex-col p-6 sm:p-8">
        <h3 className="font-display text-2xl text-ink">放进照片，写成游记</h3>
        <p className="mt-2 text-sm text-ink-soft">
          AI 认出照片拍在哪一站，认错了可以改，再连同走过的路写成一篇。
        </p>
        <ul className="mt-6 grid grid-cols-3 gap-2.5">
          {memoir.photos.slice(0, -1).map((photo) => (
            <li key={photo.src}>
              <Photo {...photo} sizes="140px" className="aspect-square rounded-md" />
            </li>
          ))}
        </ul>
        <p className="mt-7 font-story text-xl font-medium text-ink">{memoir.title}</p>
        <p className="mt-2 font-story text-base leading-loose text-ink-soft">
          {memoir.excerpt}
        </p>
        <div className="mt-auto pt-5">
          <Entry view="/memoir">看完整游记</Entry>
        </div>
      </div>
    </article>
  );
}

function Photo({
  src,
  place,
  sizes,
  className,
  focus,
}: {
  src: string;
  place: string;
  sizes: string;
  className: string;
  /** 裁切时保留的位置 */
  focus?: string;
}) {
  return (
    <div className={`relative overflow-hidden bg-paper-deep ${className}`}>
      <Image
        src={src}
        alt=""
        fill
        sizes={sizes}
        className="object-cover"
        style={{ objectPosition: focus }}
      />
      <span className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full bg-card/95 px-2.5 py-0.5 text-xs font-medium text-ink">
        {place}
      </span>
    </div>
  );
}

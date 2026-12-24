/**
 * 首页功能展示：按“行前、路上、归来、幕后”排列，每块都能直接操作，
 * 并可用示例行程打开对应页面。
 */
"use client";

import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CloudRain,
  Clock3,
  DoorClosed,
  Loader2,
  Plus,
  ShieldCheck,
  Undo2,
  Armchair,
  X,
} from "lucide-react";
import { useInView } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { useOpenSample } from "@/features/trip/use-open-sample";
import { DESTINATIONS, destinationFor } from "@/lib/destinations";
import { percent } from "@/lib/format";
import type { ShowcaseData } from "@/server/showcase";
import { FanCanvas } from "./fan-canvas";
import { Reveal } from "./reveal";

const ABILITIES = [
  {
    phase: "行前",
    items: [
      "拍张照片，认出像哪座城市",
      "按想要的体验反查目的地",
      "语音说需求",
      "真实高铁车次与票价",
      "雨天自动换成室内",
      "门票对照官方来源",
      "预算估算到人",
      "千次预演与自动加固",
    ],
  },
  {
    phase: "路上",
    items: [
      "当前站点、倒计时与导航",
      "晚点、下雨、闭馆、走累了重排",
      "一句话改行程，随时撤销",
      "锁定、替换、调整顺序",
      "全屏路线地图",
      "随时问 AI",
    ],
  },
  {
    phase: "归来",
    items: [
      "拍小票自动记账",
      "预算与实际对照",
      "同行人平摊结算",
      "账本导出表格",
      "照片对应到站点",
      "写成游记，导出长图",
    ],
  },
  {
    phase: "幕后",
    items: [
      "每一轮推理与工具调用回放",
      "知识库检索试验",
      "与直接问模型的对照评测",
      "MCP 服务，可接入其他 AI 工具",
      "链接与长图分享",
      "打印成册",
    ],
  },
];

const INCIDENT_ICON = {
  late: Clock3,
  rain: CloudRain,
  closed: DoorClosed,
  tired: Armchair,
};

export function FeatureShowcase({ data }: { data: ShowcaseData }) {
  const { open, loading, error } = useOpenSample();
  const enter = (view: string, label: string, className = "") => (
    <button
      type="button"
      onClick={() => void open("hangzhou", view)}
      disabled={loading !== null}
      className={`inline-flex h-11 items-center gap-1.5 text-[15px] font-medium text-ink underline decoration-line decoration-2 underline-offset-8 transition-colors hover:decoration-pine disabled:opacity-60 ${className}`}
    >
      {label}
      {loading === `hangzhou${view}` ? (
        <Loader2 size={16} className="animate-spin" aria-hidden />
      ) : (
        <ArrowUpRight size={16} aria-hidden />
      )}
    </button>
  );

  return (
    <section
      id="features"
      aria-labelledby="features-title"
      className="mx-auto max-w-7xl scroll-mt-4 px-5 pt-24 sm:px-8 lg:pt-32"
    >
      <Reveal className="grid gap-x-16 gap-y-5 lg:grid-cols-[1.2fr_1fr] lg:items-end">
        <h2
          id="features-title"
          className="font-display text-[clamp(2.2rem,5vw,4.2rem)] leading-[1.12] text-ink"
        >
          从还没想好去哪，
          <br />
          到写完最后一篇游记
        </h2>
        <p className="max-w-md text-[17px] leading-relaxed text-ink-soft lg:pb-2">
          一份行程贯穿始终。下面每一块都能直接点，用的是一份真实生成的杭州两日行程。
        </p>
      </Reveal>
      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-14 grid gap-4 lg:grid-cols-12">
        <Reveal className="lg:col-span-12">
          <PreviewPanel data={data.preview} link={enter("/preview", "打开完整预演")} />
        </Reveal>
        <Reveal className="lg:col-span-7">
          <LivePanel incidents={data.incidents} link={enter("/live", "进入旅途模式")} />
        </Reveal>
        <Reveal className="lg:col-span-5" delay={0.08}>
          <ExplorePanel queries={data.explore} />
        </Reveal>
        <Reveal className="lg:col-span-5">
          <LedgerPanel link={enter("/ledger", "打开账本")} />
        </Reveal>
        <Reveal className="lg:col-span-7" delay={0.08}>
          <MemoirPanel
            onOpen={() => void open("hangzhou", "/memoir")}
            busy={loading === "hangzhou/memoir"}
          />
        </Reveal>
        <Reveal className="lg:col-span-12">
          <RunPanel run={data.run} />
        </Reveal>
      </div>

      <div className="mt-20 grid gap-x-8 gap-y-10 border-t border-ink pt-8 grid-cols-2 lg:grid-cols-4">
        {ABILITIES.map((group) => (
          <div key={group.phase}>
            <h3 className="font-display text-2xl text-ink">{group.phase}</h3>
            <ul className="mt-4 space-y-2.5 text-[15px] leading-snug text-ink-soft">
              {group.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function PreviewPanel({
  data,
  link,
}: {
  data: ShowcaseData["preview"];
  link: ReactNode;
}) {
  const [fortified, setFortified] = useState(false);
  const fan = fortified && data.after ? data.after : data.before;
  return (
    <article className="night grid overflow-hidden rounded-2xl lg:grid-cols-[400px_minmax(0,1fr)]">
      <div className="flex flex-col p-6 sm:p-10">
        <h3 className="font-display text-3xl leading-snug">
          出发前，
          <br />
          先走上 1000 遍
        </h3>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">
          堵车、排队、晚出门都模拟进去，找出计划最容易断在哪。
        </p>
        <div className="mt-8" aria-live="polite">
          <p
            className={`tabular font-display text-[clamp(5rem,9vw,8rem)] leading-none transition-colors duration-700 ${fan.success >= 0.9 ? "text-pine" : "text-clay"}`}
          >
            {percent(fan.success)}
          </p>
          <p className="mt-3 text-[15px] text-ink-soft">
            第 {data.day} 天按计划走完，并赶上返程车的概率
          </p>
        </div>
        <p className="mt-5 min-h-12 text-[15px]">
          {fortified ? data.actions.join("；") : "照这样走，很可能误车。"}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-2 pt-6">
          {data.after ? (
            <Button onClick={() => setFortified((value) => !value)}>
              {fortified ? (
                <Undo2 size={17} aria-hidden />
              ) : (
                <ShieldCheck size={17} aria-hidden />
              )}
              {fortified ? "看加固前" : "加固这一天"}
            </Button>
          ) : null}
          {link}
        </div>
      </div>
      <div className="grid min-h-[420px] grid-cols-[96px_minmax(0,1fr)_48px] gap-x-3 px-6 pb-8 sm:grid-cols-[150px_minmax(0,1fr)_56px] sm:px-10 lg:min-h-[560px] lg:py-10 lg:pl-0">
        <ol className="grid auto-rows-fr text-right text-[13px] leading-snug text-ink-soft">
          {fan.rows.map((row) => (
            <li key={row.label} className="flex items-center justify-end">
              <span className="line-clamp-2">{row.label}</span>
            </li>
          ))}
        </ol>
        <FanCanvas data={fan} className="size-full" />
        <ol className="tabular grid auto-rows-fr font-display text-lg">
          {fan.rows.map((row) => (
            <li
              key={row.label}
              className={`flex items-center ${row.probability < 0.9 ? "text-clay" : "text-pine"}`}
            >
              {percent(row.probability)}
            </li>
          ))}
        </ol>
      </div>
    </article>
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
    <article className="flex h-full flex-col rounded-2xl border border-line bg-card p-6 sm:p-9">
      <h3 className="font-display text-3xl leading-snug text-ink">计划赶不上变化时</h3>
      <p className="mt-2 text-[15px] text-ink-soft">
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
              className={`flex h-12 items-center justify-center gap-2 rounded-lg border text-[15px] transition-colors ${
                selected
                  ? "border-ink bg-ink text-paper"
                  : "border-line text-ink hover:border-ink-faint"
              }`}
            >
              <Icon size={17} aria-hidden />
              {item.label}
            </button>
          );
        })}
      </div>
      <div
        key={current.key}
        aria-live="polite"
        className="mt-7 grid animate-rise gap-x-8 gap-y-5 sm:grid-cols-[1fr_1.1fr]"
      >
        <div>
          <p className="font-display text-xl leading-snug text-pine">{current.title}</p>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
            {current.detail}
          </p>
          <p className="tabular mt-4 text-[15px] text-ink">预计 {current.finish} 结束</p>
        </div>
        <ol className="space-y-2.5 text-[15px]">
          {current.stops.map((stop, index) => (
            <li key={`${stop.name}${index}`} className="flex items-start gap-2.5">
              <span
                className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${
                  stop.state === "done"
                    ? "bg-pine text-on-pine"
                    : stop.state === "new"
                      ? "bg-sky text-white"
                      : stop.state === "drop"
                        ? "bg-clay-soft text-clay"
                        : "border-2 border-ink-faint"
                }`}
              >
                {stop.state === "done" ? <Check size={13} aria-hidden /> : null}
                {stop.state === "new" ? <Plus size={13} aria-hidden /> : null}
                {stop.state === "drop" ? <X size={13} aria-hidden /> : null}
              </span>
              <span
                className={
                  stop.state === "drop" ? "text-ink-soft line-through" : "text-ink"
                }
              >
                {stop.name}
                {stop.state === "new" ? <span className="text-sky">（新换）</span> : null}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="mt-auto pt-6">{link}</div>
    </article>
  );
}

function ExplorePanel({ queries }: { queries: ShowcaseData["explore"] }) {
  const [active, setActive] = useState(0);
  const current = queries[active];
  const photo = destinationFor(current.cities[0]?.city ?? "")?.photo;
  return (
    <article className="relative flex h-full min-h-[460px] flex-col overflow-hidden rounded-2xl bg-pine-deep p-6 text-white sm:p-9">
      {photo ? (
        <>
          <Image
            key={photo}
            src={photo}
            alt=""
            fill
            sizes="(min-width: 1024px) 40vw, 100vw"
            className="animate-rise object-cover"
          />
          <span className="absolute inset-0 bg-black/45" />
        </>
      ) : null}
      <h3 className="relative font-display text-3xl leading-snug">
        不知道去哪，先说想做什么
      </h3>
      <div className="relative mt-6 flex flex-wrap gap-2" role="group">
        {queries.map((item, index) => (
          <button
            key={item.query}
            type="button"
            aria-pressed={index === active}
            onClick={() => setActive(index)}
            className={`h-10 rounded-lg px-3.5 text-[15px] transition-colors ${
              index === active
                ? "bg-white text-ink"
                : "border border-white/45 bg-black/20 hover:bg-white/20"
            }`}
          >
            {item.query}
          </button>
        ))}
      </div>
      <ul className="relative mt-auto space-y-1 pt-10">
        {current.cities.map((match) => (
          <li key={match.city}>
            <Link
              href={`/explore/${encodeURIComponent(match.city)}`}
              className="group flex items-baseline gap-4 border-t border-white/35 py-3"
            >
              <span className="font-display text-4xl">{match.city}</span>
              <span className="min-w-0 truncate text-[15px] text-white/90">
                {match.reason}
              </span>
              <ArrowRight
                size={18}
                aria-hidden
                className="ml-auto shrink-0 self-center transition-transform group-hover:translate-x-1"
              />
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}

function LedgerPanel({ link }: { link: ReactNode }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-2xl bg-clay-soft p-6 sm:p-9">
      <h3 className="font-display text-3xl leading-snug text-ink">
        小票拍一下，账就记好了
      </h3>
      <p className="mt-2 text-[15px] text-ink-soft">
        认出店名、日期和实付金额，再算好同行人之间谁该给谁。
      </p>
      <div className="mt-8 grid grid-cols-[0.85fr_1fr] items-center gap-5 sm:gap-7">
        <div className="-rotate-3 bg-white px-4 py-5 text-xs leading-relaxed text-ink shadow-float">
          <p className="text-center text-sm font-semibold">湖滨片儿川面馆</p>
          <p className="mt-2 border-t border-dashed border-ink-faint pt-2">
            2026-11-22 12:58
          </p>
          {[
            ["片儿川 ×2", "56.00"],
            ["葱包桧 ×2", "16.00"],
            ["酸梅汤 ×2", "18.00"],
            ["会员优惠", "-6.50"],
          ].map(([name, price]) => (
            <p key={name} className="tabular flex justify-between">
              <span>{name}</span>
              <span>{price}</span>
            </p>
          ))}
          <p className="tabular mt-2 flex justify-between border-t border-dashed border-ink-faint pt-2 text-sm font-semibold">
            <span>实付</span>
            <span>83.50</span>
          </p>
        </div>
        <dl className="space-y-3 text-[15px]">
          {[
            ["金额", "¥83.5"],
            ["类别", "餐饮"],
            ["日期", "第 2 天"],
            ["结算", "旅伴 2 给你 ¥41.75"],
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

function MemoirPanel({ onOpen, busy }: { onOpen: () => void; busy: boolean }) {
  return (
    <article className="relative flex h-full min-h-[480px] flex-col justify-end overflow-hidden rounded-2xl bg-ink p-6 text-white sm:p-9">
      <Image
        src={DESTINATIONS[0].photo}
        alt=""
        fill
        sizes="(min-width: 1024px) 58vw, 100vw"
        className="object-cover"
      />
      <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/10" />
      <div className="relative">
        <h3 className="font-display text-3xl leading-snug sm:text-4xl">
          杭州两日：灵隐与西湖
        </h3>
        <p className="mt-4 max-w-xl text-[17px] leading-loose text-white/95">
          早上从断桥残雪开始，沿湖走到浙江省博物馆。下午走苏堤，到雷峰塔景区，傍晚看了日落，差点没赶上车。
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/35 pt-5">
          <p className="max-w-sm text-[15px] text-white/90">
            放进照片，AI 认出拍在哪一站，连同走过的路写成游记。
          </p>
          <button
            type="button"
            onClick={onOpen}
            disabled={busy}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-white px-4 text-[15px] font-medium text-ink transition-colors hover:bg-paper disabled:opacity-70 sm:ml-auto"
          >
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
            写我的回忆录
          </button>
        </div>
      </div>
    </article>
  );
}

function RunPanel({ run }: { run: ShowcaseData["run"] }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { once: true, amount: 0.3 });
  const spans = [...run.spans].sort((a, b) => a.startMs - b.startMs);
  return (
    <article className="night grid gap-x-12 gap-y-8 rounded-2xl p-6 sm:p-10 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className="flex flex-col">
        <h3 className="font-display text-3xl leading-snug">它怎么想的，全部摊开</h3>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">
          {run.label}，一次真实规划：推理 {run.rounds} 轮，调用工具 {run.toolCalls}{" "}
          次，用时 {Math.round(run.totalMs / 1000)} 秒。
        </p>
        <Link
          href="/lab"
          className="mt-auto inline-flex h-11 items-center gap-1.5 self-start pt-6 text-[15px] font-medium underline decoration-line decoration-2 underline-offset-8 hover:decoration-pine lg:pt-0"
        >
          打开观测台
          <ArrowUpRight size={16} aria-hidden />
        </Link>
      </div>
      <div ref={ref}>
        <div className="space-y-[3px]" aria-hidden>
          {spans.map((span) => (
            <div key={span.id} className="relative h-[5px]">
              <span
                className={`absolute inset-y-0 origin-left rounded-full transition-transform duration-500 ease-out ${!span.ok ? "bg-clay" : span.kind === "llm" ? "bg-ink" : "bg-pine"}`}
                style={{
                  left: `${(span.startMs / run.totalMs) * 100}%`,
                  width: `${Math.max(0.5, (span.durationMs / run.totalMs) * 100)}%`,
                  transform: visible ? "scaleX(1)" : "scaleX(0)",
                  transitionDelay: `${(span.startMs / run.totalMs) * 1400}ms`,
                }}
              />
            </div>
          ))}
        </div>
        <p className="mt-5 flex gap-5 text-xs text-ink-soft">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-ink" />
            模型推理
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-pine" />
            工具执行
          </span>
        </p>
      </div>
    </article>
  );
}

"use client";

import { Check, Copy, Map as MapIcon, Printer, RotateCcw, Share2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, ButtonLink, tabClass } from "@/components/ui";
import { AgentTrace } from "@/features/agent/agent-trace";
import { isRunning, startAgent } from "@/features/agent/agent-client";
import { MapOverlay } from "@/features/map/map-overlay";
import { ShareDialog } from "@/features/share/share-dialog";
import { tripToMarkdown } from "@/lib/format";
import type { Citation } from "@/lib/schema";
import { todayInShanghai } from "@/lib/time";
import { useHydrated } from "@/store/use-hydrated";
import { useStage, useStageSelect } from "@/store/stage";
import { useTrips, type TripRecord } from "@/store/trips";
import { useDesktop } from "@/components/use-desktop";
import { DayChapter } from "./day-chapter";
import { DayGlance } from "./day-glance";
import { PlanningView } from "./planning-view";
import { ReviseDock } from "./revise-dock";
import { SideCard } from "./side-card";
import { TripCover } from "./trip-cover";
import { SwapDialog } from "./swap-dialog";
import { TripOverview } from "./trip-overview";
import { TripTips } from "./trip-tips";
import { useTripEditor } from "./use-trip-editor";

export function TripPage({ id }: { id: string }) {
  const hydrated = useHydrated();
  const record = useTrips((state) => state.records[id]);

  // 新建的行程进入页面后自动启动规划（模块级去重，避免严格模式重复请求）
  useEffect(() => {
    if (hydrated && record && record.run === "idle" && !record.trip && !isRunning(id)) {
      void startAgent(id, { mode: "plan", request: record.request });
    }
  }, [hydrated, record, id]);

  if (!hydrated) {
    return null;
  }
  if (!record) {
    return (
      <>
        <main id="main" className="mx-auto max-w-xl px-5 py-24 text-center">
          <h1 className="font-display text-2xl text-ink sm:text-3xl">找不到这份行程</h1>
          <p className="mt-3 text-ink-soft">
            行程保存在当前浏览器中，可能已被清除或来自其他设备。
          </p>
          <ButtonLink href="/new" className="mt-8">
            重新规划
          </ButtonLink>
        </main>
      </>
    );
  }
  if (!record.trip || record.run === "planning") {
    return (
      <PlanningView
        record={record}
        recovery={
          <>
            <Regenerate record={record} label="重新生成" />
            <ButtonLink href={`/new?from=${record.id}`} variant="ghost">
              修改需求
            </ButtonLink>
          </>
        }
      />
    );
  }
  return <TripBook record={record} />;
}

/** 按原需求重新生成；出发日期已过时，先回到表单改日期 */
function Regenerate({
  record,
  label,
  variant,
}: {
  record: TripRecord;
  label: string;
  variant?: "ghost";
}) {
  const { id, request } = record;
  if (request.startDate < todayInShanghai()) {
    return (
      <ButtonLink href={`/new?from=${id}`} variant={variant}>
        <RotateCcw size={16} aria-hidden />
        改个日期重新生成
      </ButtonLink>
    );
  }
  return (
    <Button
      variant={variant}
      onClick={() => void startAgent(id, { mode: "plan", request })}
    >
      <RotateCcw size={16} aria-hidden />
      {label}
    </Button>
  );
}

function TripBook({ record }: { record: TripRecord }) {
  const trip = record.trip!;
  const { request } = record;
  const activeId = useStage((state) => state.activeId);
  const activeDay = useStage((state) => state.day);
  const desktop = useDesktop();
  const [copied, setCopied] = useState(false);
  const [mapDay, setMapDay] = useState<number | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [swapTarget, setSwapTarget] = useState<{ day: number; index: number } | null>(
    null,
  );
  const editor = useTripEditor(record);
  const swapStop = swapTarget
    ? (trip.days.find((day) => day.day === swapTarget.day)?.stops[swapTarget.index] ??
      null)
    : null;
  const citations = useMemo(
    () => new Map<string, Citation>(trip.citations.map((c) => [c.id, c])),
    [trip],
  );
  const observer = useRef<IntersectionObserver | null>(null);
  /** 点选引发的平滑滚动会经过其他天，在此时刻之前忽略滚动联动 */
  const holdUntil = useRef(0);

  // 滚动联动：当前阅读到哪一天，地图就显示哪一天
  useEffect(() => {
    observer.current?.disconnect();
    observer.current = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting);
        if (visible.length && performance.now() > holdUntil.current) {
          const day = Number((visible[0].target as HTMLElement).dataset.day);
          const stage = useStage.getState();
          if (day !== stage.day) {
            stage.show(day);
          }
        }
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    document
      .querySelectorAll("[data-day]")
      .forEach((node) => observer.current?.observe(node));
    return () => observer.current?.disconnect();
  }, [trip]);

  const focusStop = useCallback((id: string) => {
    const day = Number(id.split("-")[0]);
    if (!day) {
      return;
    }
    holdUntil.current = performance.now() + 1200;
    useStage.getState().show(day, id);
    document
      .getElementById(`stop-${id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const openDay = useCallback((day: number) => {
    holdUntil.current = performance.now() + 1200;
    useStage.getState().show(day);
    document
      .getElementById(day ? `day-${day}` : "overview")
      ?.scrollIntoView({ behavior: "smooth" });
  }, []);
  useStageSelect(focusStop);

  const copy = async () => {
    await navigator.clipboard.writeText(tripToMarkdown(trip, request));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <>
      <main id="main" className="pb-40">
        {editor.error ? (
          <p
            role="alert"
            className="no-print mx-5 mb-4 rounded-md border border-danger/30 bg-card px-4 py-2.5 text-sm text-danger sm:mx-8 lg:mb-12"
          >
            {editor.error}
          </p>
        ) : null}
        <TripCover
          trip={trip}
          request={request}
          actions={
            <>
              <CoverAction onClick={() => setShareOpen(true)}>
                <Share2 size={16} aria-hidden />
                分享
              </CoverAction>
              <CoverAction onClick={() => void copy()} wide>
                {copied ? (
                  <Check size={16} aria-hidden />
                ) : (
                  <Copy size={16} aria-hidden />
                )}
                {copied ? "已复制" : "复制文本"}
              </CoverAction>
              <CoverAction onClick={() => window.print()} wide>
                <Printer size={16} aria-hidden />
                打印 / PDF
              </CoverAction>
            </>
          }
        />

        <nav
          aria-label="章节"
          className="no-print sticky top-0 z-20 mt-6 border-b border-line bg-paper/95 backdrop-blur lg:mt-0"
        >
          <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-5 py-2 sm:px-8">
            <a href="#overview" className={`${tabClass(false)} leading-9`}>
              总览
            </a>
            {trip.days.map((day) => (
              <a
                key={day.day}
                href={`#day-${day.day}`}
                aria-current={activeDay === day.day ? "true" : undefined}
                className={`${tabClass(activeDay === day.day)} leading-9`}
              >
                第 {day.day} 天 · {day.theme}
              </a>
            ))}
            <a href="#tips" className={`${tabClass(false)} leading-9`}>
              贴士与来源
            </a>
          </div>
        </nav>

        <div className="mx-auto mt-8 max-w-7xl gap-x-10 px-5 sm:px-8 lg:mt-10 lg:grid lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="mx-auto w-full min-w-0 max-w-[960px]">
            <div data-day={0}>
              <TripOverview trip={trip} request={request} />
            </div>
            {trip.days.map((day) => (
              <DayChapter
                key={day.day}
                day={day}
                citations={citations}
                activeId={activeId}
                onFocus={focusStop}
                hotel={trip.hotel}
                intercity={trip.intercity}
                totalDays={trip.days.length}
                editor={editor}
                onSwap={(day, index) => setSwapTarget({ day, index })}
                onExpandMap={desktop ? undefined : setMapDay}
              />
            ))}
            <SwapDialog
              stop={swapStop}
              candidates={trip.candidates}
              onClose={() => setSwapTarget(null)}
              onPick={(place) => {
                if (swapTarget) {
                  editor.replace(swapTarget.day, swapTarget.index, place);
                }
                setSwapTarget(null);
              }}
            />

            <section id="tips" className="scroll-mt-24 pt-16">
              <TripTips trip={trip} citations={citations} />

              <details className="no-print mt-10 rounded-lg border border-line bg-card p-4">
                <summary className="cursor-pointer text-sm font-medium text-ink">
                  查看 AI 的完整规划过程
                </summary>
                <div className="mt-4">
                  <AgentTrace trace={record.trace} live={false} compact />
                </div>
              </details>

              <div className="no-print mt-10 flex flex-wrap gap-3">
                <ButtonLink href="/new" variant="secondary">
                  规划新的旅行
                </ButtonLink>
                <Regenerate record={record} label="按原需求重新生成" variant="ghost" />
              </div>
            </section>
          </div>
          {desktop ? (
            <SideCard
              title={activeDay ? `第 ${activeDay} 天` : "全程"}
              onExpand={() => setMapDay(activeDay || 1)}
              className="top-[73px] max-h-[calc(100dvh-97px)]"
            >
              <DayGlance
                trip={trip}
                day={activeDay}
                activeId={activeId}
                onDay={openDay}
                onStop={focusStop}
              />
            </SideCard>
          ) : null}
        </div>
      </main>
      <button
        type="button"
        onClick={() => setMapDay(activeDay || 1)}
        className="no-print fixed bottom-[132px] right-4 z-30 flex h-12 items-center gap-2 rounded-full bg-ink px-4 text-sm font-medium text-paper shadow-float transition-colors hover:bg-pine-deep lg:hidden"
        aria-label={`打开第 ${activeDay || 1} 天全屏地图`}
      >
        <MapIcon size={18} aria-hidden />
        地图
      </button>
      <MapOverlay
        days={trip.days}
        hotel={trip.hotel}
        intercity={trip.intercity}
        day={mapDay}
        onDayChange={setMapDay}
        onClose={() => setMapDay(null)}
        onLocate={(id) => {
          setMapDay(null);
          requestAnimationFrame(() => focusStop(id));
        }}
      />
      <ShareDialog
        open={shareOpen}
        trip={trip}
        request={request}
        onClose={() => setShareOpen(false)}
      />
      <ReviseDock record={record} />
    </>
  );
}

/** 封面上的操作；wide 表示窄屏放不下时省略 */
function CoverAction({
  onClick,
  wide = false,
  children,
}: {
  onClick: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      variant="glass"
      size="sm"
      onClick={onClick}
      className={wide ? "max-sm:hidden" : ""}
    >
      {children}
    </Button>
  );
}

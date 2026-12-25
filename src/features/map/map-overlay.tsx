/**
 * 全屏地图：查看某一天的完整路线，左侧（窄屏在下方）是站点与交通列表，与地图双向联动。
 * 行程页里直接把共用的地图搬进来；分享页没有共用地图，单独加载一张。
 * 使用原生 dialog：Esc 关闭、焦点限制在弹层内、关闭后焦点回到触发按钮。
 */
"use client";

import { BedDouble, TrainFront, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Divider } from "@/components/split";
import { duration, LEG_LABEL, stopLabel } from "@/lib/format";
import type { Day, Hotel, Intercity } from "@/lib/schema";
import { formatDateLabel } from "@/lib/time";
import { useLayout } from "@/store/layout";
import { useStage } from "@/store/stage";
import { stationsForDay } from "./map-data";
import { MapSlot, useMapPlace, type Inset } from "./map-slot";
import { TripMap } from "./trip-map";

const INSET: Inset = [90, 100, 150, 130];

export function MapOverlay({
  days,
  hotel,
  intercity = null,
  day,
  onDayChange,
  onClose,
  onLocate,
}: {
  days: Day[];
  hotel: Hotel | null;
  intercity?: Intercity | null;
  /** 当前查看的天；null 表示关闭 */
  day: number | null;
  /** 不提供时只看这一天 */
  onDayChange?: (day: number) => void;
  onClose: () => void;
  /** 在手册中定位到该站点（会关闭弹层） */
  onLocate?: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useLayout((state) => state.widths.overlay) ?? 380;
  const resize = useLayout((state) => state.resize);
  const shared = useMapPlace((state) => state.hosted);
  const staged = useStage((state) => state.activeId);
  // 选中项与“天”绑定，切换天时自然失效，无需在 effect 中重置
  const [selection, setSelection] = useState<{ day: number | null; id: string | null }>({
    day: null,
    id: null,
  });
  const activeId = shared ? staged : selection.day === day ? selection.id : null;
  const setActiveId = (id: string) =>
    shared
      ? useStage.getState().show(Number(id.split("-")[0]), id)
      : setSelection({ day, id });
  const current = days.find((item) => item.day === day) ?? null;
  const startStation =
    current?.day === 1 && intercity?.outbound ? intercity.arrivalStation : null;
  const endStation =
    current?.day === days.length && intercity?.inbound
      ? intercity.departureStation
      : null;

  useEffect(() => {
    const node = dialog.current;
    if (!node) {
      return;
    }
    if (day !== null && !node.open) {
      node.showModal();
    } else if (day === null && node.open) {
      node.close();
    }
  }, [day]);

  // 打开期间由弹层控制共用地图，关闭后恢复成原来那一天、那一站
  const open = day !== null;
  useEffect(() => {
    if (!open || !shared) {
      return;
    }
    const { day: before, activeId: active, onSelect } = useStage.getState();
    useStage.setState({ onSelect: undefined });
    return () => useStage.setState({ day: before, activeId: active, onSelect });
  }, [open, shared]);
  useEffect(() => {
    if (shared && day !== null && useStage.getState().day !== day) {
      useStage.getState().show(day);
    }
  }, [shared, day]);

  useEffect(() => {
    if (activeId) {
      document
        .getElementById(`overlay-${activeId}`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [activeId]);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label={current ? `第 ${current.day} 天路线地图` : "路线地图"}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-paper p-0 text-ink backdrop:bg-ink/40"
    >
      {current ? (
        <div className="flex h-full flex-col">
          <header className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-6">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-ink-faint">
                第 {current.day} 天 · {formatDateLabel(current.date)}
              </p>
              <h2 className="truncate font-display text-xl">{current.theme}</h2>
            </div>
            {onDayChange ? (
              <div className="flex gap-1" role="group" aria-label="切换天">
                {days.map((item) => (
                  <button
                    key={item.day}
                    type="button"
                    aria-pressed={item.day === current.day}
                    onClick={() => onDayChange(item.day)}
                    className={`size-9 rounded-sm text-sm tabular ${
                      item.day === current.day
                        ? "bg-pine-soft font-medium text-pine-deep"
                        : "text-ink-soft hover:bg-paper-deep"
                    }`}
                  >
                    {item.day}
                  </button>
                ))}
              </div>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭地图"
              className="grid size-9 place-items-center rounded-sm text-ink-soft hover:bg-paper-deep hover:text-ink"
            >
              <X size={20} />
            </button>
          </header>

          <div
            style={{ "--list": `${list}px` } as CSSProperties}
            className="relative grid min-h-0 flex-1 grid-rows-[55%_1fr] lg:grid-cols-[var(--list)_1fr] lg:grid-rows-1"
          >
            <Divider
              label="调整列表与地图的宽度"
              value={list}
              min={280}
              max={640}
              onResize={(value) => resize("overlay", value)}
              onReset={() => resize("overlay", null)}
              style={{ left: list - 8 }}
              className="absolute inset-y-0 z-10 hidden w-4 lg:flex"
            />
            {shared ? (
              <MapSlot inset={INSET} className="h-full lg:order-2" />
            ) : (
              <TripMap
                key={current.day}
                days={[current]}
                hotel={hotel}
                stations={stationsForDay(current.day, days.length, intercity)}
                activeId={activeId}
                onSelect={setActiveId}
                framed={false}
                className="h-full lg:order-2"
              />
            )}
            <ol className="min-h-0 overflow-y-auto border-t border-line bg-card px-3 py-3 lg:order-1 lg:border-t-0">
              {current.startLeg && (startStation || hotel) ? (
                <li className="flex items-center gap-2 px-2 py-2 text-sm text-ink-soft">
                  {startStation ? (
                    <TrainFront size={15} className="text-ink" aria-hidden />
                  ) : (
                    <BedDouble size={15} className="text-sky" aria-hidden />
                  )}
                  从 {startStation?.name ?? hotel?.place.name} 出发 ·{" "}
                  {LEG_LABEL[current.startLeg.mode]} {duration(current.startLeg.minutes)}
                </li>
              ) : null}
              {current.stops.map((stop, index) => {
                const id = `${current.day}-${index}`;
                const leg = index > 0 ? current.legs[index - 1] : null;
                const active = activeId === id;
                return (
                  <li key={id} id={`overlay-${id}`}>
                    {leg ? (
                      <p className="py-1 pl-11 text-xs text-ink-faint">
                        {LEG_LABEL[leg.mode]} · {duration(leg.minutes)}
                      </p>
                    ) : null}
                    <div
                      className={`flex items-start gap-3 rounded-md px-2 py-2 transition-colors ${
                        active ? "bg-pine-soft" : "hover:bg-paper"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveId(id)}
                        aria-pressed={active}
                        className="flex min-w-0 flex-1 items-start gap-3 text-left"
                      >
                        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-pine text-xs font-medium text-on-pine">
                          {index + 1}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs tabular text-ink-faint">
                            {stop.start}–{stop.end} · {stopLabel(stop)}
                          </span>
                          <span className="block truncate font-medium">
                            {stop.place.name}
                          </span>
                        </span>
                      </button>
                      {active && onLocate ? (
                        <button
                          type="button"
                          onClick={() => onLocate(id)}
                          className="shrink-0 rounded-sm px-2 py-1 text-xs text-pine hover:bg-card"
                        >
                          看详情
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
              {current.endLeg && (endStation || hotel) ? (
                <li className="flex items-center gap-2 px-2 py-2 text-sm text-ink-soft">
                  {endStation ? (
                    <TrainFront size={15} className="text-ink" aria-hidden />
                  ) : (
                    <BedDouble size={15} className="text-sky" aria-hidden />
                  )}
                  {LEG_LABEL[current.endLeg.mode]} {duration(current.endLeg.minutes)}{" "}
                  {endStation ? `前往${endStation.name}` : "返回住处"}
                </li>
              ) : null}
            </ol>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

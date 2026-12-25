/**
 * 扔飞镖：墙上的木板钉着一张纸质中国地图，飞镖扎向国土上任意一个随机位置。
 * 镜头一路跟着飞镖：先在镖前倒退，慢动作特写中绕过镖身，再从镖后追着它撞上地图，最后退回能看到整张地图的距离并完全静止。
 */
"use client";

import { ArrowRight, Loader2, RotateCcw, X } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useMotionReduced } from "@/features/home/reveal";
import { PAPER, toPaper, type Point } from "@/lib/china-map";
import { restCamera, shotAt, TIMELINE, type DartPose } from "./flight";
import { drawLanding, type DartResult } from "./landing";
import { drawPaperMap, loadMapFonts } from "./paper-map";
import { createScene } from "./scene";

type Render = NonNullable<ReturnType<typeof createScene>>;
/** 之前扎中的飞镖留在地图上，最多三支 */
const KEEP = 3;

export function DartThrow({
  days,
  onGo,
  onClose,
}: {
  days: number;
  onGo: (city: string) => void;
  onClose: () => void;
}) {
  const reduced = useMotionReduced();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const render = useRef<Render | null>(null);
  const stuck = useRef<DartPose[]>([]);
  const previous = useRef<Point | null>(null);
  /** 三维不可用时，直接展示绘制好的平面地图 */
  const [flat, setFlat] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [result, setResult] = useState<DartResult | null>(null);
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    const node = dialog.current;
    // 全屏期间收起页面滚动条
    const root = document.documentElement;
    root.style.overflow = "hidden";
    root.style.scrollbarGutter = "auto";
    node?.showModal();
    return () => {
      node?.close();
      root.style.overflow = "";
      root.style.scrollbarGutter = "";
    };
  }, []);

  const throwDart = useCallback(async () => {
    setLanded(false);
    setResult(null);
    setResult(await drawLanding());
  }, []);

  useEffect(() => {
    let disposed = false;
    void loadMapFonts().then(() => {
      if (disposed || !canvas.current) {
        return;
      }
      const map = drawPaperMap();
      render.current = createScene(canvas.current, map);
      if (render.current) {
        // 落点还在查询时，先把墙上的地图显示出来
        const { clientWidth, clientHeight } = canvas.current;
        render.current(shotAt(0, [0, 0], clientWidth / clientHeight), [0, 0], []);
      } else {
        setFlat(map.toDataURL("image/jpeg", 0.85));
      }
      setReady(true);
      void throwDart();
    });
    return () => {
      disposed = true;
    };
  }, [throwDart]);

  useEffect(() => {
    const node = canvas.current;
    if (!ready || !result || !node) {
      return;
    }
    const target = toPaper(result.location);
    const draw = render.current;
    const from = previous.current;
    const earlier = [...stuck.current];
    let elapsed = 0;
    let frame = 0;
    const paint = () => {
      const aspect = node.clientWidth / node.clientHeight;
      const shot = shotAt(
        elapsed,
        target,
        aspect,
        from ? restCamera(from, aspect) : null,
      );
      draw?.(shot, target, [...earlier, shot.dart]);
      return shot;
    };
    const finish = () => {
      elapsed = TIMELINE.settled;
      stuck.current = [...earlier, paint().dart].slice(-KEEP);
      previous.current = target;
      setLanded(true);
    };
    const startedAt = performance.now();
    const tick = (now: number) => {
      elapsed = Math.max(0, now - startedAt);
      if (reduced || !draw || elapsed >= TIMELINE.settled) {
        // 停稳后不再逐帧绘制
        finish();
        return;
      }
      paint();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const resize = new ResizeObserver(() => paint());
    resize.observe(node);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [ready, result, reduced]);

  const near = result?.nearest;
  const spot = result ? toPaper(result.location) : null;
  return (
    <dialog
      ref={dialog}
      aria-label="扔飞镖选目的地"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-[#e9e4da] text-ink"
    >
      <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden />
      {flat ? (
        <div className="absolute inset-0 grid place-items-center p-6" aria-hidden>
          <div className="relative max-h-full w-full max-w-4xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={flat} alt="" className="w-full shadow-float" />
            {spot && landed ? (
              <span
                className="absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-clay"
                style={{
                  left: `${(spot[0] / PAPER.width + 0.5) * 100}%`,
                  top: `${(0.5 - spot[1] / PAPER.height) * 100}%`,
                }}
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {!ready ? (
        <p className="absolute inset-0 grid place-items-center">
          <Loader2
            size={22}
            className="animate-spin text-ink-soft"
            aria-label="正在准备"
          />
        </p>
      ) : null}

      <Button
        variant="secondary"
        size="sm"
        onClick={onClose}
        className="absolute right-5 top-5"
      >
        <X size={16} aria-hidden />
        退出
      </Button>

      {landed && result && near ? (
        <div className="absolute inset-x-4 bottom-4 animate-rise rounded-lg bg-card p-5 shadow-float sm:inset-x-auto sm:bottom-auto sm:left-10 sm:top-1/2 sm:w-[340px] sm:-translate-y-1/2 sm:p-7">
          <div aria-live="polite">
            <p className="text-sm text-ink-soft">飞镖落在</p>
            <p
              data-testid="picked-city"
              className="mt-1 font-display text-2xl text-ink sm:text-3xl"
            >
              {result.title}
            </p>
            <p className="mt-1 text-sm text-ink-soft">{result.detail}</p>
            <p className="tabular text-sm text-ink-faint">
              东经 {result.location[0].toFixed(2)}°，北纬 {result.location[1].toFixed(2)}°
            </p>
          </div>
          <div className="mt-5 grid gap-2">
            <Button onClick={() => onGo(result.city)}>
              去{result.city.replace(/市$/u, "")}，玩 {days} 天
              <ArrowRight size={17} aria-hidden />
            </Button>
            <Button variant="secondary" onClick={() => void throwDart()}>
              <RotateCcw size={16} aria-hidden />
              再扔一次
            </Button>
          </div>
          {near.kilometers > 0 && near.destination.city !== result.city ? (
            <button
              type="button"
              onClick={() => onGo(near.destination.city)}
              className="mt-3 flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-paper-deep"
            >
              <span className="relative size-14 shrink-0 overflow-hidden rounded-sm">
                <Image
                  src={near.destination.photo}
                  alt=""
                  fill
                  sizes="56px"
                  className="object-cover"
                />
              </span>
              <span className="min-w-0 text-sm">
                <span className="block font-medium text-ink">
                  或者去{near.destination.city}
                </span>
                <span className="block text-ink-soft">
                  直线 {near.kilometers} 公里，离这里最近的热门目的地
                </span>
              </span>
            </button>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}

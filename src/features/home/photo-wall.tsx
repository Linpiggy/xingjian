/**
 * 首屏的环形照片墙：观者站在圆柱内侧，照片沿弧面环绕。
 * 自动缓慢转动，可拖动并带惯性；尺寸全部用 em，随容器字号整体缩放。
 */
"use client";

import Image from "next/image";
import { useEffect, useRef, type PointerEvent } from "react";
import { DESTINATIONS, galleryOf } from "@/lib/destinations";
import { useMotionReduced } from "./reveal";

/** 每张：城市与图集序号，0 为封面。相邻照片错开色调与题材 */
const FRAMES: [string, number][] = [
  ["桂林", 0],
  ["北京", 0],
  ["大理", 0],
  ["成都", 1],
  ["拉萨", 0],
  ["厦门", 0],
  ["苏州", 0],
  ["敦煌", 0],
  ["上海", 2],
  ["三亚", 0],
  ["重庆", 0],
  ["黄山", 0],
  ["广州", 3],
  ["青岛", 0],
  ["西安", 0],
  ["杭州", 3],
  ["丽江", 0],
  ["南京", 0],
  ["哈尔滨", 0],
  ["北京", 2],
  ["泉州", 0],
  ["张家界", 0],
  ["喀什", 0],
  ["杭州", 2],
];
const STEP = 360 / FRAMES.length;
/** 每秒自转角度 */
const DRIFT = 2.4;
/** 打开页面时先快速转过，再慢慢停稳 */
const OPENING = 95;

export function PhotoWall({
  selected,
  onPick,
}: {
  selected: string;
  onPick: (city: string) => void;
}) {
  const reduced = useMotionReduced();
  const ring = useRef<HTMLUListElement>(null);
  const state = useRef({ angle: 0, speed: OPENING, held: false, x: 0, moved: 0 });

  useEffect(() => {
    const node = ring.current;
    if (!node) {
      return;
    }
    const cards = [...node.children] as HTMLElement[];
    if (reduced) {
      state.current.speed = 0;
    }
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const motion = state.current;
      const elapsed = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!motion.held) {
        const rest = reduced ? 0 : DRIFT;
        motion.speed += (rest - motion.speed) * Math.min(1, elapsed * 1.8);
        motion.angle += motion.speed * elapsed;
      }
      node.style.transform = `translateZ(70em) rotateY(${motion.angle}deg)`;
      cards.forEach((card, index) => {
        const facing = (((index * STEP + motion.angle) % 360) + 540) % 360;
        card.style.visibility = Math.abs(facing - 180) < 80 ? "visible" : "hidden";
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduced]);

  const move = (event: PointerEvent) => {
    const motion = state.current;
    if (!motion.held) {
      return;
    }
    const delta = event.clientX - motion.x;
    motion.x = event.clientX;
    motion.moved += Math.abs(delta);
    motion.angle += delta * 0.07;
    motion.speed = Math.max(-90, Math.min(90, delta * 4));
    if (motion.moved > 6) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };
  const release = () => {
    state.current.held = false;
  };

  return (
    <div
      className="absolute inset-0 cursor-grab touch-pan-y select-none overflow-hidden text-[6.4px] active:cursor-grabbing sm:text-[8.5px] lg:text-[min(1.34vh,0.8vw)]"
      style={{ perspective: "90em", perspectiveOrigin: "50% 46%" }}
      onPointerDown={(event) => {
        Object.assign(state.current, { held: true, x: event.clientX, moved: 0 });
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
    >
      <ul
        ref={ring}
        aria-label="目的地照片，可左右拖动"
        className="absolute left-1/2 top-1/2 size-0 [transform-style:preserve-3d]"
      >
        {FRAMES.map(([city, index], order) => {
          const item = DESTINATIONS.find((entry) => entry.city === city);
          const extra = index ? galleryOf(city)[index - 1] : undefined;
          if (!item) {
            return null;
          }
          return (
            <li
              key={`${city}${index}`}
              className="absolute -left-[11em] -top-[17.5em] h-[35em] w-[22em]"
              style={{ transform: `rotateY(${order * STEP}deg) translateZ(-90em)` }}
            >
              <button
                type="button"
                aria-pressed={selected === city}
                aria-label={extra ? `${city}，${extra.caption}` : city}
                onClick={() => {
                  if (state.current.moved <= 6) {
                    onPick(city);
                  }
                }}
                className={`group relative block size-full overflow-hidden rounded-[1.4em] bg-paper-deep text-left transition-[translate] duration-500 hover:-translate-y-[1.2em] ${selected === city ? "outline-[0.5em] outline-offset-[0.4em] outline-pine" : ""}`}
              >
                <Image
                  src={extra?.src ?? item.photo}
                  alt=""
                  fill
                  draggable={false}
                  loading="eager"
                  sizes="(min-width: 1024px) 420px, 220px"
                  className="object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-[1.4em] pb-[1.1em] pt-[5em] text-white">
                  <span className="block font-display text-[2.1em] leading-tight">
                    {extra?.caption ?? city}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * 扔飞镖：全屏播放一段实时 3D 镜头。从太空俯瞰全国，跟随飞镖俯冲穿过云层，
 * 扎进卫星影像里的那座城市。地图不可用时以该地照片代替影像；减弱动效时直接给结果。
 */
"use client";

import { Loader2, RotateCcw, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useMotionReduced } from "@/features/home/reveal";
import { loadSdk, type AMapMap } from "@/features/map/trip-map";
import {
  drawDestination,
  galleryOf,
  MOODS,
  QUICK_CITIES,
  type Destination,
  type Mood,
} from "@/lib/destinations";
import { createDartRenderer } from "./dart-model";
import { createEffects } from "./effects";
import { PRELOAD, shotAt, TIMELINE } from "./flight";

export function DartThrow({
  days,
  onGo,
  onClose,
}: {
  days: number;
  onGo: (city: string) => void;
  onClose: () => void;
}) {
  const key = process.env.NEXT_PUBLIC_AMAP_JS_KEY;
  const reduced = useMotionReduced();
  const dialog = useRef<HTMLDialogElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const spaceView = useRef<HTMLDivElement>(null);
  const groundView = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const dartCanvas = useRef<HTMLCanvasElement>(null);
  const effectCanvas = useRef<HTMLCanvasElement>(null);
  const maps = useRef<{ space: AMapMap; ground: AMapMap } | null>(null);
  const recent = useRef<string[]>([]);
  const [scene, setScene] = useState<"loading" | "map" | "photo">(
    key ? "loading" : "photo",
  );
  const [mood, setMood] = useState<Mood | null>(null);
  const [target, setTarget] = useState<Destination | null>(null);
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

  // 两台镜头：太空俯瞰与落地近景，后者在瞄准时提前载入。十秒内没有就绪则改用照片
  useEffect(() => {
    if (!key || !spaceView.current || !groundView.current) {
      return;
    }
    let disposed = false;
    const instances: AMapMap[] = [];
    const giveUp = setTimeout(() => setScene("photo"), 10_000);
    loadSdk(key)
      .then((sdk) => {
        if (disposed || !spaceView.current || !groundView.current) {
          return;
        }
        const { zoom, center } = shotAt(0, [104, 34]);
        const create = (container: HTMLElement) => {
          const instance = new sdk.Map(container, {
            viewMode: "3D",
            zoom,
            center,
            zooms: [3, 18],
            layers: [new sdk.TileLayer.Satellite()],
            dragEnable: false,
            keyboardEnable: false,
            doubleClickZoom: false,
            jogEnable: false,
            showLabel: false,
            skyColor: "#8fb4d6",
          });
          instances.push(instance);
          return instance;
        };
        const space = create(spaceView.current);
        const ground = create(groundView.current);
        space.on("complete", () => {
          if (!disposed && !maps.current) {
            clearTimeout(giveUp);
            maps.current = { space, ground };
            setScene("map");
          }
        });
      })
      .catch(() => {
        clearTimeout(giveUp);
        if (!disposed) {
          setScene("photo");
        }
      });
    return () => {
      disposed = true;
      clearTimeout(giveUp);
      maps.current = null;
      for (const instance of instances) {
        try {
          instance.destroy();
        } catch {
          // ignore
        }
      }
    };
  }, [key]);

  const throwDart = useCallback((range: Mood | null) => {
    const next = drawDestination(range, recent.current);
    recent.current = [...recent.current, next.city].slice(-12);
    setLanded(false);
    setTarget(next);
  }, []);

  // 就绪后立即出手
  useEffect(() => {
    if (scene === "loading") {
      return;
    }
    const timer = setTimeout(() => throwDart(null), 60);
    return () => clearTimeout(timer);
  }, [scene, throwDart]);

  useEffect(() => {
    if (!target) {
      return;
    }
    if (reduced) {
      const timer = setTimeout(() => setLanded(true), 0);
      return () => clearTimeout(timer);
    }
    const renderer = dartCanvas.current ? createDartRenderer(dartCanvas.current) : null;
    const paint = effectCanvas.current ? createEffects(effectCanvas.current) : null;
    const views = maps.current;
    // 瞄准期间在看不见的落地镜头里依次停留，让影像提前载入
    const arrival = shotAt(TIMELINE.impact, target.location);
    const preload = PRELOAD.map((zoom, index) =>
      setTimeout(() => {
        views?.ground.setPitch(arrival.pitch, true);
        views?.ground.setRotation(arrival.rotation, true);
        views?.ground.setZoomAndCenter(zoom, target.location, true);
      }, index * 850),
    );
    const startedAt = performance.now();
    let frame = 0;
    let done = false;
    const tick = (now: number) => {
      const ms = Math.max(0, now - startedAt);
      const shot = shotAt(ms, target.location);
      if (views) {
        const instance = views[shot.camera];
        instance.setZoomAndCenter(shot.zoom, shot.center, true);
        instance.setPitch(shot.pitch, true);
        instance.setRotation(shot.rotation, true);
        if (groundView.current) {
          groundView.current.style.opacity = shot.camera === "ground" ? "1" : "0";
        }
      } else if (picture.current) {
        const scale = 1.05 + Math.max(0, 1 - ms / TIMELINE.impact) ** 2 * 1.6;
        picture.current.style.transform = `scale(${scale})`;
      }
      renderer?.draw(shot.dart);
      paint?.(shot, ms);
      if (world.current) {
        const power = shot.since === null ? 0 : Math.exp(-shot.since / 170) * 22;
        world.current.style.transform = power
          ? `translate(${Math.sin(ms / 13) * power}px, ${Math.cos(ms / 17) * power}px)`
          : "";
      }
      if (!done && ms >= TIMELINE.settled) {
        done = true;
        setLanded(true);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      preload.forEach(clearTimeout);
    };
  }, [target, reduced]);

  const photos = target
    ? [target.photo, ...galleryOf(target.city).map((photo) => photo.src)].slice(0, 3)
    : [];

  return (
    <dialog
      ref={dialog}
      aria-label="扔飞镖选目的地"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-ink text-white"
    >
      <div ref={world} className="absolute -inset-6">
        <div className="absolute inset-0" aria-hidden>
          <div ref={spaceView} className="h-full w-full" />
        </div>
        <div className="absolute inset-0" aria-hidden>
          <div ref={groundView} className="h-full w-full opacity-0" />
        </div>
        {scene === "photo" && target ? (
          <div ref={picture} className="absolute inset-0">
            <Image
              src={target.photo}
              alt=""
              fill
              sizes="100vw"
              className="object-cover"
            />
          </div>
        ) : null}
        <canvas ref={effectCanvas} className="absolute inset-0 size-full" aria-hidden />
        <canvas ref={dartCanvas} className="absolute inset-0 size-full" aria-hidden />
      </div>

      {!target ? (
        <p className="absolute inset-0 grid place-items-center bg-ink">
          <Loader2 size={22} className="animate-spin" aria-label="正在准备" />
        </p>
      ) : null}

      <button
        type="button"
        onClick={onClose}
        className="absolute right-5 top-5 inline-flex h-10 items-center gap-1.5 rounded-lg bg-black/35 px-3 text-sm hover:bg-black/55"
      >
        <X size={16} aria-hidden />
        退出
      </button>

      {landed && target ? (
        <div className="absolute inset-x-0 bottom-0 animate-rise bg-gradient-to-t from-black/75 via-black/40 to-transparent px-5 pb-10 pt-32 sm:px-10">
          <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-x-12 gap-y-6">
            <div aria-live="polite">
              <p className="text-sm">飞镖落在</p>
              <p
                data-testid="picked-city"
                className="font-display text-5xl sm:text-[4.5rem] sm:leading-tight"
              >
                {target.city}
              </p>
              <p className="text-lg">{target.tagline}</p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button onClick={() => onGo(target.city)} className="h-12 px-6 text-base">
                  就去这里，玩 {days} 天
                </Button>
                <button
                  type="button"
                  onClick={() => throwDart(mood)}
                  className="inline-flex h-12 items-center gap-2 rounded-lg bg-white px-5 font-medium text-ink hover:bg-paper-deep"
                >
                  <RotateCcw size={16} aria-hidden />
                  再扔一次
                </button>
                {QUICK_CITIES.includes(target.city) ? (
                  <Link
                    href={`/explore/${encodeURIComponent(target.city)}`}
                    className="px-2 underline underline-offset-4"
                  >
                    先看看怎么玩
                  </Link>
                ) : null}
              </div>
              <div
                role="group"
                aria-label="下一次的范围"
                className="mt-4 flex flex-wrap items-center gap-1 text-sm"
              >
                <span className="mr-1">下一次只落在</span>
                {[null, ...MOODS].map((value) => (
                  <button
                    key={value ?? "all"}
                    type="button"
                    aria-pressed={mood === value}
                    onClick={() => setMood(value)}
                    className={`h-9 rounded-lg px-2.5 ${mood === value ? "bg-white/25 font-medium" : "hover:bg-white/15"}`}
                  >
                    {value ?? "不限"}
                  </button>
                ))}
              </div>
            </div>
            <ul className="hidden gap-3 lg:flex">
              {photos.map((src) => (
                <li
                  key={src}
                  className="relative h-40 w-56 overflow-hidden rounded-xl border-2 border-white shadow-float"
                >
                  <Image src={src} alt="" fill sizes="224px" className="object-cover" />
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

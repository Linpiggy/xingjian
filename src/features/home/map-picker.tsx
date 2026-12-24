/** 地图选点：点城市或任意位置，识别后带着城市去规划 */
"use client";

import { ArrowRight, Loader2, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { destinationFor, QUICK_CITIES } from "@/lib/destinations";
import type { Coordinate } from "@/lib/schema";
import { HeroMap, type Picked } from "./hero-map";

export function MapPicker() {
  const lookup = useRef(0);
  const [picked, setPicked] = useState<Picked | null>(null);
  /** 图钉所在城市的查询状态；对象为失败原因 */
  const [pin, setPin] = useState<"idle" | "loading" | { message: string }>("idle");

  const pickCity = useCallback((name: string) => {
    const found = destinationFor(name);
    if (found) {
      lookup.current += 1;
      setPin("idle");
      setPicked({ city: found.city, location: found.location, via: "city" });
    }
  }, []);

  const dropPin = useCallback(async (location: Coordinate) => {
    const ticket = ++lookup.current;
    setPicked({ city: "", location, via: "pin" });
    setPin("loading");
    let message = "没能识别这个位置，请稍后再试";
    try {
      const response = await fetch("/api/locate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location }),
      });
      const body = (await response.json()) as { city?: string; message?: string };
      if (ticket !== lookup.current) {
        return;
      }
      if (response.ok && body.city) {
        setPin("idle");
        setPicked({ city: body.city, location, via: "pin" });
        return;
      }
      message = body.message ?? message;
    } catch {
      // 网络异常使用默认提示
    }
    if (ticket === lookup.current) {
      setPin({ message });
    }
  }, []);

  const destination = destinationFor(picked?.city ?? "");
  return (
    <div className="relative h-[480px] overflow-hidden rounded-2xl border border-line lg:h-[620px]">
      <HeroMap
        picked={picked}
        onCity={pickCity}
        onPin={(location) => void dropPin(location)}
      />
      {picked ? (
        <div
          key={`${picked.via}${picked.location}`}
          aria-live="polite"
          className="absolute right-4 top-4 w-[220px] animate-rise overflow-hidden rounded-xl bg-card shadow-float sm:w-[260px]"
        >
          {destination ? (
            <span className="relative block h-28 sm:h-36">
              <Image
                src={destination.photo}
                alt={`${destination.city}风光`}
                fill
                sizes="260px"
                className="object-cover"
              />
            </span>
          ) : null}
          <button
            type="button"
            aria-label="关闭"
            onClick={() => {
              lookup.current += 1;
              setPicked(null);
              setPin("idle");
            }}
            className="absolute right-2 top-2 grid size-8 place-items-center rounded-lg bg-card/90 text-ink-soft hover:text-ink"
          >
            <X size={16} aria-hidden />
          </button>
          <div className="p-4">
            {pin === "loading" ? (
              <p className="flex h-8 items-center gap-2 text-sm text-ink-soft">
                <Loader2 size={15} className="animate-spin" aria-hidden />
                正在看这是哪里
              </p>
            ) : pin !== "idle" ? (
              <p role="alert" className="pr-8 text-sm text-ink">
                {pin.message}
              </p>
            ) : (
              <>
                {picked.via === "pin" ? (
                  <p className="text-xs text-ink-soft">图钉落在，可以拖动它</p>
                ) : null}
                <p data-testid="map-city" className="font-display text-2xl text-ink">
                  {picked.city}
                </p>
                {destination ? (
                  <p className="text-sm text-ink-soft">{destination.tagline}</p>
                ) : null}
                <Link
                  href={`/new?city=${encodeURIComponent(picked.city)}`}
                  className="mt-3 flex h-10 items-center justify-center gap-1.5 rounded-lg bg-pine px-3 text-sm font-medium text-on-pine hover:bg-pine-deep"
                >
                  规划这里
                  <ArrowRight size={15} aria-hidden />
                </Link>
                {destination && QUICK_CITIES.includes(destination.city) ? (
                  <Link
                    href={`/explore/${encodeURIComponent(destination.city)}`}
                    className="mt-2 block text-center text-sm text-pine underline-offset-4 hover:underline"
                  >
                    先看看怎么玩
                  </Link>
                ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

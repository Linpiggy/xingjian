/** 首屏：左侧一句话与快速规划，右侧地图可以点选、拖动图钉或扔飞镖决定去哪 */
"use client";

import { ArrowRight, Loader2, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui";
import { defaultRequest } from "@/features/planner/default-request";
import {
  destinationFor,
  drawDestination,
  MOODS,
  QUICK_CITIES,
  type Mood,
} from "@/lib/destinations";
import { tripRequestSchema, type Coordinate, type Traveler } from "@/lib/schema";
import { useTrips } from "@/store/trips";
import { DART_SVG } from "./dart";
import { HeroMap, type HeroMapHandle, type Picked } from "./hero-map";

const COMPANIONS: { value: Traveler; label: string; travelers: number }[] = [
  { value: "couple", label: "两人同行", travelers: 2 },
  { value: "solo", label: "独自一人", travelers: 1 },
  { value: "friends", label: "三五好友", travelers: 4 },
  { value: "family", label: "带孩子", travelers: 3 },
  { value: "elderly", label: "带长辈", travelers: 3 },
];

export function Hero() {
  const router = useRouter();
  const createTrip = useTrips((state) => state.create);
  const cityInput = useRef<HTMLInputElement>(null);
  const map = useRef<HeroMapHandle>(null);
  const recent = useRef<string[]>([]);
  const lookup = useRef(0);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [city, setCity] = useState("");
  const [days, setDays] = useState(3);
  const [companion, setCompanion] = useState<Traveler>("couple");
  const [mood, setMood] = useState<Mood | null>(null);
  const [throwing, setThrowing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 图钉所在城市的查询状态；字符串为失败原因 */
  const [pin, setPin] = useState<"idle" | "loading" | { message: string }>("idle");
  const people = COMPANIONS.find((item) => item.value === companion)?.travelers ?? 2;

  const choose = useCallback((next: Picked) => {
    lookup.current += 1;
    setPin("idle");
    setPicked(next);
    setCity(next.city);
    setError(null);
  }, []);

  const pickCity = useCallback(
    (name: string) => {
      const found = destinationFor(name);
      if (found) {
        choose({ city: found.city, location: found.location, via: "city" });
      }
    },
    [choose],
  );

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
        setCity(body.city);
        setError(null);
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

  const throwDart = async () => {
    lookup.current += 1;
    setThrowing(true);
    setPicked(null);
    setPin("idle");
    const target = drawDestination(mood, recent.current);
    recent.current = [...recent.current, target.city].slice(-12);
    await map.current?.throwAt(target.location);
    choose({ city: target.city, location: target.location, via: "dart" });
    setThrowing(false);
  };

  const generate = (name: string) => {
    const parsed = tripRequestSchema.safeParse({
      ...defaultRequest(),
      city: name,
      days,
      travelerType: companion,
      travelers: people,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "请填写目的地");
      cityInput.current?.focus();
      return;
    }
    router.push(`/plan/${createTrip(parsed.data)}`);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    generate(city);
  };

  const field =
    "mt-1 h-12 w-full rounded-lg border border-line bg-card px-3.5 text-base text-ink placeholder:text-ink-faint focus:border-pine focus:outline-none";
  const destination = destinationFor(picked?.city ?? "");
  const detail = new URLSearchParams({
    city,
    days: String(days),
    with: companion,
    people: String(people),
  });

  return (
    <div className="flex flex-col lg:h-dvh lg:max-h-[960px] lg:min-h-[640px]">
      <SiteHeader />
      <section
        aria-label="开始规划"
        className="mx-auto grid w-full max-w-7xl flex-1 gap-x-14 gap-y-8 px-5 pb-8 sm:px-8 lg:min-h-0 lg:grid-cols-[360px_minmax(0,1fr)]"
      >
        <div className="flex flex-col justify-center pt-4 lg:pb-10 lg:pt-0">
          <h1 className="font-display text-3xl text-ink sm:text-4xl">
            说出想去的地方，
            <br />
            功课交给 AI 来做
          </h1>
          <p className="mt-4 text-ink-soft">
            查资料、排路线、预演风险，路上有变化帮你重排，回来还能记账、写游记。
          </p>
          <form
            onSubmit={submit}
            noValidate
            aria-label="快速规划"
            className="mt-8 grid grid-cols-2 gap-x-3 gap-y-4"
          >
            <label className="col-span-2 text-sm text-ink-soft">
              去哪座城市
              <input
                ref={cityInput}
                value={city}
                maxLength={30}
                autoComplete="off"
                placeholder="输入城市，或在地图上点一下"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "hero-error" : undefined}
                onChange={(event) => {
                  setCity(event.target.value);
                  setError(null);
                }}
                className={field}
              />
              {error ? (
                <span id="hero-error" role="alert" className="mt-1.5 block text-danger">
                  {error}
                </span>
              ) : null}
            </label>
            <label className="text-sm text-ink-soft">
              玩几天
              <select
                value={days}
                onChange={(event) => setDays(Number(event.target.value))}
                className={field}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                  <option key={value} value={value}>
                    {value} 天
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm text-ink-soft">
              和谁去
              <select
                value={companion}
                onChange={(event) => setCompanion(event.target.value as Traveler)}
                className={field}
              >
                {COMPANIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" className="col-span-2 h-12 text-base">
              直接生成
              <ArrowRight size={18} aria-hidden />
            </Button>
          </form>
          <p className="mt-3 flex justify-between gap-4 text-sm text-ink-soft">
            默认明天出发
            <Link
              href={`/new?${detail}`}
              className="text-pine underline-offset-4 hover:underline"
            >
              填写更多要求
            </Link>
          </p>
        </div>

        <div className="relative h-[520px] overflow-hidden rounded-2xl border border-line lg:h-auto">
          <HeroMap
            ref={map}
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
                    <p className="text-xs text-ink-soft">
                      {picked.via === "dart"
                        ? "飞镖落在"
                        : picked.via === "pin"
                          ? "图钉落在，可以拖动它"
                          : "想去"}
                    </p>
                    <p
                      data-testid="picked-city"
                      className="font-display text-2xl text-ink"
                    >
                      {picked.city}
                    </p>
                    {destination ? (
                      <p className="text-sm text-ink-soft">{destination.tagline}</p>
                    ) : null}
                    <Button
                      size="sm"
                      className="mt-3 w-full"
                      onClick={() => generate(picked.city)}
                    >
                      就去这里，玩 {days} 天
                    </Button>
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

          <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-card/95 p-2 pl-4 shadow-lift backdrop-blur sm:inset-x-4 sm:bottom-7">
            <p className="mr-auto text-sm text-ink">没想好去哪？让飞镖决定</p>
            <div role="group" aria-label="飞镖范围" className="flex gap-0.5">
              {[null, ...MOODS].map((value) => (
                <button
                  key={value ?? "all"}
                  type="button"
                  aria-pressed={mood === value}
                  onClick={() => setMood(value)}
                  className={`h-9 rounded-lg px-2.5 text-sm transition-colors ${
                    mood === value
                      ? "bg-pine-soft font-medium text-pine-deep"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {value ?? "不限"}
                </button>
              ))}
            </div>
            <Button onClick={() => void throwDart()} disabled={throwing}>
              <span
                className="block size-5 [&_svg]:size-5"
                dangerouslySetInnerHTML={{ __html: DART_SVG }}
              />
              {picked?.via === "dart" ? "再扔一次" : "扔飞镖"}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

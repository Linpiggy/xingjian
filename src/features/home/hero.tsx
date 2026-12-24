/** 首屏：环形照片墙 + 居中的一句话与快速规划；飞镖是输入栏里的一个小入口 */
"use client";

import { ArrowRight, Target } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui";
import { defaultRequest } from "@/features/planner/default-request";
import { tripRequestSchema, type Traveler } from "@/lib/schema";
import { useTrips } from "@/store/trips";
import { PhotoWall } from "./photo-wall";

const DartThrow = dynamic(
  () => import("@/features/dart/dart-throw").then((module) => module.DartThrow),
  { ssr: false },
);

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
  const [city, setCity] = useState("");
  const [days, setDays] = useState(3);
  const [companion, setCompanion] = useState<Traveler>("couple");
  const [error, setError] = useState<string | null>(null);
  const [throwing, setThrowing] = useState(false);
  const people = COMPANIONS.find((item) => item.value === companion)?.travelers ?? 2;

  const pick = useCallback((name: string) => {
    setCity(name);
    setError(null);
  }, []);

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
    "h-7 w-full bg-transparent text-base text-ink outline-none placeholder:text-ink-faint";
  const cell = "rounded-xl px-4 py-2 text-xs text-ink-soft focus-within:bg-paper-deep";
  const detail = new URLSearchParams({
    city,
    days: String(days),
    with: companion,
    people: String(people),
  });

  return (
    <div className="flex min-h-dvh flex-col overflow-hidden">
      <SiteHeader />
      <section aria-label="开始规划" className="flex flex-1 flex-col">
        <div className="mx-auto w-full max-w-4xl px-5 pt-6 text-center sm:px-8 lg:pt-[3vh]">
          <h1 className="font-display text-4xl text-ink sm:text-5xl">
            <span className="inline-block">说出想去的地方，</span>
            <span className="inline-block">功课交给 AI 来做</span>
          </h1>
          <form
            onSubmit={submit}
            noValidate
            aria-label="快速规划"
            className="mt-7 grid grid-cols-2 gap-1 rounded-2xl border border-line bg-card p-2 text-left shadow-float sm:grid-cols-[1.4fr_0.8fr_1fr_auto]"
          >
            <label className={`${cell} col-span-2 sm:col-span-1`}>
              去哪座城市
              <input
                ref={cityInput}
                value={city}
                maxLength={30}
                autoComplete="off"
                placeholder="输入，或点一张照片"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "hero-error" : undefined}
                onChange={(event) => pick(event.target.value)}
                className={field}
              />
            </label>
            <label className={cell}>
              玩几天
              <select
                value={days}
                onChange={(event) => setDays(Number(event.target.value))}
                className={`${field} -ml-1`}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                  <option key={value} value={value}>
                    {value} 天
                  </option>
                ))}
              </select>
            </label>
            <label className={cell}>
              和谁去
              <select
                value={companion}
                onChange={(event) => setCompanion(event.target.value as Traveler)}
                className={`${field} -ml-1`}
              >
                {COMPANIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="submit"
              className="col-span-2 h-14 rounded-xl px-7 text-base sm:col-span-1 sm:h-full"
            >
              直接生成
              <ArrowRight size={18} aria-hidden />
            </Button>
          </form>
          <div className="mt-3 flex min-h-9 flex-wrap items-center justify-center gap-x-6 text-sm">
            {error ? (
              <p id="hero-error" role="alert" className="text-danger">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => setThrowing(true)}
              className="inline-flex h-9 items-center gap-1.5 text-pine underline-offset-4 hover:underline"
            >
              <Target size={16} aria-hidden />
              随便去哪，扔个飞镖
            </button>
            <Link
              href={`/new?${detail}`}
              className="text-ink-soft underline-offset-4 hover:text-ink hover:underline"
            >
              填写更多要求
            </Link>
          </div>
        </div>
        <div className="relative mt-2 min-h-[320px] flex-1">
          <PhotoWall selected={city} onPick={pick} />
        </div>
      </section>
      {throwing ? (
        <DartThrow days={days} onGo={generate} onClose={() => setThrowing(false)} />
      ) : null}
    </div>
  );
}

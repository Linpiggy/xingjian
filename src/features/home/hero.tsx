/**
 * 首屏：全幅目的地照片，右侧城市名可切换；照片以擦除方式过渡，并自动轮换，
 * 用户一旦操作或按下暂停就停止。下方可以直接填城市开始规划。
 */
"use client";

import { ArrowRight, Loader2, Pause, Play } from "lucide-react";
import { AnimatePresence, motion, useScroll, useTransform } from "motion/react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { SiteHeader } from "@/components/site-header";
import { defaultRequest } from "@/features/planner/default-request";
import { useOpenSample } from "@/features/trip/use-open-sample";
import { DESTINATIONS } from "@/lib/destinations";
import { tripRequestSchema, type Traveler } from "@/lib/schema";
import { useTrips } from "@/store/trips";
import { useMotionReduced } from "./reveal";

const EASE = [0.22, 1, 0.36, 1] as const;
const LINES = ["说出想去的地方，", "功课交给 AI 来做"];
const INTERVAL = 6500;
/** 首屏从夜色中的上海开始，其余城市按原顺序轮换 */
const FIRST = Math.max(
  0,
  DESTINATIONS.findIndex((item) => item.city === "上海"),
);

const MODULES = [
  { view: "", label: "旅行手册", note: "每一站几点到" },
  { view: "/preview", label: "行程预演", note: "先走 1000 遍" },
  { view: "/live", label: "旅途模式", note: "突发马上重排" },
  { view: "/ledger", label: "旅行账本", note: "拍小票记账" },
  { view: "/memoir", label: "回忆录", note: "照片写成游记" },
  { view: "/lab", label: "观测台", note: "看 Agent 怎么想" },
];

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
  const reduced = useMotionReduced();
  const section = useRef<HTMLElement>(null);
  const cityInput = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(FIRST);
  const [playing, setPlaying] = useState(true);
  const [city, setCity] = useState("");
  const [days, setDays] = useState(3);
  const [companion, setCompanion] = useState<Traveler>("couple");
  const [error, setError] = useState<string | null>(null);
  const { open, loading, error: sampleError } = useOpenSample();
  const rotating = playing && !reduced;
  const slide = DESTINATIONS[active];

  const { scrollYProgress } = useScroll({
    target: section,
    offset: ["start start", "end start"],
  });
  const drift = useTransform(scrollYProgress, [0, 1], ["0%", reduced ? "0%" : "14%"]);

  useEffect(() => {
    if (!rotating) {
      return;
    }
    const timer = setInterval(() => {
      if (!document.hidden) {
        setActive((index) => (index + 1) % DESTINATIONS.length);
      }
    }, INTERVAL);
    return () => clearInterval(timer);
  }, [rotating]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = tripRequestSchema.safeParse({
      ...defaultRequest(),
      city,
      days,
      travelerType: companion,
      travelers: COMPANIONS.find((item) => item.value === companion)?.travelers ?? 2,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "请填写目的地");
      cityInput.current?.focus();
      return;
    }
    router.push(`/plan/${createTrip(parsed.data)}`);
  };

  const field =
    "h-12 w-full bg-transparent text-[17px] text-ink outline-none placeholder:text-ink-faint";
  const cell = "rounded-lg px-4 pt-2.5 focus-within:bg-paper-deep/60";

  return (
    <section
      ref={section}
      className="relative flex min-h-dvh flex-col overflow-hidden bg-ink text-white"
    >
      <SiteHeader overlay />
      <motion.div style={{ y: drift }} className="absolute inset-0" aria-hidden>
        <AnimatePresence initial={false}>
          <motion.div
            key={slide.city}
            className="absolute inset-0"
            initial={reduced ? { opacity: 0 } : { clipPath: "inset(0 0 0 100%)" }}
            animate={reduced ? { opacity: 1 } : { clipPath: "inset(0 0 0 0%)" }}
            // 旧照片留在下层，直到新照片完全盖住
            exit={{ opacity: 0.99 }}
            transition={{ duration: reduced ? 0 : 1.2, ease: EASE }}
          >
            <Image
              src={slide.photo}
              alt=""
              fill
              priority={active === FIRST}
              quality={75}
              sizes="100vw"
              className="object-cover"
            />
          </motion.div>
        </AnimatePresence>
      </motion.div>
      <div
        className="absolute inset-0 bg-[linear-gradient(to_right,rgb(0_0_0/0.5),transparent_65%),linear-gradient(to_bottom,rgb(0_0_0/0.5),rgb(0_0_0/0.12)_26%,rgb(0_0_0/0.35)_55%,rgb(0_0_0/0.85))]"
        aria-hidden
      />

      <div className="relative mx-auto flex w-full max-w-7xl flex-1 flex-col justify-end px-5 pb-8 pt-28 sm:px-8 sm:pb-10">
        <div className="grid grid-cols-1 items-end gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <h1 className="font-display text-[clamp(2.5rem,6.6vw,6.25rem)] leading-[1.12]">
              {LINES.map((line, index) => (
                <span key={line} className="block overflow-hidden whitespace-nowrap">
                  <motion.span
                    className="block"
                    initial={{ y: "105%" }}
                    animate={{ y: 0 }}
                    transition={
                      reduced
                        ? { duration: 0 }
                        : { duration: 1, delay: 0.1 + index * 0.12, ease: EASE }
                    }
                  >
                    {line}
                  </motion.span>
                </span>
              ))}
            </h1>
            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-white/95">
              行间会查资料、排路线、预演风险，路上遇到变化帮你重排，回来还能记账、写游记。
            </p>
          </div>

          <div className="flex min-w-0 items-end gap-4 lg:flex-col lg:items-end">
            <ul className="flex min-w-0 items-baseline overflow-x-auto [scrollbar-width:none] lg:flex-col lg:items-end lg:gap-0">
              {DESTINATIONS.map((item, index) => (
                <li key={item.city}>
                  <button
                    type="button"
                    aria-label={`背景换成${item.city}`}
                    aria-pressed={index === active}
                    onClick={() => {
                      setActive(index);
                      setPlaying(false);
                      setCity(item.city);
                      setError(null);
                    }}
                    className={`flex items-baseline gap-3 whitespace-nowrap px-1.5 py-1 sm:px-2 font-display transition-all duration-500 ${
                      index === active
                        ? "text-2xl text-white sm:text-3xl lg:text-4xl"
                        : "text-base text-white/80 sm:text-xl hover:text-white"
                    }`}
                  >
                    {index === active ? (
                      <span className="hidden font-sans text-sm font-normal text-white/90 lg:inline">
                        {item.tagline}
                      </span>
                    ) : null}
                    {item.city}
                  </button>
                </li>
              ))}
            </ul>
            {reduced ? null : (
              <button
                type="button"
                aria-label={playing ? "暂停轮换背景" : "继续轮换背景"}
                onClick={() => setPlaying((value) => !value)}
                className="grid size-9 shrink-0 place-items-center rounded-full border border-white/50 text-white transition-colors hover:bg-white/20"
              >
                {playing ? (
                  <Pause size={14} aria-hidden />
                ) : (
                  <Play size={14} aria-hidden />
                )}
              </button>
            )}
          </div>
        </div>

        <form
          onSubmit={submit}
          noValidate
          aria-label="快速规划"
          className="mt-8 grid gap-1 rounded-2xl bg-card p-2 text-ink shadow-float sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_auto] lg:items-center"
        >
          <label className={cell}>
            <span className="block text-xs text-ink-soft">去哪座城市</span>
            <input
              ref={cityInput}
              value={city}
              maxLength={30}
              autoComplete="off"
              placeholder="例如：杭州"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "hero-error" : undefined}
              onFocus={() => setPlaying(false)}
              onChange={(event) => {
                setCity(event.target.value);
                setError(null);
              }}
              className={field}
            />
          </label>
          <label className={cell}>
            <span className="block text-xs text-ink-soft">玩几天</span>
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
            <span className="block text-xs text-ink-soft">和谁去</span>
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
          <button
            type="submit"
            className="inline-flex h-16 items-center justify-center gap-2 rounded-xl bg-pine px-8 text-[17px] font-medium text-on-pine transition-colors hover:bg-pine-deep"
          >
            直接生成
            <ArrowRight size={19} aria-hidden />
          </button>
        </form>
        <div className="mt-3 flex min-h-6 flex-wrap items-center justify-between gap-x-6 text-sm text-white/90">
          {error ? (
            <p id="hero-error" role="alert" className="font-medium text-white">
              {error}
            </p>
          ) : (
            <p>默认明天出发，生成后随时能改。</p>
          )}
          <a href="#planner" className="underline underline-offset-4 hover:text-white">
            填写更详细的要求
          </a>
        </div>

        <div
          role="group"
          aria-label="用示例行程体验各项功能"
          className="mt-6 hidden grid-cols-6 border-t border-white/35 md:grid"
        >
          {MODULES.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={loading !== null}
              onClick={() => void open("hangzhou", item.view)}
              className="group border-l border-white/25 px-4 pt-4 text-left first:border-l-0 first:pl-0"
            >
              <span className="flex items-center gap-1.5 text-[17px] font-medium underline-offset-4 group-hover:underline">
                {item.label}
                {loading === `hangzhou${item.view}` ? (
                  <Loader2 size={15} className="animate-spin" aria-hidden />
                ) : null}
              </span>
              <span className="mt-0.5 block text-sm text-white/85">{item.note}</span>
            </button>
          ))}
        </div>
        {sampleError ? (
          <p role="alert" className="mt-3 text-sm">
            {sampleError}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/**
 * “Agent 怎么做功课”：左侧点选 5 个步骤，右侧舞台演示这一步在做什么，
 * 进入视野后自动依次播放，用户点选后停止；窄屏舞台在上、步骤在下。
 */
"use client";

import {
  AlertTriangle,
  BookOpenText,
  Check,
  CloudRain,
  CloudSun,
  MapPinned,
  Route,
  ShieldCheck,
  Sun,
} from "lucide-react";
import {
  animate,
  AnimatePresence,
  motion,
  useInView,
  useMotionValue,
  type MotionValue,
} from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useMotionReduced } from "./reveal";

const STEPS = [
  {
    icon: BookOpenText,
    title: "检索知识",
    text: "先查目的地知识库：怎么分区游、哪里要预约、吃什么、要避开什么。用到的条目会在手册里标明来源。",
  },
  {
    icon: MapPinned,
    title: "查询真实地点",
    text: "用高德地图搜索景点、顺路餐厅和往返高铁车次，评分、营业时间、招牌菜、实景图、车次票价都是实时数据，不会凭空编出一个地点。",
  },
  {
    icon: CloudSun,
    title: "看天气",
    text: "查询行程日期的天气预报。哪天下雨，就把户外项目往后挪，换上博物馆或茶馆。",
  },
  {
    icon: Route,
    title: "排路线与时间",
    text: "按地理位置把景点分到每一天，少走回头路；再用真实的步行、公交、打车耗时排出每一站几点到。",
  },
  {
    icon: ShieldCheck,
    title: "校验与修正",
    text: "服务端逐条检查：地点是不是真的、三餐齐不齐、到了会不会已经闭馆、能不能赶上返程车；门票还可以联网对照官方来源。发现问题就退回给 Agent 自己改。",
  },
];

const PINS = [
  { name: "灵隐寺", x: 14, y: 42, time: "09:30" },
  { name: "楼外楼", x: 48, y: 30, time: "12:20" },
  { name: "断桥残雪", x: 66, y: 22, time: "14:00" },
  { name: "雷峰塔", x: 56, y: 70, time: "16:30" },
  { name: "河坊街", x: 84, y: 62, time: "18:30" },
];

function MapBase({ children }: { children?: React.ReactNode }) {
  return (
    <div className="relative size-full overflow-hidden rounded-2xl bg-paper-deep/60">
      <svg
        className="absolute inset-0 size-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden
      >
        <defs>
          <pattern id="grid" width="8" height="8" patternUnits="userSpaceOnUse">
            <path
              d="M8 0H0V8"
              fill="none"
              stroke="var(--color-line)"
              strokeWidth="0.15"
            />
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#grid)" />
        <ellipse cx="55" cy="48" rx="20" ry="17" fill="var(--color-sky-soft)" />
      </svg>
      <span className="absolute left-[50%] top-[45%] text-xs text-sky/70">西湖</span>
      {children}
    </div>
  );
}

function Pins({ withTime = false }: { withTime?: boolean }) {
  return (
    <>
      {PINS.map((pin, index) => (
        <motion.div
          key={pin.name}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
          initial={{ opacity: 0, scale: 0.4, y: -12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{
            delay: 0.1 + index * 0.12,
            type: "spring",
            stiffness: 380,
            damping: 22,
          }}
        >
          <span
            className={`grid size-7 place-items-center rounded-full text-xs font-medium text-white shadow-lift ring-2 ring-card ${
              index === 1 || index === 4 ? "bg-clay" : "bg-pine"
            }`}
          >
            {index + 1}
          </span>
          <span className="absolute left-1/2 top-8 -translate-x-1/2 whitespace-nowrap rounded bg-card/95 px-1.5 py-0.5 text-xs text-ink shadow-lift">
            {withTime ? (
              <b className="mr-1 font-medium tabular text-pine">{pin.time}</b>
            ) : null}
            {pin.name}
          </span>
        </motion.div>
      ))}
    </>
  );
}

function Stage({
  step,
  routeProgress,
}: {
  step: number;
  routeProgress: MotionValue<number>;
}) {
  if (step === 0) {
    const docs = [
      ["灵隐寺与飞来峰游览要点", "进入灵隐寺需先购买飞来峰景区门票，再另购香花券……", 92],
      [
        "杭州：西湖片区怎么分区游",
        "环湖一圈约 15 公里，不建议一天走完，可按片区安排……",
        71,
      ],
      ["杭帮菜与街头小吃", "口味清淡偏甜，代表菜有西湖醋鱼、龙井虾仁……", 48],
    ] as const;
    return (
      <div className="flex size-full flex-col justify-center gap-2 p-4 sm:gap-3 sm:p-10">
        <div className="mb-1 self-start rounded-full border border-line bg-card px-3 py-1 text-xs text-ink-soft sm:mb-2 sm:px-4 sm:py-1.5 sm:text-sm">
          检索 · <span className="text-ink">灵隐寺 门票 怎么玩</span> · 杭州
        </div>
        {docs.map(([title, excerpt, score], index) => (
          <motion.div
            key={title}
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{
              delay: 0.1 + index * 0.12,
              duration: 0.6,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="rounded-xl border border-line bg-card p-3 shadow-lift sm:p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-ink">{title}</span>
              <span className="tabular text-xs text-ink-faint">相关度 {score}</span>
            </div>
            <p className="mt-1 truncate text-sm text-ink-soft">{excerpt}</p>
            <div className="mt-3 h-1 rounded-full bg-paper-deep">
              <motion.div
                className="h-full rounded-full bg-pine"
                initial={{ width: 0 }}
                animate={{ width: `${score}%` }}
                transition={{ delay: 0.3 + index * 0.12, duration: 0.8 }}
              />
            </div>
          </motion.div>
        ))}
      </div>
    );
  }
  if (step === 1) {
    return (
      <MapBase>
        <Pins />
      </MapBase>
    );
  }
  if (step === 2) {
    const days = [
      { label: "周六", icon: CloudSun, text: "多云", temp: "12–19°", note: "" },
      {
        label: "周日",
        icon: CloudRain,
        text: "小雨",
        temp: "11–15°",
        note: "户外后移，换博物馆",
      },
      { label: "周一", icon: Sun, text: "晴", temp: "10–18°", note: "" },
    ];
    return (
      <div className="grid size-full grid-cols-3 content-center gap-2 p-4 sm:gap-3 sm:p-10">
        {days.map((day, index) => (
          <motion.div
            key={day.label}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + index * 0.12, duration: 0.6 }}
            className={`rounded-2xl border bg-card p-3 text-center shadow-lift sm:p-5 ${day.note ? "border-sky" : "border-line"}`}
          >
            <p className="text-sm text-ink-faint">{day.label}</p>
            <day.icon
              className={`mx-auto my-2 size-6 sm:my-3 sm:size-8 ${day.note ? "text-sky" : "text-amber"}`}
              aria-hidden
            />
            <p className="font-medium text-ink">{day.text}</p>
            <p className="tabular text-sm text-ink-soft">{day.temp}</p>
            {day.note ? (
              <p className="mt-2 rounded-md bg-sky-soft px-1.5 py-1 text-xs leading-snug text-sky sm:mt-3 sm:text-xs">
                {day.note}
              </p>
            ) : null}
          </motion.div>
        ))}
      </div>
    );
  }
  if (step === 3) {
    const path = PINS.map((pin, index) => `${index ? "L" : "M"} ${pin.x} ${pin.y}`).join(
      " ",
    );
    return (
      <MapBase>
        <svg
          className="absolute inset-0 size-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden
        >
          <motion.path
            d={path}
            fill="none"
            stroke="var(--color-pine)"
            strokeWidth="0.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ pathLength: routeProgress }}
          />
        </svg>
        <Pins withTime />
      </MapBase>
    );
  }
  const checks = [
    { ok: true, text: "12 个地点都来自高德检索结果" },
    { ok: true, text: "每天都安排了午餐和晚餐" },
    { ok: false, text: "雷峰塔 18:40 到达时已闭园", fix: "已与晚餐对调，16:30 先上塔" },
    { ok: true, text: "最后一站在返程前 1.5 小时结束" },
  ];
  return (
    <div className="flex size-full flex-col justify-center gap-2 p-4 sm:gap-3 sm:p-10">
      {checks.map((item, index) => (
        <motion.div
          key={item.text}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 + index * 0.15, duration: 0.5 }}
          className="flex items-start gap-3 rounded-xl border border-line bg-card px-3 py-2 text-sm shadow-lift sm:px-4 sm:py-3 sm:text-base"
        >
          {item.ok ? (
            <Check size={18} className="mt-0.5 shrink-0 text-pine" aria-hidden />
          ) : (
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber" aria-hidden />
          )}
          <div>
            <p className={item.ok ? "text-ink" : "text-ink-faint line-through"}>
              {item.text}
            </p>
            {item.fix ? (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.9 }}
                className="mt-0.5 text-sm text-pine"
              >
                Agent 自行修正：{item.fix}
              </motion.p>
            ) : null}
          </div>
        </motion.div>
      ))}
    </div>
  );
}

export function AgentStory() {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { amount: 0.4 });
  const reduced = useMotionReduced();
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(true);
  const route = useMotionValue(1);

  useEffect(() => {
    if (!visible || !auto || reduced) {
      return;
    }
    const timer = setTimeout(() => setStep((value) => (value + 1) % STEPS.length), 4500);
    return () => clearTimeout(timer);
  }, [visible, auto, reduced, step]);

  useEffect(() => {
    if (step !== 3 || reduced) {
      return;
    }
    route.set(0);
    const controls = animate(route, 1, { duration: 2, delay: 0.5, ease: "easeInOut" });
    return () => controls.stop();
  }, [step, reduced, route]);

  return (
    <section
      id="how"
      aria-labelledby="how-title"
      className="mx-auto max-w-7xl px-5 pt-20 sm:px-8 lg:pt-28"
    >
      <h2 id="how-title" className="font-display text-3xl text-ink sm:text-4xl">
        生成一本手册，它要做五件事
      </h2>
      <div
        ref={ref}
        className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-14"
      >
        <ol className="order-2 lg:order-1">
          {STEPS.map((item, index) => {
            const active = index === step;
            return (
              <li key={item.title} className="border-b border-line first:border-t">
                <button
                  type="button"
                  aria-expanded={active}
                  onClick={() => {
                    setStep(index);
                    setAuto(false);
                  }}
                  className={`flex w-full items-center gap-3 py-4 text-left text-lg transition-colors ${active ? "font-medium text-ink" : "text-ink-soft hover:text-ink"}`}
                >
                  <item.icon
                    size={19}
                    className={active ? "text-pine" : "text-ink-faint"}
                    aria-hidden
                  />
                  {item.title}
                </button>
                <motion.div
                  initial={false}
                  animate={{ height: active ? "auto" : 0, opacity: active ? 1 : 0 }}
                  transition={{ duration: reduced ? 0 : 0.3 }}
                  className="overflow-hidden"
                  aria-hidden={!active}
                >
                  <p className="pb-5 pl-8 text-sm text-ink-soft">{item.text}</p>
                </motion.div>
              </li>
            );
          })}
        </ol>
        <div className="relative order-1 aspect-[5/6] self-start overflow-hidden rounded-2xl border border-line bg-card sm:aspect-[5/4] lg:order-2">
          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              className="absolute inset-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduced ? 0 : 0.25 }}
            >
              <Stage step={step} routeProgress={route} />
            </motion.div>
          </AnimatePresence>
          <span className="absolute bottom-3 right-4 text-xs text-ink-faint">
            界面示意
          </span>
        </div>
      </div>
    </section>
  );
}

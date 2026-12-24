/**
 * 旅途模式：跟着行程走。到站、离站由用户确认；遇到突发情况时先给出几套方案与预计后果，
 * 选定后由服务端用真实路线重排剩余站点，已走完的部分保持不变。
 * 不在行程日期内时使用演示时钟，方便提前熟悉。
 */
"use client";

import {
  Armchair,
  Check,
  Clock,
  CloudRain,
  DoorClosed,
  Loader2,
  Navigation,
  RotateCcw,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PlacePhoto } from "@/components/place-photo";
import { Button } from "@/components/ui";
import { requestReschedule } from "@/features/trip/reschedule-client";
import { TripGate } from "@/features/trip/trip-gate";
import {
  INCIDENT_TEXT,
  planRemedies,
  shiftClock,
  type Incident,
  type Remedy,
} from "@/lib/contingency";
import type { Leg, Stop, Trip } from "@/lib/schema";
import { toClock, todayInShanghai, toMinutes } from "@/lib/time";
import { useStage } from "@/store/stage";
import { useTrips, type Journey, type TripRecord } from "@/store/trips";

const INCIDENTS: { key: Incident; icon: LucideIcon }[] = [
  { key: "late", icon: Clock },
  { key: "rain", icon: CloudRain },
  { key: "closed", icon: DoorClosed },
  { key: "tired", icon: Armchair },
];

const LATE_CHOICES = [30, 60, 90];

function shanghaiClock(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
}

/** 高德官方 URI：手机上会唤起高德地图导航 */
function navigationUrl(stop: Stop, leg: Leg | null): string {
  const mode = leg?.mode === "walking" ? "walk" : leg?.mode === "transit" ? "bus" : "car";
  const target = `${stop.place.location.join(",")},${stop.place.name}`;
  return `https://uri.amap.com/navigation?to=${encodeURIComponent(target)}&mode=${mode}&coordinate=gaode&callnative=1`;
}

export function LivePage({ id }: { id: string }) {
  return <TripGate id={id}>{(record) => <Live record={record} />}</TripGate>;
}

interface Change {
  title: string;
  before: { name: string; start: string }[];
  after: { name: string; start: string }[];
}

function Live({ record }: { record: TripRecord & { trip: Trip } }) {
  const { id, trip, request } = record;
  const setJourney = useTrips((state) => state.setJourney);
  const commitEdit = useTrips((state) => state.commitEdit);
  const undo = useTrips((state) => state.undo);

  const today = todayInShanghai();
  const todayDay = trip.days.find((day) => day.date === today);
  const journey: Journey = record.journey ?? {
    day: todayDay?.day ?? 1,
    doneCount: 0,
    phase: "heading",
    log: [],
  };
  const day = trip.days.find((item) => item.day === journey.day) ?? trip.days[0];
  const real = day.date === today;
  const doneCount = Math.min(journey.doneCount, day.stops.length);

  const [realClock, setRealClock] = useState(shanghaiClock);
  const [demoClock, setDemoClock] = useState(() =>
    doneCount > 0
      ? day.stops[doneCount - 1].end
      : shiftClock(day.stops[0].start, -(day.startLeg?.minutes ?? 15)),
  );
  const [incident, setIncident] = useState<Incident | null>(null);
  const [lateBy, setLateBy] = useState(30);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [change, setChange] = useState<Change | null>(null);

  useEffect(() => {
    if (!real) {
      return;
    }
    const timer = setInterval(() => setRealClock(shanghaiClock()), 15_000);
    return () => clearInterval(timer);
  }, [real]);

  const stopIndex = Math.min(doneCount, day.stops.length - 1);
  useEffect(() => {
    useStage.getState().show(day.day, `${day.day}-${stopIndex}`);
  }, [day.day, stopIndex]);

  const clock = real ? realClock : demoClock;
  const now = toMinutes(clock) ?? 0;
  const finished = doneCount >= day.stops.length;
  const current = finished ? null : day.stops[doneCount];
  const leg = doneCount === 0 ? day.startLeg : (day.legs[doneCount - 1] ?? null);
  const atStop = journey.phase === "at";
  // 停在某一站时，这一站视为已经开始，不再参与重排
  const lockedCount = doneCount + (atStop ? 1 : 0);
  const restStart =
    atStop && current ? toClock(Math.max(now, toMinutes(current.end) ?? now)) : clock;
  const effectiveNow = incident === "late" ? shiftClock(restStart, lateBy) : restStart;

  const remedies = useMemo(
    () =>
      incident
        ? planRemedies({
            incident,
            trip,
            request,
            day,
            doneCount: lockedCount,
            now: effectiveNow,
          })
        : [],
    [incident, trip, request, day, lockedCount, effectiveNow],
  );

  const save = (patch: Partial<Journey>, text?: string) =>
    setJourney(id, {
      ...journey,
      ...patch,
      log: text ? [...journey.log, { at: clock, text }] : journey.log,
    });

  const jumpTo = (target: string) => {
    if (!real && (toMinutes(target) ?? 0) > now) {
      setDemoClock(target);
    }
  };

  const arrive = () => {
    if (!current) {
      return;
    }
    jumpTo(current.start);
    save({ phase: "at" }, `到达 ${current.place.name}`);
    setIncident(null);
  };
  const leave = () => {
    if (!current) {
      return;
    }
    jumpTo(current.end);
    save({ doneCount: doneCount + 1, phase: "heading" }, `离开 ${current.place.name}`);
    setIncident(null);
    setChange(null);
  };
  const switchDay = (next: number) => {
    const target = trip.days.find((item) => item.day === next);
    if (!target) {
      return;
    }
    setDemoClock(shiftClock(target.stops[0].start, -(target.startLeg?.minutes ?? 15)));
    setIncident(null);
    setChange(null);
    setJourney(id, { day: next, doneCount: 0, phase: "heading", log: journey.log });
  };

  const apply = async (remedy: Remedy) => {
    if (!incident) {
      return;
    }
    setBusy(remedy.id);
    setError(null);
    try {
      const label = `第 ${day.day} 天${INCIDENT_TEXT[incident]}：${remedy.title}`;
      const next = await requestReschedule({
        request,
        trip,
        day: day.day,
        stops: remedy.stops,
        label: label.slice(0, 80),
        resume: { doneCount: lockedCount, now: effectiveNow },
      });
      const brief = (stops: Stop[]) =>
        stops
          .slice(lockedCount)
          .map((stop) => ({ name: stop.place.name, start: stop.start }));
      const updated = next.days.find((item) => item.day === day.day);
      setChange({
        title: remedy.title,
        before: brief(day.stops),
        after: brief(updated?.stops ?? []),
      });
      commitEdit(id, next);
      save({}, label);
      if (!real && incident === "late") {
        setDemoClock(effectiveNow);
      }
      setIncident(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "重新安排失败，请重试");
    } finally {
      setBusy(null);
    }
  };

  const countdown = current
    ? (toMinutes(atStop ? current.end : current.start) ?? now) - now
    : 0;

  return (
    <>
      <main id="main" className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 sm:flex-nowrap">
          <div>
            <h1 className="font-display text-2xl text-ink sm:text-3xl">
              <span className="inline-block">{request.city}</span>{" "}
              <span className="inline-block">{day.theme}</span>
            </h1>
            <div className="mt-3 flex gap-1.5" role="group" aria-label="选择天数">
              {trip.days.map((item) => (
                <button
                  key={item.day}
                  type="button"
                  aria-pressed={item.day === day.day}
                  onClick={() => switchDay(item.day)}
                  className={`h-9 rounded-lg px-3 text-sm ${
                    item.day === day.day
                      ? "bg-pine text-on-pine"
                      : "text-ink-soft hover:bg-paper-deep"
                  }`}
                >
                  第 {item.day} 天
                </button>
              ))}
            </div>
          </div>
          <div className="shrink-0 sm:text-right">
            <p className="tabular font-display text-4xl text-ink" data-testid="clock">
              {clock}
            </p>
            <p className="text-xs text-ink-soft">
              {real ? "北京时间" : "演示时钟，今天不在行程日期内"}
            </p>
          </div>
        </div>
        {real ? null : (
          <input
            type="range"
            aria-label="拨动演示时钟"
            aria-valuetext={clock}
            min={360}
            max={1439}
            step={5}
            value={now}
            onChange={(event) => setDemoClock(toClock(Number(event.target.value)))}
            className="mt-3 w-full accent-pine"
          />
        )}

        <div className="mt-6 grid gap-8 ">
          <div className="min-w-0 space-y-6">
            {current ? (
              <section
                aria-label="当前站点"
                className="overflow-hidden rounded-2xl border border-line bg-card"
              >
                {current.place.photos[0] ? (
                  <PlacePhoto
                    src={current.place.photos[0]}
                    alt={current.place.name}
                    className="h-52 w-full object-cover sm:h-64"
                  />
                ) : null}
                <div className="p-5 sm:p-6">
                  <p className="text-sm text-ink-soft">
                    {atStop ? "你在这里" : "正在前往"}
                  </p>
                  <h2 className="mt-1 font-display text-2xl text-ink sm:text-3xl">
                    {current.place.name}
                  </h2>
                  <p
                    className={`mt-2 text-base ${countdown < 0 ? "text-clay" : "text-pine"}`}
                  >
                    {atStop
                      ? countdown >= 0
                        ? `还可以待 ${countdown} 分钟，${current.end} 出发`
                        : `比计划多待了 ${-countdown} 分钟`
                      : countdown >= 0
                        ? `${current.start} 到，还有 ${countdown} 分钟`
                        : `已比计划晚 ${-countdown} 分钟`}
                  </p>
                  {!atStop && leg ? (
                    <p className="mt-1 text-sm text-ink-soft">{leg.summary}</p>
                  ) : null}
                  {atStop && current.tips.length ? (
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-soft">
                      {current.tips.map((tip) => (
                        <li key={tip}>{tip}</li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="mt-5 flex flex-wrap gap-2">
                    {atStop ? (
                      <Button onClick={leave}>
                        <Check size={17} aria-hidden />
                        玩好了，去下一站
                      </Button>
                    ) : (
                      <>
                        <Button onClick={arrive}>
                          <Check size={17} aria-hidden />
                          我到了
                        </Button>
                        <a
                          href={navigationUrl(current, leg)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-card px-4 text-sm font-medium text-ink hover:border-ink-faint"
                        >
                          <Navigation size={17} aria-hidden />
                          导航
                        </a>
                      </>
                    )}
                  </div>
                </div>
              </section>
            ) : (
              <section className="rounded-2xl border border-line bg-card p-6">
                <h2 className="font-display text-2xl text-ink">今天走完了</h2>
                <p className="mt-2 text-ink-soft">
                  {day.endLeg ? `返回：${day.endLeg.summary}` : "好好休息，明天继续。"}
                </p>
                {trip.days.some((item) => item.day === day.day + 1) ? (
                  <Button className="mt-4" onClick={() => switchDay(day.day + 1)}>
                    开始第 {day.day + 1} 天
                  </Button>
                ) : null}
              </section>
            )}

            {lockedCount < day.stops.length ? (
              <section aria-label="突发情况">
                <h2 className="font-display text-xl text-ink">计划赶不上变化？</h2>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {INCIDENTS.map(({ key, icon: Icon }) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={incident === key}
                      disabled={busy !== null}
                      onClick={() => {
                        setIncident(incident === key ? null : key);
                        setChange(null);
                        setError(null);
                      }}
                      className={`flex h-12 items-center justify-center gap-2 rounded-lg border text-sm transition-colors ${
                        incident === key
                          ? "border-clay bg-clay-soft text-clay"
                          : "border-line bg-card text-ink hover:border-ink-faint"
                      }`}
                    >
                      <Icon size={17} aria-hidden />
                      {INCIDENT_TEXT[key]}
                    </button>
                  ))}
                </div>
                {incident === "late" ? (
                  <div
                    className="mt-3 flex items-center gap-2 text-sm"
                    role="group"
                    aria-label="耽误多久"
                  >
                    <span className="text-ink-soft">大约耽误</span>
                    {LATE_CHOICES.map((minutes) => (
                      <button
                        key={minutes}
                        type="button"
                        aria-pressed={lateBy === minutes}
                        onClick={() => setLateBy(minutes)}
                        className={`h-9 rounded-lg px-3 ${lateBy === minutes ? "bg-pine text-on-pine" : "bg-paper-deep text-ink-soft"}`}
                      >
                        {minutes} 分钟
                      </button>
                    ))}
                  </div>
                ) : null}
                {incident ? (
                  <ul className="mt-4 divide-y divide-line-soft rounded-xl border border-line bg-card">
                    {remedies.map((remedy, index) => (
                      <li
                        key={remedy.id}
                        className="flex flex-wrap items-center justify-between gap-3 p-4"
                      >
                        <div className="min-w-0 flex-1 basis-64">
                          <p className="font-medium text-ink">
                            {remedy.title}
                            {index === 0 &&
                            remedies.length > 1 &&
                            remedy.conflicts.length < remedies[1].conflicts.length ? (
                              <span className="ml-2 text-xs font-normal text-pine">
                                冲突最少
                              </span>
                            ) : null}
                          </p>
                          <p className="text-sm text-ink-soft">{remedy.detail}</p>
                          <p
                            className={`text-sm ${remedy.conflicts.length ? "text-clay" : "text-pine"}`}
                          >
                            预计 {remedy.finish} 结束
                            {remedy.conflicts.length
                              ? `，${remedy.conflicts[0]}`
                              : "，没有冲突"}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant={index === 0 ? "primary" : "secondary"}
                          disabled={busy !== null}
                          onClick={() => void apply(remedy)}
                          aria-label={`就这么办：${remedy.title}`}
                        >
                          {busy === remedy.id ? (
                            <Loader2 size={15} className="animate-spin" aria-hidden />
                          ) : null}
                          就这么办
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {error ? (
                  <p role="alert" className="mt-3 text-sm text-danger">
                    {error}
                  </p>
                ) : null}
              </section>
            ) : null}

            {change ? (
              <section
                aria-label="改动对比"
                className="rounded-xl border border-pine/30 bg-pine-soft/50 p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-medium text-pine-deep">已改好：{change.title}</h2>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      undo(id);
                      setChange(null);
                    }}
                  >
                    <Undo2 size={15} aria-hidden />
                    撤销
                  </Button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-4 text-sm">
                  <StopList title="原来" items={change.before} other={change.after} />
                  <StopList title="现在" items={change.after} other={change.before} />
                </div>
              </section>
            ) : null}
          </div>

          <aside>
            <h2 className="font-display text-xl text-ink">今天的路线</h2>
            <ol className="mt-3">
              {day.stops.map((stop, index) => {
                const done = index < doneCount;
                const active = index === doneCount;
                return (
                  <li
                    key={`${stop.place.id}-${index}`}
                    aria-current={active ? "step" : undefined}
                    className="relative flex gap-3 pb-5"
                  >
                    {index < day.stops.length - 1 ? (
                      <span
                        aria-hidden
                        className={`absolute left-[9px] top-6 h-full w-0.5 ${done ? "bg-pine" : "bg-line"}`}
                      />
                    ) : null}
                    <span
                      aria-hidden
                      className={`relative mt-1 grid size-5 shrink-0 place-items-center rounded-full border-2 ${
                        done
                          ? "border-pine bg-pine text-white"
                          : active
                            ? "border-pine bg-card"
                            : "border-line bg-card"
                      }`}
                    >
                      {done ? <Check size={12} /> : null}
                    </span>
                    <div className={done ? "text-ink-faint" : "text-ink"}>
                      <p className="text-sm font-medium leading-snug">
                        {stop.place.name}
                      </p>
                      <p className="tabular text-sm text-ink-soft">
                        {stop.start}–{stop.end}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
            {journey.log.length ? (
              <details className="mt-2 text-sm text-ink-soft">
                <summary className="cursor-pointer text-ink">旅途记录</summary>
                <ol className="mt-2 space-y-1">
                  {journey.log.map((item, index) => (
                    <li key={index}>
                      <span className="tabular mr-2">{item.at}</span>
                      {item.text}
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
            {doneCount || atStop ? (
              <Button
                variant="ghost"
                size="sm"
                className="mt-4 -ml-3"
                onClick={() => switchDay(day.day)}
              >
                <RotateCcw size={15} aria-hidden />
                今天从头开始
              </Button>
            ) : null}
          </aside>
        </div>
      </main>
    </>
  );
}

function StopList({
  title,
  items,
  other,
}: {
  title: string;
  items: { name: string; start: string }[];
  other: { name: string; start: string }[];
}) {
  return (
    <div>
      <p className="text-ink-soft">{title}</p>
      <ol className="mt-1 space-y-1">
        {items.map((item, index) => (
          <li
            key={index}
            className={
              other.some((entry) => entry.name === item.name)
                ? "text-ink"
                : "font-medium text-clay"
            }
          >
            <span className="tabular mr-1.5 text-ink-soft">{item.start}</span>
            {item.name}
          </li>
        ))}
      </ol>
    </div>
  );
}

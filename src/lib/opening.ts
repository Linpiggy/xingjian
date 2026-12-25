/**
 * 营业时间解析：高德返回的是给人看的文字，季节、星期、节假日、夜场与附属场馆混在一起。
 * 这里按行程日期取出当天适用的时段；读不懂或当季没有写明时返回 null（未知），不猜测。
 */
import type { Place, Stop } from "./schema";
import { formatDateLabel, toClock, toMinutes } from "./time";

export interface OpenWindow {
  open: number;
  close: number;
  /** 最晚入场时刻，未写明为 null */
  last: number | null;
}

interface Rule {
  /** 适用日期，月 × 100 + 日；null 表示全年 */
  seasons: { from: number; to: number }[] | null;
  /** 适用星期，周日为 0；null 表示每天 */
  weekdays: Set<number> | null;
  /** null 表示不开放 */
  window: OpenWindow | null;
  /** 不开放规则的例外月份 */
  exceptMonths: number[];
}

const DASH = String.raw`\s*(?:-|–|—|~|～|至|到)\s*`;
const CLOCK = String.raw`\d{1,2}[:：]\d{2}`;
const MONTH_DAY = String.raw`(?:\d{4}[-年])?\d{1,2}[-/月.]\d{1,2}日?`;
const WEEKDAY = "[一二三四五六日天]";

const RANGE = new RegExp(`(${CLOCK})${DASH}(次日)?\\s*(${CLOCK})`, "g");
const TOKEN = new RegExp(
  [
    String.raw`(?<range>⟦\d+⟧)`,
    String.raw`(?<separator>[；;。])`,
    // 夜场、附属场馆与节假日的时段不代表普通日子能不能进
    String.raw`(?<skip>夜游|夜场|夜花园|暮游|园中园|墓室|接待|索道|演出|元旦|春节|清明|劳动节|端午|中秋|国庆|节假日|假期|五一|特殊|售票时间|[一-龥]{2,12}(?:博物馆|纪念馆|展厅|剧场)[:：])`,
    `(?<last>(?:最晚(?:进入|入[园馆场])|停止(?:入[园馆场]|检票|进入)|止入)[:：]?\\s*${CLOCK}|${CLOCK}分?\\s*(?:停止(?:入[园馆场]|检票|进入|售票[（(]停止入)|止入))`,
    `(?<season>${MONTH_DAY}(?:${DASH}(?:次年)?${MONTH_DAY})?|\\d{1,2}月?${DASH}(?:次年)?\\d{1,2}月|\\d{1,2}月|冬令时|淡季|夏令时|旺季)`,
    `(?<week>(?:周|星期)${WEEKDAY}(?:${DASH}(?:周|星期)?${WEEKDAY})?|每天|每日|工作日|周末)`,
    String.raw`(?<closed>闭馆|闭园|休馆|不开放|全天关闭|休息)`,
  ].join("|"),
  "g",
);

const WINTER = { from: 1101, to: 331 };
const SUMMER = { from: 401, to: 1031 };

function parseSeason(text: string): { from: number; to: number } {
  if (/冬令时|淡季/.test(text)) {
    return WINTER;
  }
  if (/夏令时|旺季/.test(text)) {
    return SUMMER;
  }
  const days = [
    ...text.matchAll(/(?:\d{4}[-年])?(\d{1,2})[-/月.](\d{1,2})(?=日|\D|$)/g),
  ].map((match) => Number(match[1]) * 100 + Number(match[2]));
  // “1月至3月”中的“1月至”不是日期，只有写明日才按日期处理
  if (
    days.length &&
    !/^\d{1,2}月?\s*(?:-|–|—|~|～|至|到)\s*(?:次年)?\d{1,2}月$/.test(text)
  ) {
    return { from: days[0], to: days[days.length - 1] };
  }
  const months = [...text.matchAll(/\d{1,2}/g)].map((match) => Number(match[0]));
  return { from: months[0] * 100 + 1, to: months[months.length - 1] * 100 + 31 };
}

function parseWeekdays(text: string): number[] {
  if (/每天|每日/.test(text)) {
    return [0, 1, 2, 3, 4, 5, 6];
  }
  if (text === "工作日") {
    return [1, 2, 3, 4, 5];
  }
  if (text === "周末") {
    return [0, 6];
  }
  const names = [...text.replace(/周|星期/g, "")].filter((char) =>
    "一二三四五六日天".includes(char),
  );
  const [from, to = from] = names.map((char) =>
    char === "天" ? 0 : "日一二三四五六".indexOf(char),
  );
  const days: number[] = [];
  for (let day = from; ; day = (day + 1) % 7) {
    days.push(day);
    if (day === to) {
      return days;
    }
  }
}

function parseRules(raw: string): Rule[] {
  const windows: OpenWindow[] = [];
  const text = raw.replace(
    RANGE,
    (_, from: string, next: string | undefined, to: string) => {
      const open = toMinutes(from.replace("：", ":")) ?? 0;
      const close = to.startsWith("24") ? 1440 : (toMinutes(to.replace("：", ":")) ?? 0);
      windows.push({
        open,
        close: next || close <= open ? close + 1440 : close,
        last: null,
      });
      return `⟦${windows.length - 1}⟧`;
    },
  );

  const rules: Rule[] = [];
  let seasons: Rule["seasons"] = null;
  let weekdays: Rule["weekdays"] = null;
  let freshSeason = false;
  let freshWeek = false;
  let skip = false;
  let latest: Rule | null = null;
  let end = 0;
  for (const match of text.matchAll(TOKEN)) {
    const token = match.groups ?? {};
    const between = text.slice(end, match.index);
    end = match.index + match[0].length;
    if (token.separator) {
      skip = false;
      latest = null;
    } else if (token.skip) {
      skip = true;
    } else if (skip) {
      continue;
    } else if (token.range) {
      latest = {
        seasons,
        weekdays,
        window: windows[Number(token.range.slice(1, -1))],
        exceptMonths: [],
      };
      rules.push(latest);
      freshSeason = false;
      freshWeek = false;
    } else if (token.last) {
      const clock = /\d{1,2}[:：]\d{2}/.exec(token.last)?.[0].replace("：", ":") ?? "";
      if (latest?.window) {
        latest.window.last ??= toMinutes(clock);
      }
    } else if (token.season) {
      const season = parseSeason(token.season);
      if (latest && /^\s*[（(]\s*$/.test(between)) {
        // “06:30-18:30（2月1日-11月30日）”：季节写在时段后面
        latest.seasons = [season];
        continue;
      }
      seasons = freshSeason ? [...(seasons ?? []), season] : [season];
      weekdays = null;
      freshSeason = true;
      freshWeek = false;
    } else if (token.week) {
      const days = parseWeekdays(token.week);
      weekdays = new Set(freshWeek ? [...(weekdays ?? []), ...days] : days);
      freshWeek = true;
    } else if (token.closed && (freshWeek || freshSeason)) {
      const except = /^[^；;。]{0,4}[（(]([^）)]*)除外/.exec(text.slice(end))?.[1] ?? "";
      const months = /((?:\d{1,2}[、,，])*\d{1,2})月/.exec(except)?.[1] ?? "";
      rules.push({
        seasons,
        weekdays,
        window: null,
        exceptMonths: months ? months.split(/[、,，]/).map(Number) : [],
      });
      freshSeason = false;
      freshWeek = false;
    }
  }
  return rules;
}

const inSeason = (seasons: Rule["seasons"], day: number) =>
  seasons === null ||
  seasons.some(({ from, to }) =>
    from <= to ? day >= from && day <= to : day >= from || day <= to,
  );

/** 同一时段给出几个版本又没写适用日期时：餐厅取最宽，景点按季节取（冬季通常关得早） */
function settle(windows: OpenWindow[], food: boolean, winter: boolean): OpenWindow[] {
  const sorted = [...windows].sort((a, b) => a.open - b.open || a.close - b.close);
  const result: OpenWindow[] = [];
  while (sorted.length) {
    const first = sorted[0];
    const group = sorted.filter((item) =>
      food ? item.open <= first.close : item.open <= first.open + 90,
    );
    const pick = (values: number[], widest: boolean, side: "open" | "close") =>
      (side === "open") === widest ? Math.min(...values) : Math.max(...values);
    const widest = food || !winter;
    const close = pick(
      group.map((item) => item.close),
      widest,
      "close",
    );
    const entries = group.flatMap((item) =>
      item.close === close && item.last !== null ? [item.last] : [],
    );
    const merged = {
      open: pick(
        group.map((item) => item.open),
        widest,
        "open",
      ),
      close,
      last: entries.length ? Math.min(...entries) : null,
    };
    result.push(merged);
    const rest = sorted.filter(
      (item) => !group.includes(item) && item.open >= merged.close,
    );
    sorted.splice(0, sorted.length, ...rest);
  }
  return result;
}

/** 某天可以进入的时段，按时间排序；空数组表示当天不开放，null 表示未知或全天开放 */
export function openWindows(
  place: Pick<Place, "openTime"> & Partial<Pick<Place, "category">>,
  date: string,
): OpenWindow[] | null {
  if (!place.openTime) {
    return null;
  }
  const [year, month, dayOfMonth] = date.split("-").map(Number);
  const day = month * 100 + dayOfMonth;
  const weekday = new Date(Date.UTC(year, month - 1, dayOfMonth)).getUTCDay();
  const rules = parseRules(place.openTime).filter((rule) => inSeason(rule.seasons, day));
  const today = (rule: Rule) => rule.weekdays === null || rule.weekdays.has(weekday);
  const closed = rules.some(
    (rule) => !rule.window && today(rule) && !rule.exceptMonths.includes(month),
  );
  const timed = rules.filter((rule) => rule.window);
  const open = timed.filter(today).flatMap((rule) => (rule.window ? [rule.window] : []));
  if (closed && (!open.length || rules.some((rule) => !rule.window && rule.weekdays))) {
    return [];
  }
  if (!open.length) {
    // 写明了这个季节周几开放，而今天不在其中
    return timed.length ? [] : null;
  }
  if (open.some((window) => window.close - window.open >= 1410)) {
    return null;
  }
  return settle(open, place.category === "food", month <= 3 || month >= 11);
}

/** 到达时能用上的时段：还来得及进入的第一段；都错过时返回 null */
export function windowAt(windows: OpenWindow[], arrive: number): OpenWindow | null {
  return windows.find((window) => arrive < (window.last ?? window.close)) ?? null;
}

/** 某一站当天可用的时段；正餐只看对应的饭点，避免午饭被顺延到晚市 */
export function stopWindows(
  stop: Pick<Stop, "kind" | "mealType"> & { place: Parameters<typeof openWindows>[0] },
  date: string,
): OpenWindow[] | null {
  if (stop.kind === "rest") {
    return null;
  }
  const windows = openWindows(stop.place, date);
  if (stop.mealType === "lunch") {
    return windows?.filter((window) => window.open < 15 * 60) ?? null;
  }
  if (stop.mealType === "dinner") {
    return windows?.filter((window) => window.close > 17 * 60 + 30) ?? null;
  }
  return windows;
}

/** 把某几天的营业时间写成一句话；读不懂时给出原文开头，没有数据返回 null */
export function describeOpening(
  place: Parameters<typeof openWindows>[0],
  dates: string[],
): string | null {
  const labels = dates.map((date) => {
    const windows = openWindows(place, date);
    if (!windows) {
      return null;
    }
    const text = windows
      .map(
        ({ open, close, last }) =>
          `${toClock(open)}-${toClock(close)}${last && last < close ? `（${toClock(last)} 停止入场）` : ""}`,
      )
      .join(" ");
    return text || "不开放";
  });
  if (labels.every((label) => label === null)) {
    return place.openTime?.slice(0, 40) ?? null;
  }
  if (labels.every((label) => label === labels[0])) {
    return labels[0];
  }
  return dates
    .map((date, i) => `${formatDateLabel(date)} ${labels[i] ?? "未知"}`)
    .join("；");
}

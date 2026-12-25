import { describe, expect, it } from "vitest";
import { describeOpening, openWindows, stopWindows, windowAt } from "@/lib/opening";
import { toClock } from "@/lib/time";

const SATURDAY = "2026-12-26";
const MONDAY = "2026-12-28";
const SUMMER = "2026-07-15";

const show = (openTime: string, date: string, category: "sight" | "food" = "sight") => {
  const windows = openWindows({ openTime, category }, date);
  return windows
    ? windows
        .map(
          ({ open, close, last }) =>
            `${toClock(open)}-${toClock(close)}${last ? `/${toClock(last)}` : ""}`,
        )
        .join(" ") || "不开放"
    : null;
};

// 以下文本均为高德返回的原文
describe("营业时间按行程日期解析", () => {
  it("区分季节与最晚入场", () => {
    const drum =
      "4月1日至10月10日:08:30-21:30,最晚进入21:00；10月11日至3月31日:08:30-18:00,最晚进入17:30；中秋节和国庆节:08:30-21:30,最晚进入21:00";
    expect(show(drum, SATURDAY)).toBe("08:30-18:00/17:30");
    expect(show(drum, SUMMER)).toBe("08:30-21:30/21:00");
    const tomb = "06:30-18:30（2月1日-11月30日），7:00-17:30（12月1日-1月31日）";
    expect(show(tomb, SATURDAY)).toBe("07:00-17:30");
    expect(show(tomb, SUMMER)).toBe("06:30-18:30");
    expect(
      show("3–10月7:30–17:30(17:00 止入),11–2月7:30–17:00(16:30 止入)", SATURDAY),
    ).toBe("07:30-17:00/16:30");
  });

  it("识别每周闭馆日", () => {
    const palace =
      "淡季11月1日至3月31日 周二至周日 08:30-16:30 15:30停止检票，旺季4月1日至10月31日 周二至周日 08:30-17:00 16:00停止检票，周一全天关闭，节假日营业时间以官方通知为准";
    expect(show(palace, SATURDAY)).toBe("08:30-16:30/15:30");
    expect(show(palace, MONDAY)).toBe("不开放");
    // 只写了周二至周日，周一也应视为不开放
    expect(show("周二至周日 09:00-17:00,节假日以官方通知为准", MONDAY)).toBe("不开放");
    expect(
      show("9:00-18:00；每周一闭馆(法定节假日和1、2、7、8月除外)", "2026-07-13"),
    ).toBe("09:00-18:00");
  });

  it("忽略夜场、附属场馆与节假日的时段", () => {
    expect(
      show(
        "1月至2月,11月至12月 周一至周日 07:30-17:00 最晚进入16:30；3月至10月 周一至周日 07:30-17:30 最晚进入17:00；周二-周日开放夜游:18:30-21:00（法定节假日21:30）",
        SATURDAY,
      ),
    ).toBe("07:30-17:00/16:30");
    expect(
      show(
        "1月,12月 周一至周日 07:00-17:30；2月至11月 周一至周日 06:30-18:30；明孝陵博物馆:周二–周日09:00–17:00（16:30停止入馆），周一闭馆",
        MONDAY,
      ),
    ).toBe("07:00-17:30");
  });

  it("同一时段有几个版本时，餐厅取最宽，景点冬季取早关门的", () => {
    expect(show("06:00-15:30 06:00-19:30", SATURDAY, "food")).toBe("06:00-19:30");
    expect(show("07:30-17:30 08:00-18:00 08:30-17:00", SATURDAY)).toBe("08:30-17:00");
    expect(show("11:00-14:00 17:00-21:00", SATURDAY, "food")).toBe(
      "11:00-14:00 17:00-21:00",
    );
  });

  it("全天开放、没写当季或读不懂时按未知处理", () => {
    expect(show("24小时营业", SATURDAY)).toBeNull();
    expect(show("00:00-24:00 10:00-14:00", SATURDAY)).toBeNull();
    expect(show("3月1日-10月31日 07:30-17:30", SATURDAY)).toBeNull();
    expect(show("18:00-次日02:00", SATURDAY, "food")).toBe("18:00-26:00");
  });

  it("午饭不会被顺延到晚市", () => {
    const place = { openTime: "11:00-14:00 17:00-21:00", category: "food" as const };
    const lunch = stopWindows({ kind: "meal", mealType: "lunch", place }, SATURDAY)!;
    expect(windowAt(lunch, 14 * 60 + 5)).toBeNull();
    const dinner = stopWindows({ kind: "meal", mealType: "dinner", place }, SATURDAY)!;
    expect(windowAt(dinner, 16 * 60)?.open).toBe(17 * 60);
  });

  it("给模型和界面的说明只写行程当天", () => {
    const place = { openTime: "周二至周日 09:00-17:00（16:00停止入馆），周一闭馆" };
    expect(describeOpening(place, [SATURDAY])).toBe("09:00-17:00（16:00 停止入场）");
    expect(describeOpening(place, ["2026-12-27", MONDAY])).toContain("周一 不开放");
  });
});

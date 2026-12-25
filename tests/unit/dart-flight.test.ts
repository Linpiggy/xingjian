import { describe, expect, it } from "vitest";
import { axes, project, restCamera, shotAt, TIMELINE } from "@/features/dart/flight";
import { describeLanding } from "@/features/dart/landing";
import {
  fromPaper,
  PAPER,
  PROVINCES,
  provinceAt,
  randomLanding,
  toPaper,
  type Point,
} from "@/lib/china-map";
import { DESTINATIONS } from "@/lib/destinations";
import type { Coordinate } from "@/lib/schema";

/** 固定种子的伪随机数，保证测试可复现 */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe("纸质地图", () => {
  it("包含全部省级行政区，投影可逆且都在纸面以内", () => {
    expect(PROVINCES).toHaveLength(34);
    for (const { location } of DESTINATIONS) {
      const back = fromPaper(toPaper(location));
      expect(back[0]).toBeCloseTo(location[0], 6);
      expect(back[1]).toBeCloseTo(location[1], 6);
    }
    for (const point of PROVINCES.flatMap((item) => item.rings.flat())) {
      const [x, y] = toPaper(point);
      expect(Math.abs(x)).toBeLessThan(PAPER.width / 2 - 0.1);
      expect(Math.abs(y)).toBeLessThan(PAPER.height / 2 - 0.1);
    }
  });

  it("能判断所在省份，境外与海上为空", () => {
    expect(provinceAt([116.4, 39.9])).toBe("北京市");
    expect(provinceAt([121, 23.8])).toBe("台湾省");
    expect(provinceAt([109.8, 19.2])).toBe("海南省");
    expect(provinceAt([126.98, 37.56])).toBeNull();
    expect(provinceAt([124, 28])).toBeNull();
  });

  it("落点随机分布在国土上，不限于预设城市", () => {
    const random = seeded(7);
    const landings = Array.from({ length: 400 }, () => randomLanding(random));
    const provinces = new Set(landings.map((item) => item.province));
    expect(provinces.size).toBeGreaterThan(22);
    // 按面积均匀：新疆约占国土六分之一
    const share = landings.filter((item) => item.province.startsWith("新疆")).length;
    expect(share / 400).toBeGreaterThan(0.11);
    expect(share / 400).toBeLessThan(0.23);
    const far = landings.filter(
      (item) => describeLanding(item, null).nearest.kilometers > 100,
    );
    expect(far.length).toBeGreaterThan(200);
  });

  it("查得到城市时用城市名，查不到时按省份并给出最近的目的地", () => {
    const location: Coordinate = [95.8, 40.5];
    const landing = { location, province: "甘肃省" };
    const found = describeLanding(landing, {
      city: "酒泉市",
      province: "甘肃省",
      district: "瓜州县",
    });
    expect(found).toMatchObject({ title: "酒泉市", detail: "甘肃省 瓜州县" });
    expect(found.nearest.destination.city).toBe("敦煌");
    expect(describeLanding(landing, null)).toMatchObject({
      title: "甘肃省",
      city: "敦煌",
    });
  });
});

describe("飞镖镜头时间线", () => {
  const target: Point = toPaper([118.09, 24.48]);

  it("镖尖落在目标点上，停稳后画面完全不动", () => {
    const hit = shotAt(TIMELINE.impact, target, 1.78);
    expect(hit.dart.tip[0]).toBeCloseTo(target[0], 6);
    expect(hit.dart.tip[1]).toBeCloseTo(target[1], 6);
    expect(hit.dart.tip[2]).toBeCloseTo(0, 6);
    // 镖尾朝外、略微朝上
    expect(hit.dart.tail[2]).toBeGreaterThan(0.5);
    expect(hit.dart.tail[1]).toBeGreaterThan(0);
    const rest = shotAt(TIMELINE.settled, target, 1.78);
    expect(shotAt(TIMELINE.settled + 1234, target, 1.78)).toEqual(rest);
    expect(rest.camera).toEqual(restCamera(target, 1.78));
    expect(rest.ripple).toBe(0);
    expect(rest.ring).toBe(1);
  });

  it("飞镖一路向前；镜头先在镖前，后在镖后，且没有跳变", () => {
    for (const aspect of [1.78, 0.46]) {
      const front = shotAt(TIMELINE.slow - 150, target, aspect);
      expect(front.camera.eye[2]).toBeLessThan(front.dart.tip[2] - 0.2);
      const chase = shotAt(TIMELINE.impact - 40, target, aspect);
      expect(chase.camera.eye[2]).toBeGreaterThan(chase.dart.tip[2] + 1.5);

      let previous = shotAt(0, target, aspect);
      expect(previous.dart.tip[2]).toBeGreaterThan(20);
      for (let ms = 8; ms <= TIMELINE.settled; ms += 8) {
        const shot = shotAt(ms, target, aspect);
        expect(shot.dart.tip[2], `${ms}ms`).toBeLessThanOrEqual(previous.dart.tip[2]);
        const eye = shot.camera.eye.map((value, i) => value - previous.camera.eye[i]);
        expect(Math.hypot(...eye), `${ms}ms`).toBeLessThan(aspect > 1 ? 0.45 : 0.6);
        const [a, b] = [shot, previous].map(({ camera }) => axes(camera).back);
        const cos = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        expect(cos, `${ms}ms`).toBeGreaterThan(0.97);
        previous = shot;
      }
      expect(previous.rush).toBe(0);
    }
  });

  it("空中有一段慢动作特写：几乎停住，镜头贴近并绕过镖身", () => {
    const { slow, burst, impact } = TIMELINE;
    const [a, b] = [slow + 150, burst - 100].map((ms) => shotAt(ms, target, 1.78));
    const drift = a.dart.tip[2] - b.dart.tip[2];
    expect(drift).toBeGreaterThan(0.3);
    expect(drift).toBeLessThan(1.6);
    expect(a.focus).toBeGreaterThan(0.9);
    // 随后的追击至少快十倍
    const slowSpeed = drift / (burst - slow - 250);
    expect(b.dart.tip[2] / (impact - burst + 100)).toBeGreaterThan(slowSpeed * 10);
    for (let ms = slow; ms <= burst; ms += 50) {
      const shot = shotAt(ms, target, 1.78);
      const away = Math.hypot(...shot.camera.eye.map((v, i) => v - shot.dart.tip[i]));
      expect(away, `${ms}ms`).toBeLessThan(2);
      const [x, y] = project(shot.dart.tip, shot.camera, 1.78);
      expect(Math.abs(x - 0.5) + Math.abs(y - 0.5), `${ms}ms`).toBeLessThan(0.9);
    }
  });

  it("停下时整张地图与落点都在画面里", () => {
    for (const aspect of [1.6, 1.78, 2.3, 0.46]) {
      for (const place of DESTINATIONS) {
        const point = toPaper(place.location);
        const camera = restCamera(point, aspect);
        const [x, y] = project([...point, 0], camera, aspect);
        // 宽屏左侧三成留给结果卡片
        expect(x, place.city).toBeGreaterThan(aspect > 1 ? 0.3 : 0);
        expect(x, place.city).toBeLessThan(1);
        expect(y, place.city).toBeGreaterThan(0);
        expect(y, place.city).toBeLessThan(aspect > 1 ? 1 : 0.6);
      }
    }
  });
});

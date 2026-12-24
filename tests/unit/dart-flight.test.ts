import { describe, expect, it } from "vitest";
import { project, toView } from "@/features/dart/dart-model";
import { shotAt, TIMELINE } from "@/features/dart/flight";

const target: [number, number] = [118.09, 24.48];

describe("飞镖镜头时间线", () => {
  it("命中时镖尖正好落在目的地，画面也对准目的地", () => {
    const shot = shotAt(TIMELINE.impact, target);
    expect(shot.center).toEqual(target);
    expect(shot.since).toBe(0);
    shot.dart.tip.forEach((value) => expect(value).toBeCloseTo(0, 5));
    const [x, y] = project(shot.dart.tip, 1440, 810);
    expect(x).toBeCloseTo(720, 3);
    expect(y).toBeCloseTo(405, 3);
    // 镖尾朝上，不会插进地面以下
    expect(shot.dart.tail[1]).toBeGreaterThan(0);
  });

  it("镜头只在云层最浓时切换，飞镖全程连续、没有跳变", () => {
    let previous = shotAt(0, target);
    for (let ms = 16; ms < TIMELINE.settled; ms += 16) {
      const shot = shotAt(ms, target);
      if (shot.camera !== previous.camera) {
        expect(shot.cloud).toBeGreaterThan(0.98);
      }
      const moved = Math.hypot(
        ...shot.dart.tip.map((value, index) => value - previous.dart.tip[index]),
      );
      expect(moved, `${ms}ms`).toBeLessThan(0.5);
      previous = shot;
    }
    expect(previous.camera).toBe("ground");
  });

  it("俯仰角为零时北在上，倾斜后高处朝上", () => {
    expect(toView([0, 1, 0], 0, 0)[1]).toBeCloseTo(1);
    expect(toView([0, 0, 1], 60, 0)[1]).toBeGreaterThan(0.8);
  });
});

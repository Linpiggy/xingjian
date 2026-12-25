import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DESTINATIONS,
  destinationFor,
  galleryOf,
  QUICK_CITIES,
} from "@/lib/destinations";
import { AmapClient } from "@/server/providers/amap";

describe("目的地", () => {
  it("每张照片都存在并带有完整署名", () => {
    const photos = DESTINATIONS.flatMap((item) => [
      { src: item.photo, credit: item.credit },
      ...galleryOf(item.city),
    ]);
    expect(photos.length).toBeGreaterThan(50);
    for (const { src, credit } of photos) {
      expect(existsSync(`public${src}`), src).toBe(true);
      expect(credit.author && credit.license, src).toBeTruthy();
      expect(credit.sourceUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
    }
    expect(QUICK_CITIES.every((city) => destinationFor(city))).toBe(true);
  });
});

describe("地图落点识别", () => {
  const locate = (addressComponent: Record<string, unknown>) =>
    new AmapClient("key", (async () =>
      Response.json({
        status: "1",
        infocode: "10000",
        regeocode: { addressComponent },
      })) as unknown as typeof fetch).locate([104, 31]);

  it("普通城市、直辖市、省直辖县级市与境外", async () => {
    const base = { country: "中国", province: "四川省", district: "涪城区" };
    expect((await locate({ ...base, city: "绵阳市" }))?.city).toBe("绵阳市");
    expect((await locate({ ...base, province: "重庆市", city: [] }))?.city).toBe(
      "重庆市",
    );
    expect(
      (await locate({ ...base, province: "湖北省", city: [], district: "仙桃市" }))?.city,
    ).toBe("仙桃市");
    expect(await locate({ country: "日本", province: [], city: [], district: [] })).toBe(
      null,
    );
    expect(await locate({ country: [], province: [], city: [], district: [] })).toBe(
      null,
    );
  });
});

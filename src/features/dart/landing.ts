/** 飞镖落点：先随机取坐标，再查那里是什么地方；查询不可用时仍能按省份给出结果 */
import { randomLanding, type Landing } from "@/lib/china-map";
import { DESTINATIONS, destinationFor, type Destination } from "@/lib/destinations";
import { distanceMeters } from "@/lib/geo";

export interface DartResult extends Landing {
  /** 展示的地名 */
  title: string;
  /** 省份与区县 */
  detail: string;
  /** 用来规划的城市 */
  city: string;
  /** 最近的收录目的地；落点本身就是时为该目的地且 kilometers 为 0 */
  nearest: { destination: Destination; kilometers: number };
}

export function describeLanding(
  landing: Landing,
  found: { city: string; province: string; district: string } | null,
): DartResult {
  const same = found ? destinationFor(found.city) : null;
  const [closest] = DESTINATIONS.map((destination) => ({
    destination,
    kilometers: Math.round(distanceMeters(landing.location, destination.location) / 1000),
  })).sort((a, b) => a.kilometers - b.kilometers);
  const nearest = same ? { destination: same, kilometers: 0 } : closest;
  if (!found) {
    return {
      ...landing,
      title: landing.province,
      detail: `离${closest.destination.city}最近，约 ${closest.kilometers} 公里`,
      city: closest.destination.city,
      nearest,
    };
  }
  return {
    ...landing,
    title: found.city,
    detail: [found.province, found.district]
      .filter((name, index, all) => name && all.indexOf(name) === index)
      .filter((name) => !name.startsWith(found.city))
      .join(" "),
    city: found.city,
    nearest,
  };
}

/** 落点附近没有城市时重取，最多四次 */
export async function drawLanding(): Promise<DartResult> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const landing = randomLanding();
    try {
      const response = await fetch("/api/locate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location: landing.location }),
        signal: AbortSignal.timeout(3000),
      });
      if (response.ok) {
        return describeLanding(landing, await response.json());
      }
      if (response.status !== 400) {
        return describeLanding(landing, null);
      }
    } catch {
      return describeLanding(landing, null);
    }
  }
  return describeLanding(randomLanding(), null);
}

/** POST /api/locate —— 地图图钉与飞镖的落点：把坐标换成所在城市。 */
import { z } from "zod";
import { destinationFor } from "@/lib/destinations";
import { AppError } from "@/server/errors";
import {
  assertSameOrigin,
  clientKey,
  errorResponse,
  json,
  readJson,
} from "@/server/http";
import { amapFromEnv } from "@/server/providers/amap";
import { createLimiter } from "@/server/rate-limit";

export const runtime = "nodejs";

const inputSchema = z.object({
  location: z.tuple([z.number().min(70).max(140), z.number().min(0).max(56)]),
});
const limit = createLimiter(30, 60_000);

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    limit(clientKey(request));
    const parsed = inputSchema.safeParse(await readJson(request, 1_000));
    if (!parsed.success) {
      throw new AppError("invalid_input", "这里不在可规划的范围内");
    }
    const found = await amapFromEnv().locate(parsed.data.location);
    if (!found) {
      throw new AppError("invalid_input", "这里没有城市，换个位置试试");
    }
    return json({
      city: destinationFor(found.city)?.city ?? found.city.replace(/市$/u, ""),
      province: found.province,
      district: found.district,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

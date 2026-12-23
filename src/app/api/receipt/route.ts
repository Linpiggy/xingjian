/** POST /api/receipt —— 识别消费小票，结果由用户确认后才入账；图片不落盘。 */
import { z } from "zod";
import { AppError } from "@/server/errors";
import {
  assertSameOrigin,
  clientKey,
  errorResponse,
  json,
  readJson,
} from "@/server/http";
import { readReceipt } from "@/server/llm/vision";
import { createLimiter } from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

const inputSchema = z.object({
  image: z
    .string()
    .max(4_000_000, "图片太大，请换一张")
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, "图片格式无效"),
});
const limit = createLimiter(20, 10 * 60_000);

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const parsed = inputSchema.safeParse(await readJson(request, 4_500_000));
    if (!parsed.success) {
      throw new AppError("invalid_input", parsed.error.issues[0]?.message ?? "图片无效");
    }
    limit(clientKey(request));
    return json({ receipt: await readReceipt(parsed.data.image, request.signal) });
  } catch (error) {
    return errorResponse(error);
  }
}

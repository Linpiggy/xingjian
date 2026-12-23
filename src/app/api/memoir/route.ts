/** POST /api/memoir —— describe：把照片对应到站点并写图说；write：依据事实写成游记。 */
import { memoirInputSchema } from "@/lib/companion";
import { assertSafe } from "@/server/agent/guard";
import { writeMemoir } from "@/server/agent/memoir";
import { AppError } from "@/server/errors";
import {
  assertSameOrigin,
  clientKey,
  errorResponse,
  json,
  readJson,
} from "@/server/http";
import { describePhoto } from "@/server/llm/vision";
import { createLimiter } from "@/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const limitPhotos = createLimiter(40, 10 * 60_000);
const limitWriting = createLimiter(8, 10 * 60_000);

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const parsed = memoirInputSchema.safeParse(await readJson(request, 4_500_000));
    if (!parsed.success) {
      throw new AppError("invalid_input", parsed.error.issues[0]?.message ?? "输入无效");
    }
    const input = parsed.data;
    if (input.mode === "describe") {
      limitPhotos(clientKey(request));
      const note = await describePhoto(
        input.image,
        input.city,
        input.stops,
        request.signal,
      );
      assertSafe(note.caption);
      return json({ note });
    }
    limitWriting(clientKey(request));
    return json({ text: await writeMemoir(input, request.signal) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST /api/retrieve —— 观测台的检索试验：返回 BM25 命中条目与每个词的得分贡献，不调用模型。 */
import { z } from "zod";
import { AppError } from "@/server/errors";
import { assertSameOrigin, errorResponse, json, readJson } from "@/server/http";
import { explain, hasCityKnowledge } from "@/server/rag/retriever";

export const runtime = "nodejs";

const inputSchema = z.object({
  query: z.string().trim().min(1, "请输入检索问题").max(60, "检索问题过长"),
  city: z.string().trim().min(1).max(20),
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const parsed = inputSchema.safeParse(await readJson(request, 5_000));
    if (!parsed.success) {
      throw new AppError("invalid_input", parsed.error.issues[0]?.message ?? "输入无效");
    }
    const { query, city } = parsed.data;
    const started = performance.now();
    const hits = explain(query, city, 5);
    return json({
      hits,
      covered: hasCityKnowledge(city),
      elapsedMs: Math.round((performance.now() - started) * 100) / 100,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

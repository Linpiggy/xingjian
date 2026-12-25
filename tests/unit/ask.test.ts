import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tripRequestSchema, tripSchema, type AskEvent } from "@/lib/schema";
import { runAsk } from "@/server/agent/ask-agent";
import * as client from "@/server/llm/client";

const sample = JSON.parse(readFileSync("tests/fixtures/risky-trip.json", "utf8"));
const request = tripRequestSchema.parse(sample.request);
const trip = tripSchema.parse(sample.trip);

const temple = trip.days
  .flatMap((day) => day.stops)
  .find((stop) => stop.place.name.includes("灵隐寺"))!.place;

/** 模型先核对门票，再给出回答 */
function scriptedModel() {
  const usage = { prompt: 0, completion: 0, cached: 0 };
  const replies: client.CompletionResult[] = [
    {
      content: "",
      finishReason: "tool_calls",
      usage,
      toolCalls: [
        {
          id: "call-1",
          name: "verify_ticket",
          arguments: JSON.stringify({ placeId: temple.id }),
        },
      ],
    },
    { content: "需要预约。", finishReason: "stop", usage, toolCalls: [] },
  ];
  vi.spyOn(client, "streamCompletion").mockImplementation(async () => replies.shift()!);
}

async function ask() {
  const events: AskEvent[] = [];
  await runAsk(
    { request, trip, question: "灵隐寺要提前预约吗？", history: [] },
    (event) => events.push(event),
    new AbortController().signal,
  );
  const last = events.find((event) => event.type === "sources");
  return last?.type === "sources" ? last : null;
}

describe("行前问答的来源", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("联网失败时列出用到的知识库条目，且不标为实时数据", async () => {
    vi.stubEnv("AMAP_WEB_SERVICE_KEY", "test");
    vi.stubEnv("LLM_API_KEY", "test");
    vi.stubEnv("TAVILY_API_KEY", "test");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 432 })),
    );
    scriptedModel();
    const sources = await ask();
    expect(sources?.live).toBe(false);
    expect(sources?.items).toEqual([
      expect.objectContaining({
        id: "hz-lingyin",
        url: expect.stringContaining("westlake.hangzhou.gov.cn"),
      }),
    ]);
  });
});

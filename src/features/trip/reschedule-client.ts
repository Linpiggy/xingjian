import type { RescheduleInput, Trip } from "@/lib/schema";

/** 调用 /api/reschedule：用真实路线重排某一天，返回完整的新行程 */
export async function requestReschedule(
  input: Omit<RescheduleInput, "resume"> & Partial<Pick<RescheduleInput, "resume">>,
): Promise<Trip> {
  const response = await fetch("/api/reschedule", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = (await response.json()) as { trip?: Trip; message?: string };
  if (!response.ok || !body.trip) {
    throw new Error(body.message ?? "重新排程失败");
  }
  return body.trip;
}

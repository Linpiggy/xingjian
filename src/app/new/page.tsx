import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { PlannerForm } from "@/features/planner/planner-form";
import { INTERESTS, tripRequestSchema } from "@/lib/schema";

export const metadata: Metadata = { title: "规划行程 · 行间" };

type Query = Record<string, string | string[] | undefined>;

export default async function NewTripPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const read = (key: string) => {
    const value = query[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const city = read("city").slice(0, 30);
  const interests = INTERESTS.filter((item) =>
    read("interests").split(",").includes(item),
  ).slice(0, 6);
  const { days, travelerType, travelers } = tripRequestSchema.shape;
  const initial = {
    city,
    ...(interests.length ? { interests } : {}),
    ...pick("days", days.safeParse(Number(read("days")))),
    ...pick("travelerType", travelerType.safeParse(read("with"))),
    ...pick("travelers", travelers.safeParse(Number(read("people")))),
  };

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-4xl px-5 pb-24 pt-6 sm:px-8 sm:pt-10">
        <h1 className="font-display text-3xl text-ink sm:text-4xl">规划一次旅行</h1>
        <p className="mb-8 mt-2 text-ink-soft">
          只填目的地也可以直接生成，填得越具体，手册越贴合你。
        </p>
        <div className="rounded-2xl border border-line bg-card p-5 sm:p-8">
          <PlannerForm key={JSON.stringify(initial)} initial={initial} />
        </div>
      </main>
    </>
  );
}

/** 地址栏参数不合法时忽略，使用表单默认值 */
function pick<K extends string, T>(
  key: K,
  result: { success: boolean; data?: T },
): Partial<Record<K, T>> {
  return (result.success ? { [key]: result.data } : {}) as Partial<Record<K, T>>;
}

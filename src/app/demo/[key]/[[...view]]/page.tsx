import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { notFound } from "next/navigation";
import { demoId } from "@/lib/trip-path";

const VIEWS = {
  book: dynamic(() => import("@/features/trip/trip-page").then((m) => m.TripPage)),
  preview: dynamic(() =>
    import("@/features/preview/preview-page").then((m) => m.PreviewPage),
  ),
  live: dynamic(() => import("@/features/live/live-page").then((m) => m.LivePage)),
  ledger: dynamic(() =>
    import("@/features/ledger/ledger-page").then((m) => m.LedgerPage),
  ),
  memoir: dynamic(() =>
    import("@/features/memoir/memoir-page").then((m) => m.MemoirPage),
  ),
  lab: dynamic(() => import("@/features/lab/lab-page").then((m) => m.LabPage)),
};

export const metadata: Metadata = { title: "演示行程 · 行间" };

/** 演示行程的六个页面，与正式行程使用同一套组件 */
export default async function DemoPage({
  params,
}: {
  params: Promise<{ key: string; view?: string[] }>;
}) {
  const { key, view = ["book"] } = await params;
  const View =
    view.length === 1 && Object.hasOwn(VIEWS, view[0])
      ? VIEWS[view[0] as keyof typeof VIEWS]
      : null;
  if (!View) {
    notFound();
  }
  return <View id={demoId(key)} />;
}

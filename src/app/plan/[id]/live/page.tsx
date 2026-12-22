import type { Metadata } from "next";
import { LivePage } from "@/features/live/live-page";

export const metadata: Metadata = { title: "旅途模式 · 行间" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LivePage id={id} />;
}

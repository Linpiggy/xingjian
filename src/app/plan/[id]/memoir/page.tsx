import type { Metadata } from "next";
import { MemoirPage } from "@/features/memoir/memoir-page";

export const metadata: Metadata = { title: "旅行回忆录 · 行间" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MemoirPage id={id} />;
}

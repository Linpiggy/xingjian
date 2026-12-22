import type { Metadata } from "next";
import { PreviewPage } from "@/features/preview/preview-page";

export const metadata: Metadata = { title: "行程预演 · 行间" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PreviewPage id={id} />;
}

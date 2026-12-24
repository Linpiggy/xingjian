import type { Metadata } from "next";
import { LabPage } from "@/features/lab/lab-page";

export const metadata: Metadata = { title: "Agent 观测台 · 行间" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LabPage tripId={id} />;
}

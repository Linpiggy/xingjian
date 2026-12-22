import type { Metadata } from "next";
import { LabPage } from "@/features/lab/lab-page";

export const metadata: Metadata = { title: "Agent 观测台 · 行间" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ trip?: string }>;
}) {
  const { trip } = await searchParams;
  return <LabPage tripId={trip ?? null} />;
}

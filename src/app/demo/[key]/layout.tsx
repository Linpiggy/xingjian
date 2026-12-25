import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { DemoLoader } from "@/features/demo/demo-loader";
import { demoFor } from "@/features/demo/demos";
import { TripShell } from "@/features/trip/trip-shell";
import { demoId } from "@/lib/trip-path";

export default async function DemoLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ key: string }>;
}) {
  const demo = demoFor((await params).key);
  if (!demo) {
    notFound();
  }
  return (
    <DemoLoader demo={demo.key}>
      <TripShell id={demoId(demo.key)}>{children}</TripShell>
    </DemoLoader>
  );
}

import type { ReactNode } from "react";
import { TripShell } from "@/features/trip/trip-shell";

export default async function PlanLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripShell id={id}>{children}</TripShell>;
}

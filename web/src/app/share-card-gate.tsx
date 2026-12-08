"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export const isShareCard = (path: string | null) =>
  path?.startsWith("/s/") ?? false;

export function UnlessShareCard({ children }: { children: ReactNode }) {
  return isShareCard(usePathname()) ? null : children;
}

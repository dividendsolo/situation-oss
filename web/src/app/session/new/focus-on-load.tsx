"use client";

import { useEffect } from "react";

export function FocusOnLoad({ id }: { id: string }) {
  useEffect(() => {
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    document.getElementById(id)?.focus();
  }, [id]);
  return null;
}

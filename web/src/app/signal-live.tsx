"use client";

import { useEffect, useState } from "react";

export function SignalTitle({ title }: { title: string }) {
  useEffect(() => {
    document.title = title;
  }, [title]);

  return null;
}

export function SignalPath() {
  const [path, setPath] = useState<string | null>(null);

  useEffect(() => {
    setPath(window.location.pathname);
  }, []);

  return <b>{path ?? "—"}</b>;
}

export function SignalClock() {
  const [time, setTime] = useState<string | null>(null);

  useEffect(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    setTime(
      `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}Z`,
    );
  }, []);

  return <b>{time ?? "—"}</b>;
}

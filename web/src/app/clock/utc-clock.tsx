"use client";

import { useEffect, useState } from "react";

const utcNow = () =>
  new Date().toLocaleTimeString("en-US", { hour12: false, timeZone: "UTC" });

export function UtcClock() {
  const [time, setTime] = useState("");
  useEffect(() => {
    setTime(utcNow());
    const timer = setInterval(() => setTime(utcNow()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="clock-utc-time">{time}</span>;
}

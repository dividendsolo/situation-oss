"use client";

import { useEffect, useRef } from "react";
import { currentDay, railScroll } from "@/changelog/rail";

const GLIDE_MS = 1500;

export function ChangelogRail({ days }: { days: string[] }) {
  const rail = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = rail.current;
    if (!nav) return;
    const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>("a"));
    const sections = links
      .map((a) => document.getElementById(a.hash.slice(1)))
      .filter((section): section is HTMLElement => section !== null);
    let marked: string | undefined;
    let gliding = false;
    let glideTimer: number | undefined;
    let frame: number | null = null;

    const current = () =>
      currentDay(
        sections.map((section) => ({
          id: section.id,
          top: section.getBoundingClientRect().top,
        })),
        window.innerHeight + window.scrollY >=
          document.documentElement.scrollHeight - 2,
      );

    const mark = (id: string | undefined) => {
      if (!id || id === marked) return;
      marked = id;
      for (const a of links) {
        if (a.hash.slice(1) === id) a.setAttribute("aria-current", "location");
        else a.removeAttribute("aria-current");
      }
      const link = links.find((a) => a.hash.slice(1) === id);
      if (!link) return;
      nav.scrollTop = railScroll(nav, {
        top: link.offsetTop - nav.offsetTop,
        height: link.offsetHeight,
      });
    };

    const onScroll = () => {
      if (gliding || frame) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        mark(current());
      });
    };
    const onScrollEnd = () => {
      gliding = false;
      window.clearTimeout(glideTimer);
    };
    const onPick = (event: MouseEvent) => {
      const link = (event.target as Element).closest("a");
      if (!link) return;
      gliding = true;
      window.clearTimeout(glideTimer);
      glideTimer = window.setTimeout(() => {
        gliding = false;
      }, GLIDE_MS);
      mark(link.hash.slice(1));
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", onScrollEnd);
    nav.addEventListener("click", onPick);
    mark(window.location.hash ? window.location.hash.slice(1) : current());
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", onScrollEnd);
      nav.removeEventListener("click", onPick);
      window.clearTimeout(glideTimer);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <nav className="changelog-rail" aria-label="Releases by date" ref={rail}>
      {days.map((day) => (
        <a key={day} href={`#d-${day}`}>
          {day}
        </a>
      ))}
    </nav>
  );
}

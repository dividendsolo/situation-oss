"use client";

import { useEffect } from "react";
import { cookieOf } from "@/http/cookies";
import { readVisitorId, VISITOR_COOKIE, visitorCookie } from "./visitor";

export function VisitorCookie({ site }: { site: string | null }) {
  useEffect(() => {
    if (!site || cookieOf(document.cookie, VISITOR_COOKIE)) return;
    let live = true;
    void readVisitorId(site).then((id) => {
      if (live && id) document.cookie = visitorCookie(id);
    });
    return () => {
      live = false;
    };
  }, [site]);
  return null;
}

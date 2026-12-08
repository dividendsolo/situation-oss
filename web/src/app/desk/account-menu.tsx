"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { Access, AccessState } from "@/access/access";
import type { Visitor } from "@/desk/visitor";
import {
  clickFromKeyboard,
  HOLDING_CLASS,
  holdFinished,
  holdStarts,
  prefersReducedMotion,
  pressStarts,
} from "./account-hold";
import "../account.css";

type Person = NonNullable<Visitor["person"]>;

type AgentKey = { id: string; createdAt: string; lastUsedAt: string | null };

const shortDay = (iso: string) => String(iso).slice(0, 10);

const itemsIn = (root: HTMLElement | null) =>
  Array.from(root?.querySelectorAll<HTMLElement>("[data-account-item]") ?? []);

function accessLine(access: Access): [string | null, boolean] {
  if (access.state === "lifetime") return ["Lifetime access", true];
  if (access.state === "subscription") return ["Subscription", true];
  if (access.state === "free_week") return [null, true];
  return ["One hour behind", false];
}

const VIEW_AS: [AccessState | "", string][] = [
  ["", "My own access"],
  ["guest", "Guest"],
  ["free_week", "Free week"],
  ["week_over", "Week over"],
  ["subscription", "Subscription"],
  ["lifetime", "Lifetime access"],
];

export function AccountMenu({
  person,
  access,
  tester = false,
  viewAs = null,
}: {
  person: Person;
  access: Access;
  tester?: boolean;
  viewAs?: AccessState | null;
}) {
  const [open, setOpen] = useState(false);
  const [keyed, setKeyed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [label, live] = accessLine(access);
  const daily = person.dailySubscribed && person.confirmedAt !== null;
  const [keys, setKeys] = useState<AgentKey[] | null>(null);
  const [madeKey, setMadeKey] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  const [holding, setHolding] = useState<string | null>(null);

  const loadKeys = async () => {
    const answer = await fetch("/mcp-key").catch(() => null);
    if (answer?.ok) setKeys((await answer.json()).keys);
  };

  const makeKey = async () => {
    setKeyBusy(true);
    const answer = await fetch("/mcp-key", { method: "POST" }).catch(
      () => null,
    );
    if (answer?.ok) {
      setMadeKey((await answer.json()).key);
      await loadKeys();
    }
    setKeyBusy(false);
  };

  const dropKey = async (id: string) => {
    setKeyBusy(true);
    const answer = await fetch("/mcp-key", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => null);
    if (answer?.ok) {
      if (madeKey !== null) setMadeKey(null);
      await loadKeys();
    }
    setKeyBusy(false);
  };

  const items = () => itemsIn(root.current);

  useEffect(() => {
    if (!open) {
      setHolding(null);
      return;
    }
    void fetch("/mcp-key")
      .then((answer) => (answer.ok ? answer.json() : null))
      .then((data) => (data ? setKeys(data.keys) : undefined))
      .catch(() => undefined);
    itemsIn(root.current)[0]?.focus();
    const outside = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("click", outside);
    return () => document.removeEventListener("click", outside);
  }, [open]);

  const close = (focus: boolean) => {
    setOpen(false);
    if (focus) button.current?.focus();
  };

  const step = (by: number) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const next =
      at === -1
        ? by > 0
          ? 0
          : list.length - 1
        : (at + by + list.length) % list.length;
    list[next]?.focus();
  };

  const onKey = (event: KeyboardEvent) => {
    switch (event.key) {
      case "Escape":
        if (!open) return;
        event.preventDefault();
        setKeyed(true);
        close(true);
        break;
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        if (!open) {
          setKeyed(true);
          setOpen(true);
        } else step(event.key === "ArrowDown" ? 1 : -1);
        break;
      case "Home":
      case "End":
        if (!open) return;
        event.preventDefault();
        items()
          .at(event.key === "Home" ? 0 : -1)
          ?.focus();
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  return (
    <div className="account" ref={root}>
      <button
        ref={button}
        onKeyDown={onKey}
        type="button"
        className="account-avatar"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="account-pop"
        aria-label={`Account, ${person.email}`}
        title={person.email}
        onClick={(event) => {
          setKeyed(clickFromKeyboard(event));
          if (open) close(true);
          else setOpen(true);
        }}
      >
        <span className="account-letter" aria-hidden="true">
          {person.email.charAt(0).toUpperCase()}
        </span>
      </button>
      <div
        className={`account-pop${keyed ? " is-keyed" : ""}`}
        id="account-pop"
        hidden={!open}
      >
        <div className="account-head">
          <p className="account-email">{person.email}</p>
          {label ? (
            <p className={`account-access${live ? " is-live" : ""}`}>
              {live ? (
                <span className="account-dot" aria-hidden="true" />
              ) : null}
              {label}
            </p>
          ) : null}
        </div>
        <div
          className="account-items"
          role="menu"
          aria-label="Account"
          tabIndex={-1}
          onKeyDown={onKey}
        >
          {access.state === "lifetime" || live ? null : (
            <a
              className="account-item is-buy"
              role="menuitem"
              tabIndex={-1}
              data-account-item
              data-get-it-live="account-menu"
              href="/buy"
            >
              Get it live
            </a>
          )}
          {daily ? (
            <a
              className="account-item"
              role="menuitem"
              tabIndex={-1}
              data-account-item
              href={`/join/unsubscribe/${person.unsubscribeToken}`}
            >
              <span>
                Situation Daily: <span className="account-value">on</span>
              </span>{" "}
              <span className="account-aside">Turn off</span>
            </a>
          ) : (
            <form className="account-form" method="post" action="/daily">
              <button
                type="submit"
                className="account-item"
                role="menuitem"
                tabIndex={-1}
                data-account-item
              >
                <span>
                  Situation Daily: <span className="account-value">off</span>
                </span>{" "}
                <span className="account-aside">Turn on</span>
              </button>
            </form>
          )}
          <p className="account-view-label">Agents · MCP</p>
          {keys?.map((key) => (
            <button
              key={key.id}
              type="button"
              className={`account-item${
                holding === key.id ? ` ${HOLDING_CLASS}` : ""
              }`}
              role="menuitem"
              tabIndex={-1}
              data-account-item
              disabled={keyBusy}
              onPointerDown={(event) => {
                if (pressStarts(event.button, event.isPrimary))
                  setHolding(key.id);
              }}
              onPointerUp={() => setHolding(null)}
              onPointerLeave={() => setHolding(null)}
              onPointerCancel={() => setHolding(null)}
              onKeyDown={(event) => {
                if (!holdStarts(event.key, event.repeat)) return;
                event.preventDefault();
                setHolding(key.id);
              }}
              onKeyUp={() => setHolding(null)}
              onBlur={() => setHolding(null)}
            >
              <span className="account-wrap">
                Key of{" "}
                <span className="account-value">{shortDay(key.createdAt)}</span>
                {key.lastUsedAt ? (
                  <span className="account-used">
                    last used{" "}
                    <span className="account-day">
                      {shortDay(key.lastUsedAt)}
                    </span>
                  </span>
                ) : null}
              </span>{" "}
              <span className="account-aside">Hold to revoke</span>
              <span
                className="account-hold"
                aria-hidden="true"
                onTransitionEnd={(event) => {
                  if (
                    !holdFinished(
                      event.propertyName,
                      holding === key.id,
                      prefersReducedMotion(),
                    )
                  )
                    return;
                  setHolding(null);
                  void dropKey(key.id);
                }}
              />
            </button>
          ))}
          {madeKey ? (
            <p className="account-note account-key">{madeKey}</p>
          ) : null}
          <button
            type="button"
            className="account-item"
            role="menuitem"
            tabIndex={-1}
            data-account-item
            disabled={keyBusy}
            onClick={() => void makeKey()}
          >
            <span className="account-wrap">Connect an agent</span>{" "}
            <span className="account-aside">Make a key</span>
          </button>
          <a
            className="account-item"
            role="menuitem"
            tabIndex={-1}
            data-account-item
            href="/mcp-server"
          >
            <span>How to connect</span>{" "}
            <span className="account-aside">/mcp-server</span>
          </a>
          {tester ? (
            <form
              className="account-form account-view-as"
              method="post"
              action="/view-as"
            >
              <p className="account-view-label">QA · view the desk as</p>
              {VIEW_AS.map(([state, name]) => (
                <button
                  key={state}
                  type="submit"
                  name="state"
                  value={state}
                  className={`account-item${(viewAs ?? "") === state ? " is-current" : ""}`}
                  role="menuitemradio"
                  aria-checked={(viewAs ?? "") === state}
                  tabIndex={-1}
                  data-account-item
                >
                  {name}
                </button>
              ))}
            </form>
          ) : null}
          {person.hasPassword ? (
            <a
              className="account-item"
              role="menuitem"
              tabIndex={-1}
              data-account-item
              href="/passwords/new"
            >
              Change password
            </a>
          ) : null}
          <form className="account-form" method="post" action="/session">
            <input type="hidden" name="_method" value="delete" />
            <button
              type="submit"
              className="account-item is-out"
              role="menuitem"
              tabIndex={-1}
              data-account-item
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

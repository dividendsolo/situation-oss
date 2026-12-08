"use client";

import { useEffect, useReducer, useRef } from "react";
import { deskColumnAudible } from "@/app/desk/behaviour/panels";
import {
  applySound,
  isYouTubeChannel,
  loadYouTubeApi,
} from "@/app/desk/behaviour/player";
import { liveEmbedUrl } from "@/desk/format";
import type { CornerStream } from "@/map/corner";
import { CLOSE } from "./icons";

export type CornerState = { playing: CornerStream | null; picker: boolean };

export type CornerAction =
  | { kind: "toggle-picker" }
  | { kind: "pick"; stream: CornerStream }
  | { kind: "minimize" };

export const cornerState = (carried: CornerStream | null): CornerState => ({
  playing: carried,
  picker: false,
});

export function cornerStep(
  state: CornerState,
  action: CornerAction,
): CornerState {
  switch (action.kind) {
    case "toggle-picker":
      return { ...state, picker: !state.picker };
    case "pick":
      return { playing: action.stream, picker: false };
    case "minimize":
      return { playing: null, picker: false };
  }
}

export function CornerView({
  initial,
  streams,
}: {
  initial: CornerStream | null;
  streams: CornerStream[];
}) {
  const [state, step] = useReducer(cornerStep, initial, cornerState);
  const frame = useRef<HTMLIFrameElement>(null);
  const playing = state.playing;

  useEffect(() => {
    const element = frame.current;
    if (!element || !playing || !deskColumnAudible(playing.situation)) return;
    const url = liveEmbedUrl(playing.video);
    if (!url || !isYouTubeChannel(url)) return;
    let gone = false;
    void loadYouTubeApi().then((api) => {
      if (gone) return;
      new api.Player(element, {
        events: {
          onReady: (event) =>
            applySound(event.target, {
              audible: true,
              folded: false,
              media: false,
            }),
        },
      });
    });
    return () => {
      gone = true;
    };
  }, [playing]);

  const url = playing ? liveEmbedUrl(playing.video) : null;
  return (
    <div className="civ-media civ-corner" data-map-target="corner">
      {playing && url ? (
        <>
          <iframe
            ref={frame}
            src={url}
            title={playing.title}
            loading="lazy"
            allowFullScreen
            allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
          />
          <span className="map-corner-live">
            {playing.live ? (
              <span className="map-corner-dot" aria-hidden="true" />
            ) : null}
            {playing.live ? "LIVE · " : ""}
            {playing.short.toUpperCase()}
          </span>
          <button
            type="button"
            className="map-corner-hide"
            onClick={() => step({ kind: "minimize" })}
            title="Minimize the stream"
            aria-label="Minimize the stream"
          >
            {CLOSE(12)}
          </button>
        </>
      ) : (
        <>
          {state.picker ? (
            <div className="map-corner-picker">
              {streams.length === 0 ? (
                <p className="map-corner-empty">Nothing is live right now.</p>
              ) : (
                streams.map((stream) => (
                  <button
                    key={stream.key}
                    type="button"
                    className="map-corner-pick"
                    onClick={() => step({ kind: "pick", stream })}
                  >
                    <span className="map-corner-pick-name">
                      {stream.short.toUpperCase()}
                    </span>
                    {stream.situationName ? (
                      <span className="map-corner-pick-situation">
                        {stream.situationName}
                      </span>
                    ) : null}
                    {stream.live ? (
                      <span className="map-corner-pick-live">LIVE</span>
                    ) : null}
                  </button>
                ))
              )}
            </div>
          ) : null}
          <button
            type="button"
            className="map-corner-open"
            onClick={() => step({ kind: "toggle-picker" })}
            aria-expanded={state.picker}
          >
            ▶ WATCH LIVE
          </button>
        </>
      )}
    </div>
  );
}

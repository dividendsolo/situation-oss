import { readFile } from "node:fs/promises";
import { join } from "node:path";
import satori from "satori";
import sharp from "sharp";
import { CARD_HEIGHT, CARD_WIDTH, type ShareCard } from "./card";
import { CARD_COLORS, CARD_SCAN } from "./card-colors";

const {
  ground: GROUND,
  text: INK,
  amber: AMBER,
  blue: WIRE,
  muted: MUTED,
  ring: RING,
} = CARD_COLORS;

const MONO = "JetBrains Mono";
const DISPLAY = "Barlow Condensed";

const SCAN = CARD_SCAN;

const FONT_DIR = join(process.cwd(), "public", "fonts");

const FACES = [
  { name: MONO, weight: 400, file: "jetbrains-mono.woff2" },
  { name: MONO, weight: 600, file: "jetbrains-mono.woff2" },
  { name: DISPLAY, weight: 700, file: "barlow-condensed-700.woff2" },
] as const;

let loaded: Promise<Awaited<ReturnType<typeof readFaces>>> | undefined;

async function readFaces() {
  return Promise.all(
    FACES.map(async (face) => ({
      name: face.name,
      weight: face.weight,
      style: "normal" as const,
      data: await readFile(join(FONT_DIR, face.file)),
    })),
  );
}

function fonts() {
  loaded ??= readFaces();
  return loaded;
}

const mono = (size: number, weight: number) => ({
  fontFamily: MONO,
  fontSize: size,
  fontWeight: weight,
  fontStyle: "normal" as const,
});

function Mark() {
  return (
    <svg width="40" height="40" viewBox="0 0 48 48" aria-hidden="true">
      <circle
        cx="24"
        cy="24"
        r="21"
        fill="none"
        stroke={RING}
        strokeWidth="3"
      />
      <circle
        cx="24"
        cy="24"
        r="12"
        fill="none"
        stroke={RING}
        strokeWidth="3"
      />
      <path d="M24 24 L24 3 A21 21 0 0 1 45 24 Z" fill={AMBER} />
      <circle cx="24" cy="24" r="3" fill={INK} />
    </svg>
  );
}

export function ShareCardFace({ card }: { card: ShareCard }) {
  return (
    <div
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        display: "flex",
        flexDirection: "column",
        backgroundColor: GROUND,
        backgroundImage: SCAN,
        color: INK,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "44px 64px 0",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            ...mono(22, 600),
            letterSpacing: "0.24em",
            color: INK,
          }}
        >
          <Mark />
          SITUATION
        </div>
        <span style={{ ...mono(16, 400), letterSpacing: "0.2em", color: WIRE }}>
          {card.situation}
        </span>
      </div>
      <div
        style={{
          flexGrow: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 22,
          padding: "0 64px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 18,
            ...mono(18, 400),
            letterSpacing: "0.1em",
            color: MUTED,
          }}
        >
          <span style={{ color: INK, fontWeight: 600 }}>{card.source}</span>
          <span style={{ color: WIRE }}>{card.clock}</span>
        </div>
        <p
          style={{
            display: "-webkit-box",
            WebkitLineClamp: 4,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            margin: 0,
            fontFamily: DISPLAY,
            fontStyle: "normal",
            fontWeight: 700,
            fontSize: 60,
            lineHeight: 1.05,
            letterSpacing: "-0.005em",
            color: INK,
          }}
        >
          {card.headline}
        </p>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: 44,
          backgroundColor: AMBER,
          color: GROUND,
          ...mono(15, 600),
          letterSpacing: "0.26em",
        }}
      >
        {card.host}
      </div>
    </div>
  );
}

export async function renderShareCard(card: ShareCard) {
  const svg = await satori(<ShareCardFace card={card} />, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts: await fonts(),
  });
  return sharp(Buffer.from(svg)).png().toBuffer();
}

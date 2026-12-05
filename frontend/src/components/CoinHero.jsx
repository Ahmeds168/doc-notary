import { useEffect, useRef, useState } from "react";
import { Seal } from "./Seal.jsx";
import "./CoinHero.css";

// Doc Notary look: champagne coin roll with teal glints, a brass front coin
// stamped "DOC", and glass coins carrying the app's own marks.
const PALETTE = {
  metal: "#e6dfd0",
  stampMetal: "#dcc089",
  glintA: "#f3dc9a",
  glintB: "#4fa58a",
  glintC: "#f2c57a",
  floor: ["#2f8a6b", "#b8863b", "#2f5f9a"],
};

const center = (ctx) => {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
};

function stamp(ctx, s) {
  center(ctx);
  ctx.font = `600 ${s * 0.27}px Fraunces, Georgia, serif`;
  ctx.fillText("DOC", s / 2, s * 0.47);
  ctx.font = `500 ${s * 0.055}px "IBM Plex Mono", monospace`;
  ctx.fillText("N O T A R Y", s / 2, s * 0.66);
}

const SYMBOLS = [
  // hash
  (ctx, s) => {
    center(ctx);
    ctx.font = `600 ${s * 0.6}px "IBM Plex Mono", monospace`;
    ctx.fillText("#", s / 2, s / 2 + 4);
  },
  // tick
  (ctx, s) => {
    ctx.lineWidth = s * 0.09;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(s * 0.27, s * 0.52);
    ctx.lineTo(s * 0.44, s * 0.68);
    ctx.lineTo(s * 0.74, s * 0.32);
    ctx.stroke();
  },
  // document with folded corner
  (ctx, s) => {
    ctx.lineWidth = s * 0.06;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(s * 0.32, s * 0.2);
    ctx.lineTo(s * 0.58, s * 0.2);
    ctx.lineTo(s * 0.7, s * 0.32);
    ctx.lineTo(s * 0.7, s * 0.8);
    ctx.lineTo(s * 0.32, s * 0.8);
    ctx.closePath();
    ctx.stroke();
    ctx.lineWidth = s * 0.04;
    for (const y of [0.45, 0.56, 0.67]) {
      ctx.beginPath();
      ctx.moveTo(s * 0.4, s * y);
      ctx.lineTo(s * 0.62, s * y);
      ctx.stroke();
    }
  },
  // padlock
  (ctx, s) => {
    ctx.lineWidth = s * 0.07;
    ctx.beginPath();
    ctx.arc(s / 2, s * 0.42, s * 0.14, Math.PI, 0);
    ctx.lineTo(s * 0.64, s * 0.48);
    ctx.moveTo(s * 0.36, s * 0.48);
    ctx.lineTo(s * 0.36, s * 0.42);
    ctx.stroke();
    ctx.fillRect(s * 0.28, s * 0.48, s * 0.44, s * 0.3);
  },
];

function canUseWebGL() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function CoinHero() {
  const canvasRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(() => typeof window === "undefined" || !canUseWebGL());

  useEffect(() => {
    if (failed) return undefined;
    let scene;
    let cancelled = false;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    (async () => {
      try {
        await document.fonts?.ready;
        const { createCoinScene } = await import("../lib/coinScene.js");
        if (cancelled || !canvasRef.current) return;
        scene = await createCoinScene(canvasRef.current, { palette: PALETTE, stamp, symbols: SYMBOLS, still });
        if (cancelled) scene.dispose();
        else setReady(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      scene?.dispose();
    };
  }, [failed]);

  if (failed) {
    return (
      <div className="coin-hero coin-hero--fallback">
        <Seal state="idle" size={220} />
      </div>
    );
  }
  return (
    <div className={`coin-hero${ready ? " is-ready" : ""}`} aria-hidden="true">
      <canvas ref={canvasRef} className="coin-hero__canvas" />
    </div>
  );
}

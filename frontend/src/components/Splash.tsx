"use client";

import { useEffect, useState } from "react";

import { useI18n } from "@/lib/i18n";

const SEEN = "estela:intro";
const DURATION_MS = 3_400;
/** The flight path. The plane follows it (SMIL) while the contrail draws along it (CSS), with
 *  the same timing and easing, so the trail always ends exactly at the plane's tail. */
const FLIGHT = "M -40 250 C 60 250 120 246 175 222 S 285 120 330 70 S 400 10 460 -20";
const PLANE =
  "M24 3.5c1.7 0 3 1.6 3 3.6V18l15 8.6v3.6l-15-4.6v10.2l4.6 3.4V42L24 39.8 16.4 42v-2.8l4.6-3.4V25.6L6 30.2v-3.6L21 18V7.1c0-2 1.3-3.6 3-3.6Z";

/** Mark the scene as seen only once it ends, so a re-run effect (React dev) still plays it. */
function finish(setShow: (v: boolean) => void) {
  try {
    sessionStorage.setItem(SEEN, "1");
  } catch {
    // without storage the scene simply plays again next time
  }
  setShow(false);
}

/**
 * Opening scene, once per browser session: night falls on the runway, the plane takes off and
 * draws its contrail across the sky, and the name lands. Tap or any key skips it; with
 * "reduce motion" it is not shown at all.
 */
export function Splash() {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN) === "1";
    } catch {
      seen = false;
    }
    if (seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setShow(true);
    setLeaving(false);
    const leave = setTimeout(() => setLeaving(true), DURATION_MS - 500);
    const done = setTimeout(() => finish(setShow), DURATION_MS);
    return () => {
      clearTimeout(leave);
      clearTimeout(done);
    };
  }, []);

  useEffect(() => {
    if (!show) return;
    const skip = () => finish(setShow);
    window.addEventListener("keydown", skip);
    return () => window.removeEventListener("keydown", skip);
  }, [show]);

  if (!show) return null;

  return (
    <div className={`splash${leaving ? " leaving" : ""}`} onClick={() => finish(setShow)} role="presentation">
      <svg className="splash-sky" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="sp-trail" gradientUnits="userSpaceOnUse" x1="-40" y1="250" x2="460" y2="-20">
            <stop offset="0" stopColor="#f4f6fb" stopOpacity="0" />
            <stop offset="0.55" stopColor="#f4f6fb" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffd27a" stopOpacity="1" />
          </linearGradient>
          <radialGradient id="sp-glow" cx="0.5" cy="1" r="0.8">
            <stop offset="0" stopColor="#ffb020" stopOpacity="0.35" />
            <stop offset="1" stopColor="#ffb020" stopOpacity="0" />
          </radialGradient>
          <filter id="sp-blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        <rect className="sp-horizon" x="-50" y="170" width="500" height="160" fill="url(#sp-glow)" />
        {[
          [30, 36, 1.2], [80, 18, 0.9], [128, 58, 1.4], [176, 26, 0.8], [222, 48, 1.1], [268, 16, 1.3],
          [318, 40, 0.9], [362, 22, 1.2], [52, 96, 0.8], [104, 128, 1], [240, 104, 0.9], [380, 90, 1.1],
        ].map(([x, y, r], i) => (
          <circle key={`${x}-${y}`} className="star" cx={x} cy={y} r={r} style={{ animationDelay: `${(i % 5) * 0.35}s` }} />
        ))}

        <g className="runway-lights">
          {Array.from({ length: 14 }, (_, i) => (
            <rect key={i} x={i * 34 - 20} y="262" width="16" height="3" rx="1.5" />
          ))}
        </g>

        <path className="trail-glow" d={FLIGHT} pathLength={1} stroke="url(#sp-trail)" filter="url(#sp-blur)" />
        <path className="trail-line" d={FLIGHT} pathLength={1} stroke="url(#sp-trail)" />

        <g className="sp-plane">
          <g transform="scale(0.62) rotate(90) translate(-24 -24)">
            <path d={PLANE} fill="#ffb020" />
          </g>
          <animateMotion
            dur="1.8s"
            begin="0.35s"
            fill="freeze"
            rotate="auto"
            calcMode="spline"
            keyPoints="0;1"
            keyTimes="0;1"
            keySplines="0.5 0 0.55 1"
            path={FLIGHT}
          />
        </g>
      </svg>

      <div className="splash-word">
        <span className="word" aria-label="Estela">
          {"Estela".split("").map((ch, i) => (
            <span key={i} style={{ animationDelay: `${1.45 + i * 0.07}s` }}>
              {ch}
            </span>
          ))}
        </span>
        <small>{t("brand.tagline")}</small>
      </div>
      <span className="splash-skip">{t("splash.skip")}</span>
    </div>
  );
}

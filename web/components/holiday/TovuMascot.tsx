import React, { useId } from 'react';
import type { MascotState } from './mascotState.js';

export interface TovuMascotProps {
  /** Rendered width in pixels. Height follows the artwork aspect ratio. */
  size?: number;
  /** Accessible name for the mascot. Pass an empty string for decorative use. */
  label?: string;
  /** Presentation state derived from real investigation data. Default: 'idle'. */
  state?: MascotState;
  className?: string;
}

/**
 * TovuMascot — original TOVU winter investigation companion.
 *
 * Visual cues: ugly Christmas sweater in the TOVU palette (evergreen, crimson,
 * gold), a gold-rimmed investigation monocle, a shield emblem for security, and
 * a knitted beanie. Implemented as inline SVG so it stays crisp at any size and
 * needs no extra build assets.
 *
 * The `state` prop changes the expression and adds a small, tasteful animation.
 * All motion is disabled under `prefers-reduced-motion` (see `retro.css`).
 */
export function TovuMascot({
  size = 160,
  label = 'Tovu, the TOVU investigation companion',
  state = 'idle',
  className,
}: TovuMascotProps) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const sweaterId = `tovu-sweater-${uid}`;
  const faceId = `tovu-face-${uid}`;
  const hatId = `tovu-hat-${uid}`;
  const goldId = `tovu-gold-${uid}`;
  const crimsonId = `tovu-crimson-${uid}`;
  const bodyClip = `tovu-body-${uid}`;

  const closedHappyEyes = state === 'REPRODUCED' || state === 'CONFIRMED';
  const wideEyes = state === 'NEEDS_REVIEW';
  const thinking = state === 'NOT_REPRODUCED';
  const scanning = state === 'scanning';

  return (
    <svg
      width={size}
      height={Math.round(size * 1.05)}
      viewBox="0 0 200 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={['retro-mascot', `retro-mascot--${state.toLowerCase()}`, className ?? '']
        .filter(Boolean)
        .join(' ')}
      data-mascot-state={state}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <linearGradient id={sweaterId} x1="60" y1="106" x2="146" y2="190" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e6b3d" />
          <stop offset="55%" stopColor="#14532d" />
          <stop offset="100%" stopColor="#0e3a1f" />
        </linearGradient>
        <linearGradient id={faceId} x1="100" y1="32" x2="100" y2="108" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="70%" stopColor="#f2f7f2" />
          <stop offset="100%" stopColor="#dde9de" />
        </linearGradient>
        <linearGradient id={hatId} x1="70" y1="14" x2="130" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e6b3d" />
          <stop offset="100%" stopColor="#0e3a1f" />
        </linearGradient>
        <linearGradient id={goldId} x1="80" y1="112" x2="122" y2="150" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="55%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#ca8a04" />
        </linearGradient>
        <linearGradient id={crimsonId} x1="90" y1="2" x2="112" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#b91c1c" />
        </linearGradient>
        <clipPath id={bodyClip}>
          <path d="M100 104C74 104 54 124 52 152C50 176 67 188 100 188C133 188 150 176 148 152C146 124 126 104 100 104Z" />
        </clipPath>
      </defs>

      {/* Ground shadow */}
      <ellipse cx="100" cy="198" rx="48" ry="6" fill="#020604" opacity="0.4" />

      {/* Boots */}
      <rect x="76" y="179" width="21" height="15" rx="7" fill="#0b1a12" stroke="#050a07" strokeWidth="2" />
      <rect x="103" y="179" width="21" height="15" rx="7" fill="#0b1a12" stroke="#050a07" strokeWidth="2" />

      {/* Sleeves and gold mittens (behind the body) */}
      <path d="M64 134C49 132 39 141 35 149" stroke={`url(#${sweaterId})`} strokeWidth="21" strokeLinecap="round" />
      <path d="M136 134C151 132 161 141 165 149" stroke={`url(#${sweaterId})`} strokeWidth="21" strokeLinecap="round" />
      <circle cx="33" cy="152" r="10" fill={`url(#${goldId})`} stroke="#5c4004" strokeWidth="2" />
      <circle cx="167" cy="152" r="10" fill={`url(#${goldId})`} stroke="#5c4004" strokeWidth="2" />

      {/* Ugly Christmas sweater body */}
      <path
        d="M100 104C74 104 54 124 52 152C50 176 67 188 100 188C133 188 150 176 148 152C146 124 126 104 100 104Z"
        fill={`url(#${sweaterId})`}
        stroke="#08130d"
        strokeWidth="3"
      />

      <g clipPath={`url(#${bodyClip})`}>
        {/* Crimson hem band with gold snow dots */}
        <rect x="44" y="174" width="112" height="18" fill="#b91c1c" />
        <rect x="44" y="172" width="112" height="2.5" fill="#eab308" />
        <circle cx="70" cy="183" r="2.1" fill="#fde68a" />
        <circle cx="88" cy="183" r="2.1" fill="#fde68a" />
        <circle cx="106" cy="183" r="2.1" fill="#fde68a" />
        <circle cx="124" cy="183" r="2.1" fill="#fde68a" />
        {/* Gold chevron band */}
        <path
          d="M50 170L66 158L82 170L98 158L114 170L130 158L146 170L153 165"
          stroke="#eab308"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Small cream stitches on the shoulders */}
        <circle cx="67" cy="124" r="1.8" fill="#f5f3e7" opacity="0.85" />
        <circle cx="133" cy="124" r="1.8" fill="#f5f3e7" opacity="0.85" />
      </g>

      {/* Cleanup-confirmed ring around the shield */}
      {state === 'CONFIRMED' && (
        <circle
          className="retro-mascot__confirm-ring"
          cx="100"
          cy="130"
          r="25"
          stroke="#c4f135"
          strokeWidth="2"
          opacity="0.55"
        />
      )}

      {/* Shield emblem */}
      <path
        d="M100 112L113 117.5V130C113 138.5 106.5 144 100 146.8C93.5 144 87 138.5 87 130V117.5L100 112Z"
        fill={`url(#${goldId})`}
        stroke="#5c4004"
        strokeWidth="1.6"
      />
      <path
        d="M94 129.5L98.3 134L106.5 124.5"
        stroke="#14201a"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Ribbed collar */}
      <ellipse cx="100" cy="106" rx="28" ry="8.5" fill="#1e6b3d" stroke="#08130d" strokeWidth="2.5" />
      <path d="M75 107Q100 118 125 107" stroke="#eab308" strokeWidth="2.8" strokeLinecap="round" />

      {/* Head */}
      <ellipse cx="100" cy="70" rx="42" ry="37" fill={`url(#${faceId})`} stroke="#08130d" strokeWidth="3" />

      {/* Beanie */}
      <path
        d="M58 58C60 30 76 14 100 14C124 14 140 30 142 58C128 49 115 46 100 46C85 46 72 49 58 58Z"
        fill={`url(#${hatId})`}
        stroke="#08130d"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Beanie cuff */}
      <path
        d="M59 52C74 43 88 40 100 40C112 40 126 43 141 52L141 61C127 52 114 49 100 49C86 49 73 52 59 61Z"
        fill={`url(#${goldId})`}
        stroke="#5c4004"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Knitted snowflakes on the beanie */}
      <g stroke="#f5f3e7" strokeWidth="1.7" strokeLinecap="round" opacity="0.9">
        <path d="M80 28V36M76.5 30L83.5 34M83.5 30L76.5 34" />
        <path d="M120 28V36M116.5 30L123.5 34M123.5 30L116.5 34" />
      </g>
      {/* Pom-pom */}
      <circle cx="100" cy="13" r="10" fill={`url(#${crimsonId})`} stroke="#5c0f0f" strokeWidth="2" />
      <circle cx="96.5" cy="9.5" r="3" fill="#ffffff" opacity="0.35" />

      {/* Eyebrows */}
      {state === 'NEEDS_REVIEW' ? (
        <>
          <path d="M75 57Q83 52 90 56" stroke="#14201a" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M110 56Q117 52 125 57" stroke="#14201a" strokeWidth="2.2" strokeLinecap="round" />
        </>
      ) : state === 'scanning' ? (
        <>
          <path d="M77 58L89 61" stroke="#14201a" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M123 58L111 61" stroke="#14201a" strokeWidth="2.2" strokeLinecap="round" />
        </>
      ) : thinking ? (
        <>
          <path d="M77 59L89 58" stroke="#14201a" strokeWidth="2" strokeLinecap="round" />
          <path d="M110 55Q117 52 124 57" stroke="#14201a" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M77 60Q83 56.5 89 59.5" stroke="#14201a" strokeWidth="2" strokeLinecap="round" />
          <path d="M111 59.5Q117 56.5 123 60" stroke="#14201a" strokeWidth="2" strokeLinecap="round" />
        </>
      )}

      {/* Eyes */}
      {closedHappyEyes ? (
        <>
          <path
            d="M77 73Q84 66 91 73"
            stroke="#14201a"
            strokeWidth="3.2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M105 73Q112 66 119 73"
            stroke="#14201a"
            strokeWidth="3.2"
            strokeLinecap="round"
            fill="none"
          />
        </>
      ) : (
        <>
          {/* Left eye */}
          <ellipse
            cx="84"
            cy="73"
            rx={wideEyes ? 8 : 7}
            ry={wideEyes ? 9.2 : 8}
            fill="#14201a"
          />
          <circle cx={thinking ? 82.8 : 86.4} cy={thinking ? 68.6 : 70} r={wideEyes ? 3 : 2.5} fill="#ffffff" />
          {wideEyes && <circle cx="81.5" cy="76" r="1.2" fill="#ffffff" opacity="0.55" />}

          {/* Right eye */}
          <ellipse
            cx="112"
            cy="73"
            rx={wideEyes ? 8 : 7}
            ry={wideEyes ? 9.2 : 8}
            fill="#14201a"
          />
          <circle cx={thinking ? 110.8 : 114.4} cy={thinking ? 68.6 : 70} r={wideEyes ? 3 : 2.5} fill="#ffffff" />
          {wideEyes && <circle cx="109.5" cy="76" r="1.2" fill="#ffffff" opacity="0.55" />}
        </>
      )}

      {/* Investigation monocle / magnifier over the right eye */}
      <circle
        className="retro-mascot__lens"
        cx="112"
        cy="73"
        r="15"
        fill="#c4f135"
        fillOpacity={scanning ? 0.2 : 0.12}
        stroke={`url(#${goldId})`}
        strokeWidth="3.5"
      />
      {scanning && (
        <>
          <circle
            className="retro-mascot__scan-ring"
            cx="112"
            cy="73"
            r="18.5"
            stroke="#c4f135"
            strokeWidth="1.4"
            opacity="0.6"
          />
          <line
            className="retro-mascot__scan-line"
            x1="101"
            y1="67"
            x2="123"
            y2="79"
            stroke="#d9ff4d"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.9"
          />
        </>
      )}
      <path d="M101.5 65A13 13 0 0 1 110 59.5" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
      <circle cx="124.5" cy="84.5" r="3.2" fill="#eab308" stroke="#5c4004" strokeWidth="1.2" />
      <path d="M126.5 87L140 101" stroke="#0b2e1a" strokeWidth="6" strokeLinecap="round" />
      <path d="M128.5 89L138 99" stroke="#eab308" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />

      {/* Cheeks and mouth */}
      <ellipse
        cx="72"
        cy="86"
        rx="5.5"
        ry="3.2"
        fill="#b91c1c"
        opacity={state === 'REPRODUCED' ? 0.4 : 0.28}
      />
      <ellipse
        cx="126"
        cy="86"
        rx="5.5"
        ry="3.2"
        fill="#b91c1c"
        opacity={state === 'REPRODUCED' ? 0.4 : 0.28}
      />

      {state === 'REPRODUCED' ? (
        <path d="M88 87Q100 102 112 87" stroke="#14201a" strokeWidth="3.2" strokeLinecap="round" fill="none" />
      ) : state === 'NEEDS_REVIEW' ? (
        <ellipse cx="100" cy="94" rx="4.2" ry="5.2" fill="#14201a" />
      ) : state === 'scanning' ? (
        <circle cx="100" cy="94" r="3.4" stroke="#14201a" strokeWidth="2.4" fill="none" />
      ) : thinking ? (
        <path d="M92 92Q100 94.5 108 90.5" stroke="#14201a" strokeWidth="3" strokeLinecap="round" fill="none" />
      ) : (
        <path d="M92 90Q100 97 108 90" stroke="#14201a" strokeWidth="3" strokeLinecap="round" fill="none" />
      )}

      {/* NEEDS_REVIEW alert badge */}
      {state === 'NEEDS_REVIEW' && (
        <g className="retro-mascot__alert">
          <circle cx="160" cy="44" r="12" fill="#b91c1c" stroke="#fde68a" strokeWidth="2" />
          <path d="M160 37V45" stroke="#fff7ed" strokeWidth="3" strokeLinecap="round" />
          <circle cx="160" cy="50" r="1.8" fill="#fff7ed" />
        </g>
      )}

      {/* REPRODUCED sparkles */}
      {state === 'REPRODUCED' && (
        <>
          <path
            className="retro-mascot__sparkle retro-mascot__sparkle--a"
            d="M34 44L37 50L43 53L37 56L34 62L31 56L25 53L31 50Z"
            fill="#fde047"
          />
          <path
            className="retro-mascot__sparkle retro-mascot__sparkle--b"
            d="M166 108L168 112L172 114L168 116L166 120L164 116L160 114L164 112Z"
            fill="#c4f135"
          />
        </>
      )}

      {/* NOT_REPRODUCED thought dots */}
      {thinking && (
        <g fill="#dbe7de">
          <circle className="retro-mascot__thought retro-mascot__thought--a" cx="154" cy="62" r="3.2" />
          <circle className="retro-mascot__thought retro-mascot__thought--b" cx="162" cy="53" r="2.4" />
          <circle className="retro-mascot__thought retro-mascot__thought--c" cx="168" cy="44" r="1.7" />
        </g>
      )}

      {/* CONFIRMED check sparkle */}
      {state === 'CONFIRMED' && (
        <path
          className="retro-mascot__confirm-sparkle"
          d="M158 42L161 48L167 51L161 54L158 60L155 54L149 51L155 48Z"
          fill="#c4f135"
        />
      )}
    </svg>
  );
}

export default TovuMascot;

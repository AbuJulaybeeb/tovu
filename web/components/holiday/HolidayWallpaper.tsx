import React, { useId } from 'react';

/**
 * HolidayWallpaper — original TOVU winter wallpaper for the Holiday desktop.
 *
 * A low-light evergreen night scene with a snowy cabin, pine silhouettes,
 * a string of Christmas lights and a subtle TOVU wordmark. It sits behind the
 * desktop icons and windows, so it stays dark and calm for readability.
 */
export function HolidayWallpaper() {
  const uid = useId().replace(/:/g, '');
  const skyId = `hw-sky-${uid}`;
  const hillFarId = `hw-hill-far-${uid}`;
  const hillNearId = `hw-hill-near-${uid}`;
  const moonGlowId = `hw-moon-${uid}`;
  const cabinGlowId = `hw-cabin-glow-${uid}`;
  const snowId = `hw-snow-${uid}`;
  const lightsId = `hw-lights-${uid}`;

  const pines: Array<{ x: number; y: number; s: number; o?: number }> = [
    { x: 54, y: 742, s: 1.18 },
    { x: 132, y: 760, s: 0.92, o: 0.92 },
    { x: 228, y: 735, s: 1.04 },
    { x: 318, y: 765, s: 0.82, o: 0.9 },
    { x: 1118, y: 760, s: 0.78, o: 0.9 },
    { x: 1216, y: 730, s: 1.06 },
    { x: 1310, y: 752, s: 1.22 },
    { x: 1402, y: 772, s: 0.9, o: 0.9 },
    { x: 990, y: 748, s: 0.66, o: 0.82 },
  ];

  return (
    <svg
      className="holiday-wallpaper"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={skyId} x1="720" y1="0" x2="720" y2="900" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#040b08" />
          <stop offset="42%" stopColor="#0b2216" />
          <stop offset="72%" stopColor="#143626" />
          <stop offset="100%" stopColor="#0a1d14" />
        </linearGradient>
        <radialGradient id={moonGlowId} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.34" />
          <stop offset="42%" stopColor="#eab308" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#eab308" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={hillFarId} x1="720" y1="550" x2="720" y2="780" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1b4430" />
          <stop offset="100%" stopColor="#0d271a" />
        </linearGradient>
        <linearGradient id={hillNearId} x1="720" y1="660" x2="720" y2="900" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1f4a35" />
          <stop offset="100%" stopColor="#0a1c13" />
        </linearGradient>
        <linearGradient id={snowId} x1="720" y1="740" x2="720" y2="900" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#dbece1" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#9fc0ab" stopOpacity="0.06" />
        </linearGradient>
        <radialGradient id={cabinGlowId} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde047" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#eab308" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#eab308" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={lightsId} x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#eab308" />
          <stop offset="50%" stopColor="#c4f135" />
          <stop offset="100%" stopColor="#ef4444" />
        </linearGradient>
      </defs>

      {/* Night sky */}
      <rect width="1440" height="900" fill={`url(#${skyId})`} />

      {/* Moon bloom */}
      <circle cx="828" cy="164" r="220" fill={`url(#${moonGlowId})`} />
      <circle cx="828" cy="164" r="50" fill="#fef3c7" opacity="0.86" />
      <circle cx="845" cy="149" r="48" fill="#0b2216" opacity="0.88" />

      {/* Faint snow stars */}
      <g fill="#f4faf6">
        <circle cx="184" cy="118" r="1.5" opacity="0.55" />
        <circle cx="342" cy="84" r="1.1" opacity="0.4" />
        <circle cx="512" cy="152" r="1.4" opacity="0.45" />
        <circle cx="676" cy="96" r="1.2" opacity="0.5" />
        <circle cx="824" cy="166" r="1.6" opacity="0.4" />
        <circle cx="948" cy="78" r="1.2" opacity="0.55" />
        <circle cx="1050" cy="228" r="1.1" opacity="0.35" />
        <circle cx="1316" cy="112" r="1.4" opacity="0.45" />
        <circle cx="1394" cy="252" r="1.1" opacity="0.35" />
        <circle cx="78" cy="286" r="1.2" opacity="0.35" />
        <circle cx="436" cy="264" r="1" opacity="0.3" />
        <circle cx="764" cy="300" r="1.3" opacity="0.32" />
        <circle cx="1210" cy="330" r="1" opacity="0.3" />
      </g>

      {/* String of Christmas lights across the upper sky */}
      <path
        d="M40 172Q360 258 720 190Q1080 124 1400 208"
        stroke="#08140e"
        strokeWidth="2"
        fill="none"
        opacity="0.9"
      />
      {[120, 260, 410, 560, 705, 855, 1000, 1145, 1285].map((x, index) => {
        const y = index < 5 ? 185 + Math.sin(index * 0.9) * 18 : 176 + Math.cos(index) * 14;
        const colors = ['#fde047', '#ef4444', '#c4f135', '#facc15'];
        const color = colors[index % colors.length];
        return (
          <g key={x}>
            <circle cx={x} cy={y} r="12" fill={color} opacity="0.14" />
            <circle cx={x} cy={y + 6} r="4.2" fill={color} opacity="0.88" />
          </g>
        );
      })}

      {/* Far hills */}
      <path
        d="M0 640C180 560 310 606 470 580C650 550 760 610 930 592C1110 574 1250 612 1440 566V900H0Z"
        fill={`url(#${hillFarId})`}
      />
      <path
        d="M0 662C180 590 320 636 480 612C660 584 790 640 950 624C1140 604 1280 646 1440 604V900H0Z"
        fill="#143b2a"
        opacity="0.6"
      />

      {/* Mid-ground snow drift */}
      <path
        d="M0 736C230 680 420 720 660 704C900 688 1100 726 1440 678V900H0Z"
        fill={`url(#${hillNearId})`}
      />

      {/* Cabin on the right hill */}
      <g>
        <circle cx="1038" cy="752" r="150" fill={`url(#${cabinGlowId})`} />
        <rect x="1002" y="742" width="74" height="48" rx="4" fill="#0c2016" stroke="#06110b" strokeWidth="2.5" />
        <path d="M992 746L1039 704L1086 746Z" fill="#e8f1ea" opacity="0.88" />
        <path d="M992 746L1086 746L1078 756L1000 756Z" fill="#0b1c13" opacity="0.85" />
        <rect x="1062" y="712" width="11" height="26" rx="2" fill="#0a1811" />
        <circle cx="1067" cy="704" r="8" fill="#dbece1" opacity="0.16" />
        <rect x="1018" y="756" width="15" height="15" rx="2" fill="#fde047" />
        <rect x="1044" y="756" width="15" height="15" rx="2" fill="#fde047" opacity="0.85" />
        <rect x="1030" y="768" width="14" height="22" rx="2" fill="#07130d" />
        <path d="M1003 778Q1039 770 1075 778" stroke="#dbece1" strokeWidth="4" strokeLinecap="round" opacity="0.55" />
      </g>

      {/* Pine silhouettes with snow caps */}
      {pines.map(({ x, y, s, o = 1 }) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${s})`} opacity={o}>
          <rect x="-4" y="-8" width="8" height="34" rx="3" fill="#07130d" />
          <path d="M0 -122L38 -58H22L48 -4H-48L-22 -58H-38Z" fill="#0b2418" stroke="#06110b" strokeWidth="2" />
          <path d="M0 -122L38 -58H22L14 -52H-14L-22 -58H-38Z" fill="#dbece1" opacity="0.42" />
          <path d="M0 -78L28 -30H18L8 -25H-8L-18 -30H-28Z" fill="#dbece1" opacity="0.26" />
          <circle cx="0" cy="-92" r="3.4" fill="#eab308" opacity="0.75" />
          <circle cx="-12" cy="-58" r="2.6" fill="#ef4444" opacity="0.75" />
          <circle cx="13" cy="-46" r="2.4" fill="#c4f135" opacity="0.7" />
        </g>
      ))}

      {/* Foreground snow */}
      <path
        d="M0 820C240 774 470 802 720 788C980 772 1200 806 1440 770V900H0Z"
        fill={`url(#${snowId})`}
      />
      <path
        d="M0 858C270 826 520 846 760 834C1000 822 1230 846 1440 820V900H0Z"
        fill="#dbece1"
        opacity="0.1"
      />

      {/* Subtle TOVU wordmark in the snow */}
      <text
        x="1380"
        y="786"
        textAnchor="end"
        fontFamily="Syne, 'Plus Jakarta Sans', sans-serif"
        fontWeight="800"
        fontSize="54"
        letterSpacing="-1.5"
        fill="#f4faf6"
        opacity="0.14"
      >
        tovu.
      </text>
    </svg>
  );
}

export default HolidayWallpaper;

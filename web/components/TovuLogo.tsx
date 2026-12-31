import React from 'react';

interface TovuLogoProps {
  /** Height of the emblem in pixels; the lettering scales with it. */
  size?: number;
  /** The emblem's dark greens vanish on dark surfaces, so those get the light version. */
  onDark?: boolean;
  /** Extra classes for the lettering, e.g. to hide it on small screens. */
  letteringClassName?: string;
}

/** TOVU wordmark: the emblem is the T, followed by "ovu". */
export function TovuLogo({ size = 32, onDark = false, letteringClassName = '' }: TovuLogoProps) {
  return (
    <span role="img" aria-label="TOVU" className="inline-flex shrink-0 items-end leading-none">
      <img
        src={onDark ? '/tovu-mark-on-dark.png' : '/tovu-mark.png'}
        alt=""
        width={Math.round((size * 230) / 192)}
        height={size}
      />
      <span
        aria-hidden="true"
        className={`font-extrabold ${onDark ? 'text-[#F5F7F6]' : 'text-[#0A0D0B]'} ${letteringClassName}`}
        style={{
          fontFamily: "'Syne', sans-serif",
          fontSize: size * 0.62,
          letterSpacing: '-0.02em',
          // Tuck the "o" under the emblem's tail and stand the letters on the foot of the T.
          marginLeft: size * -0.1,
          marginBottom: size * -0.08,
        }}
      >
        ovu<span className={onDark ? 'text-[#C4F135]' : 'text-[#65A30D]'}>.</span>
      </span>
    </span>
  );
}

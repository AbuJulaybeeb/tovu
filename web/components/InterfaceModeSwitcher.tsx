import React from 'react';

export type InterfaceMode = 'modern' | 'holiday';

export const INTERFACE_MODE_STORAGE_KEY = 'tovu:interface-mode';

interface InterfaceModeSwitcherProps {
  /** Active interface mode. */
  mode: InterfaceMode;
  /** Called with the newly selected mode. */
  onChange: (mode: InterfaceMode) => void;
  /** `modern` renders the Core pill switcher; `holiday` renders inside the `.retro-os` surface. */
  variant: InterfaceMode;
  /** Dark canvas flag for the modern variant only. */
  darkMode?: boolean;
  className?: string;
}

const MODES: Array<{ id: InterfaceMode; label: string; shortLabel: string }> = [
  { id: 'holiday', label: '1998 Holiday', shortLabel: '1998' },
  { id: 'modern', label: 'Modern Curve', shortLabel: 'Curve' },
];

/**
 * Segmented control for switching between the Modern Curve Workspace and the
 * Holiday workspace. State lives in `App.tsx`; this component is only UI.
 * Holiday classes are scoped in `holiday/retro.css`; Core uses Tailwind.
 */
export function InterfaceModeSwitcher({
  mode,
  onChange,
  variant,
  darkMode = false,
  className,
}: InterfaceModeSwitcherProps) {
  const isHoliday = variant === 'holiday';

  return (
    <div
      role="group"
      aria-label="Interface mode"
      className={
        isHoliday
          ? ['retro-mode-tabs', className ?? ''].filter(Boolean).join(' ')
          : [
              'inline-flex shrink-0 items-center rounded-full border p-0.5 text-xs font-semibold',
              darkMode ? 'border-white/15 bg-white/5' : 'border-black/10 bg-black/[0.04]',
              className ?? '',
            ]
              .filter(Boolean)
              .join(' ')
      }
    >
      {MODES.map((m) => {
        const active = mode === m.id;
        if (isHoliday) {
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(m.id)}
              className="retro-mode-tabs__btn"
            >
              {m.label}
            </button>
          );
        }
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(m.id)}
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full px-2.5 text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#84cc16] ${
              active
                ? 'bg-[#C4F135] text-[#0A0D0B] shadow-sm'
                : darkMode
                  ? 'text-white/65 hover:text-white'
                  : 'text-[#4B5550] hover:text-[#0A0D0B]'
            }`}
          >
            <span className="hidden sm:inline">{m.label}</span>
            <span className="sm:hidden">{m.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

export default InterfaceModeSwitcher;

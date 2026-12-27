import React from 'react';
import './retro.css';

export type RetroButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type RetroButtonSize = 'sm' | 'md' | 'lg';

/**
 * RetroButton — shared button for the Holiday workspace.
 *
 * Wraps a native <button> and adds premium Holiday surfaces, interaction
 * states and a loading guard. The `Retro` name is kept for compatibility.
 * Use `iconOnly` with `aria-label` for square icon buttons.
 *
 * @example
 * <RetroButton variant="primary" icon={<Play size={14} />} onClick={run}>
 *   Run 3× sandbox
 * </RetroButton>
 *
 * @example
 * <RetroButton variant="ghost" iconOnly aria-label="Refresh" tooltip="Refresh live data" icon={<RefreshCw size={14} />} />
 */
export interface RetroButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual weight of the button. Default: 'secondary'. */
  variant?: RetroButtonVariant;
  /** Height and padding preset. Default: 'md'. */
  size?: RetroButtonSize;
  /** Square icon-only button. Always supply `aria-label` when true. */
  iconOnly?: boolean;
  /** Leading icon (hidden while loading; replaced by a spinner). */
  icon?: React.ReactNode;
  /** Trailing icon. */
  iconRight?: React.ReactNode;
  /** Shows a spinner and blocks clicks while true. */
  loading?: boolean;
  /** Optional tooltip text shown on hover and keyboard focus. */
  tooltip?: string;
  /** Renders as a pressed toggle button. */
  pressed?: boolean;
  /** Ref forwarding for focus management. */
  buttonRef?: React.Ref<HTMLButtonElement>;
}

export function RetroButton({
  variant = 'secondary',
  size = 'md',
  iconOnly = false,
  icon,
  iconRight,
  loading = false,
  tooltip,
  pressed,
  disabled,
  className,
  children,
  type = 'button',
  buttonRef,
  ...rest
}: RetroButtonProps) {
  const classes = [
    'retro-btn',
    `retro-btn--${variant}`,
    size !== 'md' ? `retro-btn--${size}` : '',
    iconOnly ? 'retro-btn--icon' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      {...rest}
      ref={buttonRef}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-pressed={pressed}
      data-loading={loading ? 'true' : undefined}
      data-pressed={pressed === true ? 'true' : undefined}
      data-tooltip={tooltip}
      title={undefined}
    >
      {loading ? (
        <span className="retro-btn__spinner" aria-hidden="true" />
      ) : icon ? (
        <span className="retro-btn__icon" aria-hidden="true" style={{ display: 'inline-flex' }}>
          {icon}
        </span>
      ) : null}
      {!iconOnly && children}
      {iconRight && !iconOnly ? (
        <span className="retro-btn__icon" aria-hidden="true" style={{ display: 'inline-flex' }}>
          {iconRight}
        </span>
      ) : null}
    </button>
  );
}

export default RetroButton;

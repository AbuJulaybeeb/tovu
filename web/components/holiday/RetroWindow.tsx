import React, { useId } from 'react';
import { Minus, X } from 'lucide-react';
import './retro.css';

/**
 * RetroWindow — reusable Holiday workspace panel.
 *
 * Shared foundation for the desktop windows built in Issue #14. The name is
 * kept for compatibility; visually it is a modern dark glass panel, not a
 * literal retro OS window. It does not manage stacking, dragging or resizing
 * on its own; it only exposes hooks for a future window manager.
 *
 * The component must be rendered inside an element with `.retro-os` (see
 * `HolidayShell` or `retro.css`) so the scoped tokens apply.
 *
 * @example
 * <RetroWindow
 *   title="Investigation Centre"
 *   icon={<Search size={14} />}
 *   active={activeId === 'investigations'}
 *   onMinimize={() => minimize('investigations')}
 *   onClose={() => close('investigations')}
 * >
 *   <p>Window content</p>
 * </RetroWindow>
 */
export interface RetroWindowProps {
  /** Title shown in the title bar. */
  title: string;
  /** Optional icon shown before the title. */
  icon?: React.ReactNode;
  /** Window content. */
  children: React.ReactNode;
  /** `false` renders the muted, inactive title bar. Default: true. */
  active?: boolean;
  /** Called when the minimize control is activated. The control is hidden when omitted. */
  onMinimize?: () => void;
  /** Called when the close control is activated. The control is hidden when omitted. */
  onClose?: () => void;
  /** Set by a future window manager while the window is being dragged. */
  dragging?: boolean;
  /** Enables CSS resize handles for a future resizable window. Default: false. */
  resizable?: boolean;
  /** Attach pointer handlers to the title bar for future drag support. */
  onTitleBarPointerDown?: (event: React.PointerEvent<HTMLDivElement>) => void;
  /** Remove default body padding (for tables, terminals and list views). Default: false. */
  flush?: boolean;
  /** Use the darker inset body background. Default: false. */
  sunken?: boolean;
  /** Extra classes for the outer window element. */
  className?: string;
  /** Extra classes for the content area. */
  bodyClassName?: string;
  /** Inline styles for the outer window element (e.g. position from a window manager). */
  style?: React.CSSProperties;
}

export function RetroWindow({
  title,
  icon,
  children,
  active = true,
  onMinimize,
  onClose,
  dragging = false,
  resizable = false,
  onTitleBarPointerDown,
  flush = false,
  sunken = false,
  className,
  bodyClassName,
  style,
}: RetroWindowProps) {
  const titleId = useId();

  const bodyClasses = [
    'retro-window__body',
    flush ? 'retro-window__body--flush' : '',
    sunken ? 'retro-window__body--sunken' : '',
    bodyClassName ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleTitleBarPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!onTitleBarPointerDown) return;
    if (event.button !== 0) return;
    // Never start a drag from a control inside the title bar.
    const target = event.target as Element | null;
    if (target?.closest?.('button, a, input, select, textarea, [role="button"]')) return;
    onTitleBarPointerDown(event);
  };

  return (
    <section
      className={['retro-window', className ?? ''].filter(Boolean).join(' ')}
      style={style}
      role="region"
      aria-labelledby={titleId}
      data-active={active ? 'true' : 'false'}
      data-inactive={active ? 'false' : 'true'}
      data-dragging={dragging ? 'true' : undefined}
      data-resizable={resizable ? 'true' : undefined}
    >
      <div
        className="retro-window__titlebar"
        onPointerDown={onTitleBarPointerDown ? handleTitleBarPointerDown : undefined}
      >
        <h2 id={titleId} className="retro-window__title">
          {icon ? (
            <span className="retro-window__title-icon" aria-hidden="true">
              {icon}
            </span>
          ) : null}
          <span className="retro-window__title-text">{title}</span>
        </h2>

        <div className="retro-window__controls">
          {onMinimize ? (
            <button
              type="button"
              className="retro-window__control"
              onClick={onMinimize}
              aria-label={`Minimize ${title}`}
            >
              <Minus size={12} strokeWidth={2.75} aria-hidden="true" />
            </button>
          ) : null}
          {onClose ? (
            <button
              type="button"
              className="retro-window__control retro-window__control--close"
              onClick={onClose}
              aria-label={`Close ${title}`}
            >
              <X size={12} strokeWidth={2.75} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      <div className={bodyClasses}>{children}</div>
    </section>
  );
}

export default RetroWindow;

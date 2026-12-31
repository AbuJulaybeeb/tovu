import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  ExternalLink,
  FileText,
  FolderGit2,
  Gift,
  Layers,
  LayoutGrid,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { SandboxTelemetry } from '../../../shared/types.js';
import { AccountButton, useLogOut } from '../../auth.js';
import { TovuLogo } from '../TovuLogo.js';

export type CurveSection = 'overview' | 'telemetry' | 'evidence' | 'integrations' | 'reports';

const SECTIONS: Array<{ id: CurveSection; label: string; icon: LucideIcon }> = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'telemetry', label: 'Live telemetry', icon: Activity },
  { id: 'evidence', label: 'Evidence room', icon: ShieldCheck },
  { id: 'integrations', label: 'Connectors', icon: Layers },
  { id: 'reports', label: 'Reports', icon: FileText },
];

const REPOSITORY_URL = 'https://github.com/AbuJulaybeeb/tovu';
const DRAWER_CLOSES_AT = '(min-width: 1024px)';
const ROOMY = '(min-width: 1280px)';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4F135]';

export interface SidebarProps {
  section: CurveSection;
  onSection: (section: CurveSection) => void;
  /** Reports waiting for a person to approve or quarantine them. */
  awaitingReview: number;
  onBackToLanding: () => void;
  onHolidayMode: () => void;
  /** Mode switcher drawn for the sidebar, which is dark in both themes. */
  modeSwitcher: React.ReactNode;
  telemetry: SandboxTelemetry | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/** One row of the sidebar: icon and label, or only the icon with a tooltip when collapsed. */
function Item({
  icon: Icon,
  label,
  collapsed,
  current,
  count = 0,
  trailing: Trailing,
  href,
  onClick,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  collapsed: boolean;
  current?: boolean;
  count?: number;
  trailing?: LucideIcon;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const name = count > 0 ? `${label}, ${count} waiting for review` : label;
  const className = `group relative flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer disabled:cursor-wait disabled:opacity-60 ${FOCUS} ${
    collapsed ? 'justify-center' : ''
  } ${current ? 'bg-[#C4F135] text-[#0A0D0B]' : 'text-white/75 hover:bg-white/5 hover:text-white'}`;
  const content = (
    <>
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {collapsed ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-full z-10 ml-3 hidden whitespace-nowrap rounded-lg border border-white/15 bg-[#181D1A] px-2.5 py-1.5 text-xs text-white shadow-xl group-hover:block group-focus-visible:block"
        >
          {name}
        </span>
      ) : (
        <span className="flex-1 truncate">{label}</span>
      )}
      {count > 0 ? (
        <span
          aria-hidden="true"
          className={`min-w-5 rounded-full bg-rose-500 px-1.5 py-0.5 text-center text-[10px] font-bold leading-none text-white ${
            collapsed ? 'absolute -right-0.5 -top-0.5' : ''
          }`}
        >
          {count}
        </span>
      ) : null}
      {Trailing && !collapsed ? <Trailing className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" /> : null}
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" aria-label={`${label} (opens in a new tab)`} className={className} onClick={onClick}>
      {content}
    </a>
  ) : (
    <button type="button" aria-label={name} aria-current={current ? 'page' : undefined} className={className} onClick={onClick} disabled={disabled}>
      {content}
    </button>
  );
}

function Heading({ children, collapsed }: { children: string; collapsed: boolean }) {
  return collapsed ? (
    <hr className="mx-3 mb-2 border-white/10" />
  ) : (
    <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-white/55">{children}</p>
  );
}

function SidebarBody({
  section,
  onSection,
  awaitingReview,
  onBackToLanding,
  onHolidayMode,
  modeSwitcher,
  telemetry,
  darkMode,
  onToggleDarkMode,
  collapsed,
  headerAction,
  inDrawer = false,
}: SidebarProps & { collapsed: boolean; headerAction: React.ReactNode; inDrawer?: boolean }) {
  const { signedIn, busy, error, logOut } = useLogOut();
  const runner = !telemetry
    ? 'Checking…'
    : telemetry.runnerOnline
      ? `${telemetry.runnerNetworkBlocked ? 'Air-gapped' : 'Network open'} · ${telemetry.runnerEnvKeysCount} keys`
      : 'Offline';

  return (
    <div className="flex h-full select-none flex-col bg-[#090B0A] text-white">
      <div className={`flex shrink-0 items-center gap-2 p-4 ${collapsed ? 'flex-col' : 'justify-between'}`}>
        <button type="button" onClick={onBackToLanding} aria-label="TOVU, back to the landing page" className={`cursor-pointer rounded-lg ${FOCUS}`}>
          <TovuLogo size={collapsed ? 32 : 36} onDark letteringClassName={collapsed ? 'hidden' : ''} />
        </button>
        {headerAction}
      </div>

      <div className={`min-h-0 flex-1 space-y-5 px-3 pb-3 ${collapsed ? 'overflow-y-auto [@media(min-height:640px)]:overflow-visible' : 'overflow-y-auto'}`}>
        {collapsed ? (
          <Item icon={Gift} label="Switch to 1998 Holiday" collapsed onClick={onHolidayMode} />
        ) : (
          <div>
            <Heading collapsed={false}>Interface</Heading>
            <div className="px-1">{modeSwitcher}</div>
          </div>
        )}

        <div>
          <Heading collapsed={collapsed}>Workspace</Heading>
          <nav aria-label="Workspace" className="space-y-1">
            {SECTIONS.map((item) => (
              <Item
                key={item.id}
                icon={item.icon}
                label={item.label}
                collapsed={collapsed}
                current={section === item.id}
                count={item.id === 'evidence' ? awaitingReview : 0}
                onClick={() => onSection(item.id)}
              />
            ))}
          </nav>
        </div>

        <div>
          <Heading collapsed={collapsed}>Resources</Heading>
          <div className="space-y-1">
            <Item icon={BookOpen} label="Landing page" collapsed={collapsed} trailing={ArrowRight} onClick={onBackToLanding} />
            <Item icon={FolderGit2} label="GitHub repo" collapsed={collapsed} trailing={ExternalLink} href={REPOSITORY_URL} />
          </div>
        </div>
      </div>

      <div className="shrink-0 space-y-1 border-t border-white/10 p-3">
        {collapsed ? null : (
          <div className="flex items-center gap-2.5 px-3 pb-2" title="The isolated machine that runs untrusted tests">
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${telemetry?.runnerOnline ? 'bg-[#C4F135]' : 'bg-amber-400'}`}
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">TOVU Runner</p>
              <p className="truncate text-[11px] text-white/60">{runner}</p>
            </div>
          </div>
        )}
        <Item icon={darkMode ? Sun : Moon} label={darkMode ? 'Light theme' : 'Dark theme'} collapsed={collapsed} onClick={onToggleDarkMode} />
        {signedIn ? (
          <Item icon={LogOut} label={busy ? 'Logging out…' : 'Log out'} collapsed={collapsed} onClick={() => void logOut()} disabled={busy} />
        ) : null}
        {error ? (
          <p role="alert" className="px-3 text-[11px] text-rose-300">
            {error}
          </p>
        ) : null}
        {/* Clerk opens outside the drawer, where an open dialog would cover it; the top bar has it there. */}
        {inDrawer ? null : (
          <div className={`flex min-h-10 items-center ${collapsed ? 'justify-center' : 'px-2'}`}>
            <AccountButton
              className={`min-h-10 w-full cursor-pointer whitespace-nowrap rounded-xl bg-[#C4F135] text-xs font-bold text-[#0A0D0B] ${collapsed ? 'px-1' : 'px-3'} ${FOCUS}`}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** Column from 1024px up. Icons only on small laptops, unless the visitor chooses otherwise. */
export function DesktopSidebar(props: SidebarProps) {
  const roomy = useMediaQuery(ROOMY);
  const [choice, setChoice] = useState<boolean | null>(null);
  const collapsed = choice ?? !roomy;
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';

  return (
    <aside
      aria-label="Sidebar"
      className={`sticky top-0 z-20 hidden h-dvh shrink-0 transition-[width] duration-200 motion-reduce:transition-none lg:block ${
        collapsed ? 'w-[76px]' : 'w-[240px]'
      }`}
    >
      <SidebarBody
        {...props}
        collapsed={collapsed}
        headerAction={
          <button
            type="button"
            onClick={() => setChoice(!collapsed)}
            aria-label={label}
            aria-expanded={!collapsed}
            title={label}
            className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white ${FOCUS}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </button>
        }
      />
    </aside>
  );
}

/**
 * Slide-in menu below 1024px. A modal <dialog> keeps focus inside, closes on Escape, hides the page
 * from screen readers and returns focus to the button that opened it.
 */
export function MobileSidebar({ open, onClose, ...props }: SidebarProps & { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const wide = useMediaQuery(DRAWER_CLOSES_AT);

  useEffect(() => {
    if (wide && open) onClose();
  }, [wide, open, onClose]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    dialog.showModal();
    const { overflow } = document.documentElement.style;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = overflow;
      dialog.close();
    };
  }, [open]);

  const closing =
    <A extends unknown[]>(action: (...args: A) => void) =>
    (...args: A) => {
      onClose();
      action(...args);
    };

  return (
    <dialog
      ref={ref}
      id="workspace-menu"
      aria-modal="true"
      aria-label="Menu"
      className="sidebar-drawer lg:hidden"
      onClose={onClose}
      // The dialog fills its box, so a click on the element itself is a click on the backdrop.
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      {open ? (
        <SidebarBody
          {...props}
          onSection={closing(props.onSection)}
          onBackToLanding={closing(props.onBackToLanding)}
          onHolidayMode={closing(props.onHolidayMode)}
          modeSwitcher={<div onClick={onClose}>{props.modeSwitcher}</div>}
          collapsed={false}
          inDrawer
          headerAction={
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg hover:bg-white/10 ${FOCUS}`}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          }
        />
      ) : null}
    </dialog>
  );
}

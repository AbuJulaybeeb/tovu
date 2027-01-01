import type { InterfaceMode } from './components/InterfaceModeSwitcher.js';
import type { CurveSection } from './components/workspace/Sidebar.js';

/** Which page shows. Every one has its own address, so reload, Back and shared links work. */
export interface Route {
  mode: InterfaceMode;
  view: 'landing' | 'app';
  section: CurveSection;
}

const SECTION_PATHS: Record<CurveSection, string> = {
  overview: '/app',
  telemetry: '/app/telemetry',
  evidence: '/app/evidence',
  integrations: '/app/connectors',
  reports: '/app/reports',
};

export function pathOf({ mode, view, section }: Route): string {
  if (mode === 'holiday') return '/holiday';
  return view === 'app' ? SECTION_PATHS[section] : '/';
}

export function routeOf(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  // Modern Curve's dashboard waits behind Holiday, for when the visitor switches back.
  if (path === '/holiday') return { mode: 'holiday', view: 'app', section: 'overview' };
  const section = (Object.keys(SECTION_PATHS) as CurveSection[]).find((s) => SECTION_PATHS[s] === path);
  if (section) return { mode: 'modern', view: 'app', section };
  return { mode: 'modern', view: path.startsWith('/app/') ? 'app' : 'landing', section: 'overview' };
}

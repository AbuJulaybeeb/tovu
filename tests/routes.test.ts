import { describe, expect, it } from 'vitest';
import { pathOf, routeOf } from '../web/routes.js';

describe('page addresses', () => {
  it('bring every page back after a reload', () => {
    for (const path of ['/', '/app', '/app/telemetry', '/app/evidence', '/app/connectors', '/app/reports', '/holiday']) {
      expect(pathOf(routeOf(path))).toBe(path);
    }
  });

  it('forgive a trailing slash, and send unknown ones somewhere sensible', () => {
    expect(pathOf(routeOf('/app/reports/'))).toBe('/app/reports');
    expect(pathOf(routeOf('/app/nope'))).toBe('/app');
    expect(pathOf(routeOf('/nope'))).toBe('/');
  });
});

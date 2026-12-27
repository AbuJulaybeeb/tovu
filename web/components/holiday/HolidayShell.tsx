import React from 'react';
import { HolidayDesktop, type HolidayDesktopProps } from './HolidayDesktop.js';

/**
 * Compatibility wrapper from Issue #13.
 * The Holiday experience now renders `HolidayDesktop`; keep this export so
 * older imports continue to work.
 */
export function HolidayShell(props: HolidayDesktopProps) {
  return <HolidayDesktop {...props} />;
}

export default HolidayShell;

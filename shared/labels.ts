import type { Investigation } from './types.js';

type Source = Pick<Investigation, 'issueUrl'>;

export const isPullRequest = (inv: Source): boolean => /\/pull\/\d+$/.test(inv.issueUrl);

/** What the two sets of runs compare: two releases, or the code before and after a pull request. */
export function sidesOf(inv: Source): { before: string; after: string } {
  return isPullRequest(inv)
    ? { before: 'Before this PR', after: 'With this PR' }
    : { before: 'Reported version', after: 'Latest version' };
}

/** Releases read as `v1.2.3`. A commit or a pull request already says what it is. */
export const showVersion = (version: string): string => (/^\d/.test(version) ? `v${version}` : version);

import type { Verdict } from '../shared/types.js';

export interface CuratedGitHubIssue {
  id: string;
  repository: string;
  issueNumber: number;
  issueUrl: string;
  packageName: string;
  reportedVersion: string;
  fixedVersion: string | null;
  title: string;
  /** What the maintainers' own answer implies, fixed before any AI run. */
  expectedVerdict: Verdict;
  expectedFixedInLatest: boolean;
  notes: string;
  reproSnippet: string;
}

/**
 * 10 closed public GitHub issues for the real-world validation (#24): seven bugs that show up when
 * the package is required in plain Node.js, and three controls that TOVU should decline.
 * `reproSnippet` is a hand-written check of the reported symptom; it is empty for the controls.
 * The published score comes from infra/validate-curated.ts, which gives TOVU only the issue URL.
 */
export const CURATED_JS_ISSUES: CuratedGitHubIssue[] = [
  {
    id: 'real-01-qs-669',
    repository: 'ljharb/qs',
    issueNumber: 669,
    issueUrl: 'https://github.com/ljharb/qs/issues/669',
    packageName: 'qs',
    reportedVersion: '6.17.1',
    fixedVersion: '6.17.2',
    title: '`parse`: a `[]` value after plain duplicates that overflowed `arrayLimit` is merged into index 0 instead of appended',
    expectedVerdict: 'REPRODUCED',
    expectedFixedInLatest: true,
    notes: 'Wrong value.',
    reproSnippet: [
      'Version: 6.17.1',
      '```js',
      'const qs = require(\'qs\');',
      'const { a } = qs.parse(\'a=x&a=y&a[]=z\', { arrayLimit: 1 });',
      'if (a[0] !== \'x\' || a[2] !== \'z\') throw new Error(\'z was merged into index 0: \' + JSON.stringify(a));',
      '```',
    ].join('\n'),
  },
  {
    id: 'real-02-qs-634',
    repository: 'ljharb/qs',
    issueNumber: 634,
    issueUrl: 'https://github.com/ljharb/qs/issues/634',
    packageName: 'qs',
    reportedVersion: '6.15.3',
    fixedVersion: null,
    title: 'parse: decodeDotInKeys does not decode lowercase percent-encoded dots',
    expectedVerdict: 'REPRODUCED',
    expectedFixedInLatest: true,
    notes: 'Wrong value.',
    reproSnippet: [
      'Version: 6.15.3',
      '```js',
      'const qs = require(\'qs\');',
      'const out = qs.parse(\'name%252eobj.first%252ename=John\', { decodeDotInKeys: true });',
      'if (!out[\'name.obj\']) throw new Error(\'lowercase %2e was not decoded: \' + JSON.stringify(out));',
      '```',
    ].join('\n'),
  },
  {
    id: 'real-03-validator-2940',
    repository: 'validatorjs/validator.js',
    issueNumber: 2940,
    issueUrl: 'https://github.com/validatorjs/validator.js/issues/2940',
    packageName: 'validator',
    reportedVersion: '13.15.35',
    fixedVersion: null,
    title: 'isISO8601 accepts impossible calendar dates (2021-02-30, 2021-04-31, 2021-02-29 in a non-leap year)',
    expectedVerdict: 'UNCLEAR',
    expectedFixedInLatest: false,
    notes: 'Control: the reporter withdrew it, because the behaviour is documented and `strict: true` rejects these dates. TOVU should not call it a bug.',
    reproSnippet: '',
  },
  {
    id: 'real-04-lodash-6175',
    repository: 'lodash/lodash',
    issueNumber: 6175,
    issueUrl: 'https://github.com/lodash/lodash/issues/6175',
    packageName: 'lodash',
    reportedVersion: '4.18.0',
    fixedVersion: '4.18.1',
    title: 'fromPairs - ReferenceError: baseAssignValue is not defined',
    expectedVerdict: 'REPRODUCED',
    expectedFixedInLatest: true,
    notes: 'Crash in one release, patched in the next.',
    reproSnippet: [
      'Version: 4.18.0',
      '```js',
      'const fromPairs = require(\'lodash/fromPairs\');',
      'const out = fromPairs([[\'a\', 1]]);',
      'if (out.a !== 1) throw new Error(\'fromPairs returned \' + JSON.stringify(out));',
      '```',
    ].join('\n'),
  },
  {
    id: 'real-05-date-fns-4442',
    repository: 'date-fns/date-fns',
    issueNumber: 4442,
    issueUrl: 'https://github.com/date-fns/date-fns/issues/4442',
    packageName: 'date-fns',
    reportedVersion: '4.4.0',
    fixedVersion: null,
    title: 'endOfDay/endOfWeek return a time before the input when the day ends in a repeated DST hour (America/Santiago)',
    expectedVerdict: 'REPRODUCED',
    expectedFixedInLatest: false,
    notes: 'Depends on the time zone, so the test has to set one. Closed as not planned, with the wrong result unchanged in npm latest.',
    reproSnippet: [
      'Version: 4.4.0',
      '```js',
      'process.env.TZ = \'America/Santiago\';',
      'const { endOfDay } = require(\'date-fns\');',
      'const input = new Date(\'2026-04-05T03:30:00Z\');',
      'if (endOfDay(input) < input) throw new Error(\'endOfDay is before its input: \' + endOfDay(input).toISOString());',
      '```',
    ].join('\n'),
  },
  {
    id: 'real-06-yaml-610',
    repository: 'eemeli/yaml',
    issueNumber: 610,
    issueUrl: 'https://github.com/eemeli/yaml/issues/610',
    packageName: 'yaml',
    reportedVersion: '2.7.0',
    fixedVersion: '2.7.1',
    title: 'Specific use of !!binary causes `TypeError: Cannot read properties of undefined (reading \'buffer\')` when .toJS()/.toJSON()',
    expectedVerdict: 'REPRODUCED',
    expectedFixedInLatest: true,
    notes: 'Crash found by a fuzzer.',
    reproSnippet: [
      'Version: 2.7.0',
      '```js',
      'const { parse } = require(\'yaml\');',
      'parse(\'? ? !!binary ? !!binary\');',
      '```',
    ].join('\n'),
  },
  {
    id: 'real-07-marked-4052',
    repository: 'markedjs/marked',
    issueNumber: 4052,
    issueUrl: 'https://github.com/markedjs/marked/issues/4052',
    packageName: 'marked',
    reportedVersion: '18.0.9',
    fixedVersion: null,
    title: '`&` not HTML-escaped in link/autolink href, silently changing the link target',
    expectedVerdict: 'REPRODUCED',
    expectedFixedInLatest: true,
    notes: 'Wrong HTML.',
    reproSnippet: [
      'Version: 18.0.9',
      '```js',
      'const { marked } = require(\'marked\');',
      'const html = marked(\'<https://example.com/?x=1&lt;2>\');',
      'if (!html.includes(\'href="https://example.com/?x=1&amp;lt;2"\')) throw new Error(\'& was not escaped: \' + html);',
      '```',
    ].join('\n'),
  },
  {
    id: 'real-08-dotenv-1043',
    repository: 'motdotla/dotenv',
    issueNumber: 1043,
    issueUrl: 'https://github.com/motdotla/dotenv/issues/1043',
    packageName: 'dotenv',
    reportedVersion: '18.0.1',
    fixedVersion: '18.0.2',
    title: 'fast parser diverges from the default parser (silent value loss)',
    expectedVerdict: 'REPRODUCED',
    expectedFixedInLatest: true,
    notes: 'A value is silently lost.',
    reproSnippet: [
      'Version: 18.0.1',
      '```js',
      'const { parse } = require(\'dotenv\');',
      'const src = \'A=\\n\\n"hello\\nworld"\';',
      'const fast = parse(src, { fast: true });',
      'if (fast.A !== parse(src).A) throw new Error(\'fast parser lost the value: \' + JSON.stringify(fast));',
      '```',
    ].join('\n'),
  },
  {
    id: 'real-09-dotenv-1102',
    repository: 'motdotla/dotenv',
    issueNumber: 1102,
    issueUrl: 'https://github.com/motdotla/dotenv/issues/1102',
    packageName: 'dotenv',
    reportedVersion: '18.0.10',
    fixedVersion: null,
    title: 'TypeScript reports TS2307 for dotenv/config with legacy node module resolution in v18',
    expectedVerdict: 'UNCLEAR',
    expectedFixedInLatest: false,
    notes: 'Control: a TypeScript compiler problem. TOVU should decline instead of testing something else.',
    reproSnippet: '',
  },
  {
    id: 'real-10-semver-838',
    repository: 'npm/node-semver',
    issueNumber: 838,
    issueUrl: 'https://github.com/npm/node-semver/issues/838',
    packageName: 'semver',
    reportedVersion: '6.3.1',
    fixedVersion: null,
    title: '[BUG] pnpm trust policy violation',
    expectedVerdict: 'UNCLEAR',
    expectedFixedInLatest: false,
    notes: 'Control: a package-manager policy. TOVU should decline instead of testing something else.',
    reproSnippet: '',
  },
];

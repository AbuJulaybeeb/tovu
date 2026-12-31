# Validation: 10 real GitHub issues

We gave TOVU the URLs of 10 closed public issues and compared its verdicts with what the maintainers or reporters concluded. TOVU got only the URL each time: the AI read the issue, chose the version and wrote the test.

**Result: 9 of 10 verdicts agreed** (January 1, 2027, on the live Fly.io Sprites, Gemini through a Sprites Connector).

| Issue | Expected | TOVU's verdict | Reported version | Latest version | Time | Agrees |
| :--- | :--- | :--- | :--- | :--- | ---: | :---: |
| [qs #669](https://github.com/ljharb/qs/issues/669) | Real bug, fixed | `REPRODUCED` | 6.17.1: 3 of 3 | 6.17.2: 0 of 3 | 12s | Yes |
| [qs #634](https://github.com/ljharb/qs/issues/634) | Real bug, fixed | `REPRODUCED` | 6.16.1: 3 of 3 | 6.17.2: 0 of 3 | 13s | Yes |
| [lodash #6175](https://github.com/lodash/lodash/issues/6175) | Real bug, fixed | `REPRODUCED` | 4.18.0: 3 of 3 | 4.18.1: 0 of 3 | 16s | Yes |
| [date-fns #4442](https://github.com/date-fns/date-fns/issues/4442) | Real bug, not fixed | `REPRODUCED` | 4.4.0: 3 of 3 | Same version | 12s | Yes |
| [yaml #610](https://github.com/eemeli/yaml/issues/610) | Real bug, fixed | `REPRODUCED` | 2.7.0: 3 of 3 | 2.9.1: 0 of 3 | 14s | Yes |
| [marked #4052](https://github.com/markedjs/marked/issues/4052) | Real bug, fixed | `REPRODUCED` | 18.0.9: 3 of 3 | 18.4.5: 0 of 3 | 13s | Yes |
| [dotenv #1043](https://github.com/motdotla/dotenv/issues/1043) | Real bug, fixed | `NOT_REPRODUCED` | 17.4.2: 0 of 3 | 18.0.10: 0 of 3 | 14s | **No** |
| [validator #2940](https://github.com/validatorjs/validator.js/issues/2940) | Withdrawn, not a bug | `UNCLEAR`, declined | Not run | Not run | 7s | Yes |
| [dotenv #1102](https://github.com/motdotla/dotenv/issues/1102) | TypeScript compiler problem | `UNCLEAR`, declined | Not run | Not run | 5s | Yes |
| [semver #838](https://github.com/npm/node-semver/issues/838) | Package manager policy | `UNCLEAR`, declined | Not run | Not run | 4s | Yes |

"3 of 3" means the bug appeared in all three clean runs of that version.

- **Real bugs:** 6 of 7 reproduced.
- **Reports TOVU should not test:** 3 of 3 declined, each with a reason.
- **Typical time:** 13 seconds (median) for the seven that ran code.
- **Cleanup:** the Runner was restored to its clean checkpoint after all seven.

## The one it got wrong

The reporter of dotenv #1043 was testing unreleased code from `master` and named no version. TOVU then uses the newest npm release from before the issue was opened, 17.4.2, which did not have the feature yet. The bug is real: outside the Sprites, our own test shows it in 18.0.1 and not in 18.0.2.

Entering version 18.0.1 by hand does not give an answer yet either. That release loads `child_process` as it starts, the Runner's network guard blocks it, and the verdict is `UNCLEAR`. The guard in this repository allows the load and blocks only the use, but the live Runner still has the older one.

When an issue names no version, check which one TOVU picked before relying on `NOT_REPRODUCED`.

## How far to trust this score

- **This is not a blind test.** We chose the issues, and we improved TOVU after seeing earlier results.
- **The first run scored 7 of 9.** dotenv #1043 was left out of it. The two misses were:
  - **qs #634:** TOVU tested the latest release, where the bug was already fixed. We added the rule about the release before the issue was opened.
  - **validator #2940:** our expected answer was wrong. We had listed it as a real bug, but the reporter had withdrawn it. We corrected the expected answer, not TOVU.
- **Ten issues is a small sample**, limited to npm packages that can be loaded in plain Node.js.
- **The AI writes a new test each time**, so another run can give a different result.

## Run it yourself

You need a running Coordinator with an AI connector, and its operator token.

```bash
export COORDINATOR_URL=http://localhost:18100
export TOVU_OPERATOR_TOKEN=...
npx tsx infra/validate-curated.ts
```

The issues and expected answers are in [`fixtures/curated-issues.ts`](../fixtures/curated-issues.ts).

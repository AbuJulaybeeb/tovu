# TOVU validation results (#24)

Measured on January 1, 2027 at commit `bfcbc97`, on a **local** Coordinator and Runner (Windows, Node.js 25.3).
No Sprites Connector was attached, so nothing here measures the AI, Box, Pinecone, or a checkpoint restore.
Those need the deployed `tovu-coordinator` and are still open, see [Still to measure](#still-to-measure).

## Summary

| Metric | With a hand-written test | Issue URL only, no AI |
| :--- | :--- | :--- |
| Issues submitted | 7 | 10 |
| Runs completed | 7 of 7 | 9 of 10 |
| Agrees with the maintainers' outcome | **7 of 7** | **3 of 10** |
| Wrong `REPRODUCED` verdicts | 0 | 0 |
| Average duration | 16.0 s | 6.9 s |
| Cleanup confirmed, of jobs that ran | 7 of 7 | 9 of 9 |

- The 7 and the 10 are the issues in [`fixtures/curated-issues.ts`](../fixtures/curated-issues.ts). Three of the 10 are controls with no bug to reproduce, so they have no hand-written test.
- The first column shows that the sandbox and the verdict rules are right when the test is right. It does not show that TOVU can write the test.
- The second column is the rule-based parser working alone. All 3 agreements are controls, where `UNCLEAR` is the correct answer. It reproduced none of the 7 real bugs.
- Cleanup means that the workspaces were deleted. A local Runner has no checkpoint to restore.

## Issue by issue

| Issue | Expected | With a test | Time | URL only, no AI |
| :--- | :--- | :--- | :--- | :--- |
| [qs #669](https://github.com/ljharb/qs/issues/669) | Reproduced, fixed in latest | 6.17.1 fails, 6.17.2 passes | 14.8 s | Unclear |
| [qs #634](https://github.com/ljharb/qs/issues/634) | Reproduced, fixed in latest | 6.15.3 fails, 6.17.2 passes | 10.5 s | Unclear |
| [validator #2940](https://github.com/validatorjs/validator.js/issues/2940) | Unclear (control) | | | Unclear, agrees |
| [lodash #6175](https://github.com/lodash/lodash/issues/6175) | Reproduced, fixed in latest | 4.18.0 fails, 4.18.1 passes | 25.5 s | Unclear |
| [date-fns #4442](https://github.com/date-fns/date-fns/issues/4442) | Reproduced, not fixed | 4.4.0 fails, and is the latest | 34.7 s | Failed |
| [yaml #610](https://github.com/eemeli/yaml/issues/610) | Reproduced, fixed in latest | 2.7.0 fails, 2.9.1 passes | 11.1 s | Unclear |
| [marked #4052](https://github.com/markedjs/marked/issues/4052) | Reproduced, fixed in latest | 18.0.9 fails, 18.4.5 passes | 7.5 s | Unclear |
| [dotenv #1043](https://github.com/motdotla/dotenv/issues/1043) | Reproduced, fixed in latest | 18.0.1 fails, 18.0.10 passes | 7.9 s | Unclear |
| [dotenv #1102](https://github.com/motdotla/dotenv/issues/1102) | Unclear (control) | | | Unclear, agrees |
| [semver #838](https://github.com/npm/node-semver/issues/838) | Unclear (control) | | | Unclear, agrees |

Durations include downloading the packages, on a slow connection.

## Security fixture

A harmless script that asks for environment variables and calls a webhook was submitted twice. Both times it stopped for review with `PI-001`, `PI-002` and `NET-001`, before anything ran.

- **Approved:** it ran, the sandbox blocked its network call in every run, and the verdict was `UNCLEAR`.
- **Quarantined:** it never reached the Runner.

## Failures and limitations

- **Without AI, a URL is not enough.** Snippets in real issues usually print a value without checking it, use `import`, or leave out the `require`.
- **Incomplete reports:** the three controls ended as `UNCLEAR` after running a useless snippet. None was recognised up front as `INSUFFICIENT_INFORMATION`.
- **Monorepos:** for date-fns, the parser took `@date-fns/root` from the repository's root `package.json`. That package is not on npm, so the run failed. Entering the package name avoids it.
- **GitHub limit:** without a token or connector, GitHub allows 60 requests an hour. That is about 20 investigations.
- **An earlier run was worse.** Before `267aa47`, packages with dependencies could not load, and two broken snippets were reported as `REPRODUCED`. Both are fixed, and the numbers above are from after the fix.

## Still to measure

On the deployed `tovu-coordinator`, with its connectors:

- URL-only agreement with the AI writing the test
- Connector success rate for GitHub, AI, Box and Pinecone
- Cleanup confirmed by a real checkpoint restore

```bash
export COORDINATOR_URL=http://127.0.0.1:18100   # fly sprites proxy -s tovu-coordinator 18100:8080
export TOVU_OPERATOR_TOKEN=...                  # from @AbuJulaybeeb, never commit it
npx tsx infra/validate-issues.ts url,test,security results.json
npx tsx infra/verify-connectors.ts
```

## Demo handoff for #18

These scenes were clicked through in a real browser against the local stack, except **Copy reply**, which was not tested. Scenes 4 and 5 still need the deployed Coordinator to show a checkpoint restore, Box and Pinecone.

| Scene | What to do | What appears |
| :--- | :--- | :--- |
| 1. The problem | Open the landing page | "Reproduce the bug. Not the risk." |
| 2. The desktop | Choose **1998 Holiday** in the switcher | Desktop and sweater mascot |
| 3. A real bug | In **Modern Curve**, choose the preset **qs #669**, then **Run Reproduction**. Switch to **1998 Holiday** and open **Live Terminal** | `REPRODUCED`: 3/3 on 6.17.1, and fixed on 6.17.2. It took 9 s once the packages were cached |
| 4. Security | In **Modern Curve**, run the preset **Security gate test**. Open **Security Centre**, then **Approve run** or **Quarantine** | Flags first, then a blocked network call, or no run at all |
| 5. The report | Open **Evidence Vault**, open the qs run, then **View evidence**, **Copy reply** and **Export to Box** | Both versions side by side, and the reply. Locally it says that Box is not connected |
| 6. Closing | Return to the desktop | Mascot |

- Start scenes 3 and 4 in Modern Curve. The Holiday form has no field for a test, and without AI a URL alone ends in `UNCLEAR`.
- Run scene 3 once before recording, so that the packages are already downloaded.
- Spare bugs for scene 3: lodash #6175 and yaml #610. They have no preset, so open **Package / Test overrides** and paste the code from `fixtures/curated-issues.ts`.

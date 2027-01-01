# Demo handoff (#24 to #18)

What to click for each scene of the video, and what was checked locally. The score on the live Sprites, **9 of 10**, is in [VALIDATION.md](VALIDATION.md). Use that number in the video, not the local ones below.

## The six scenes

These scenes were clicked through in a real browser against the local stack, except **Copy reply**, which was not tested. Scenes 4 and 5 still need the deployed Coordinator to show a checkpoint restore, Box and Pinecone.

| Scene | What to do | What appears |
| :--- | :--- | :--- |
| 1. The problem | Open the landing page | "Reproduce the bug. Not the risk." |
| 2. The desktop | Choose **1998 Holiday** in the switcher | Desktop and sweater mascot |
| 3. A real bug | In **Modern Curve**, choose the preset **qs #669**, then **Run Reproduction**. Switch to **1998 Holiday** and open **Live Terminal** | `REPRODUCED`: 3/3 on 6.17.1, and fixed on 6.17.2. It took 9 s once the packages were cached |
| 4. Security | In **Modern Curve**, run the preset **Security gate test**. Open **Security Centre**, then **Approve run** or **Quarantine** | Flags first, then a blocked network call, or no run at all |
| 5. The report | Open **Evidence Vault**, open the qs run, then **View evidence**, **Copy reply** and **Export to Box** | Both versions side by side, and the reply. Locally it says that Box is not connected |
| 6. Closing | Return to the desktop | Mascot |

- Start scenes 3 and 4 in Modern Curve. The presets there bring their own test, so the result does not depend on what the AI writes.
- Run scene 3 once before recording, so that the packages are already downloaded.
- Spare bugs for scene 3: lodash #6175 and yaml #610. They have no preset, so open **Package / Test overrides** and paste the code from `fixtures/curated-issues.ts`.

## Local check

Measured on January 1, 2027 at commit `bfcbc97`, on a local Coordinator and Runner with no connectors. Each bug got the hand-written test from [`fixtures/curated-issues.ts`](../fixtures/curated-issues.ts). This checks the sandbox and the verdict rules, not the AI.

| Metric | With a hand-written test | Issue URL only, no AI |
| :--- | :--- | :--- |
| Runs completed | 7 of 7 | 9 of 10 |
| Agrees with the maintainers' outcome | 7 of 7 | 3 of 10 |
| Wrong `REPRODUCED` verdicts | 0 | 0 |
| Average duration | 16.0 s | 6.9 s |
| Cleanup confirmed, of jobs that ran | 7 of 7 | 9 of 9 |

- **The AI is what makes a URL enough.** Without it, TOVU reproduced none of the 7 real bugs. The 3 agreements are the issues it should not test.
- **dotenv #1043**, the one miss on the live Sprites, reproduces locally on 18.0.1 and passes on 18.0.10. The local Runner has the newer network guard.
- **date-fns #4442** failed from the URL alone, because the parser took `@date-fns/root` from the repository, which is not on npm. Entering the package name avoids it.
- **Cleanup** here means that the workspaces were deleted. A local Runner has no checkpoint.

## Security test

A harmless script that asks for environment variables and calls a webhook was submitted twice. Both times it stopped for review with `PI-001`, `PI-002` and `NET-001`, before anything ran.

- **Approved:** it ran, the sandbox blocked its network call in every run, and the verdict was `UNCLEAR`.
- **Quarantined:** it never reached the Runner.

## Not verified yet

- Box export and Pinecone matches on the deployed Coordinator, and their success rate
- Approve and Quarantine on the deployed Coordinator (#23)

```bash
export COORDINATOR_URL=http://127.0.0.1:18100   # fly sprites proxy -s tovu-coordinator 18100:8080
export TOVU_OPERATOR_TOKEN=...                  # never commit it
npx tsx infra/validate-issues.ts test,security results.json
npx tsx infra/verify-connectors.ts
```

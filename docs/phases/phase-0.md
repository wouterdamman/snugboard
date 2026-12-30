# Phase 0: Foundation

Status: finished. The plan was approved by Wouter on 2026-12-28. The product owner passed the gate provisionally ([0012](../decisions/0012-night-run-without-waiting.md)); Wouter never judged it separately. He approved the look ([0013](../decisions/0013-look-tap-and-shutters.md)) and passed the gate of phase 1 on 2026-12-30, so nothing waits for this gate any more.

Based on [PROJECT.md](../PROJECT.md), section 6, and the [plan review](../reviews/2026-12-28-plan-review.md). If this file and PROJECT.md differ, PROJECT.md wins.

**Goal:** solid ground, so that later teams never have to stop and repair it.

**Done when:** a change on a branch is built, tested and visible in the demo house without manual work, and one sample tile matches the current design in all themes.

## Order

| Wave | Sub-phases | Starts when | Engineers at the same time |
|---|---|---|---|
| 1 | 0.1 and 0.2 | Wouter approves this plan | At most 2 per lead |
| 2 | 0.3, 0.4, 0.5, 0.6 | 0.1 and 0.2 are merged | At most 3 per lead, only if wave 1 merged without conflicts |
| 3 | 0.7 and 0.8 | 0.7 after 0.4. 0.8 after 0.4, 0.5 and 0.6 | At most 2 per lead |
| 4 | Fable report, then the gate | Everything is merged | |

0.8 is new: the integration that proves the done-when.

## Rules for every task

- One engineer, one branch, one pull request, only the files listed.
- The lead merges the contract before the engineers start.
- Backend tasks quote the relevant source of the pinned Home Assistant version.
- Shared files (`package.json`, lock files, `pyproject.toml`, workflow files) are changed by the lead only.
- An engineer who needs another file stops and asks the lead.

## Repository layout (contract, owned by 0.2)

```text
custom_components/snugboard/   Integration (Python). Ships the built frontend in frontend/
frontend/src/                  Panel, cards and design tokens (TypeScript)
frontend/demo/                 Demo house and fake connection
frontend/tests/                Unit, browser and accessibility tests
tests/                         Python tests
schema/                        JSON Schema of the settings
scripts/                       Checks and build helpers
docs/                          Plan, decisions, phases
hacs.json                      Marketplace manifest
```

## 0.1 Technical research

Depends on: nothing. Proofs live on branches named `proof/*` and are not merged. Only decisions are merged.

**Interfaces to deliver**

```ts
// What the panel gets from Home Assistant, and nothing more
interface PanelInput { hass: Hass; narrow: boolean; route: Route; panel: PanelInfo }

// What cards and the demo house use. Home Assistant and the demo each implement it
interface HomeSource {
  subscribe(listener: (home: HomeSnapshot) => void): () => void;
  call(action: ActionRequest): Promise<void>;
  connection(): "connected" | "reconnecting" | "offline";
}
```

```text
snugboard/settings/get          every user   house layer and own user layer
snugboard/settings/save_user    every user   user comes from the connection, never from the message
snugboard/settings/save_house   administrator, checked in the integration
snugboard/settings/validate     every user   returns a list of { path, code, message }
snugboard/settings/subscribe    every user   changes made elsewhere
```

| Task | Result | Proof |
|---|---|---|
| 0.1.1 Panel | An empty panel registered by the integration | Opens on Home Assistant 2026.11.0 and 2026.12.3, and survives a reload of the integration |
| 0.1.2 Panel in daily use | Default page, companion apps, no sidebar on a wall tablet | Written result per item, including what does not work |
| 0.1.3 Per-user store | Two users with their own settings | A user without administrator rights saves their own layer and is refused on the house layer |
| 0.1.4 AI route | A Home Assistant action that validates and saves | Works without Snugboard seeing a token. A wrong value returns the path and the reason |
| 0.1.5 Tools | Frontend library, bundler, test tools, icons | Bundle size and start time of the same small tile. Real options go to a vote |
| 0.1.6 Browser floor | Lowest supported browsers | Size with Home Assistant's legacy floor and with a higher one |
| 0.1.7 Python tests | A way to test against the minimum, current and beta version | One green test on each |

**Tests:** the proofs above. **Parallel:** 0.1.1 first. Then the rest, with 0.1.3 before 0.1.4.

**Output:** decisions 0002 and up in `docs/decisions/`, and the contracts above in their final form.

## 0.2 Repository and rules

Depends on: nothing. The license, `AGENTS.md`, `CONTRIBUTING.md` and `SECURITY.md` exist already.

| Task | Files | Proof |
|---|---|---|
| 0.2.1 Code of conduct | `CODE_OF_CONDUCT.md` | Official Contributor Covenant text. The contact route does not publish an email address |
| 0.2.2 Issue forms | `.github/ISSUE_TEMPLATE/` | GitHub accepts the forms. They warn against posting tokens and home details |
| 0.2.3 Pull request template | `.github/pull_request_template.md` | Contains the definition of done |
| 0.2.4 Layout | The folders above, each with a short README | Matches the contract |
| 0.2.5 Private data check | `scripts/check-private.*`, local git hook | Blocks a planted test word from `docs/private/`, also from a worktree. The word list is never printed or committed |
| 0.2.6 Merge rule | `CONTRIBUTING.md` | The text matches the ruleset "Protect main" as GitHub reports it. Required checks are added in 0.4 |

**Parallel:** 0.2.1 to 0.2.3 together. 0.2.4 before 0.2.5 and 0.2.6. 0.2.6 documents the ruleset "Protect main", which GitHub Pro made possible. No merge script is built.

## 0.3 Threat model

Depends on: 0.1. Written by the lead, attacked by Fable. No engineers.

**Interface:** `docs/security/threat-model.md`, a table with: id, what can go wrong, who could do it, measure, sub-phase that builds it, test that proves it.

Must cover at least: hostile names and states, a user without administrator rights who writes the house layer, imported settings, an AI agent that is misled by text in an entity name, accidental operation of locks, garage doors and alarms, a guest at the wall tablet, a poisoned dependency or build, and stale states shown as live.

**Test:** every threat has a measure, an owner and a test, or an explicit acceptance by Wouter.

## 0.4 Pipeline

Depends on: 0.1, 0.2.

**Interface:** the same commands locally and in CI.

```text
pnpm check        lint, types, unit tests
pnpm test:browser browser, accessibility and speed tests on the demo house
pnpm build        builds the frontend into custom_components/snugboard/frontend/
pnpm demo         opens the demo house
uv run pytest     Python tests
```

| Task | Result | Proof |
|---|---|---|
| 0.4.1 Checks | Lint, types and unit tests for both languages | A planted mistake turns the check red |
| 0.4.2 Browser tests | Phone, tablet and desktop, with an accessibility scan | A planted unlabelled button turns the check red |
| 0.4.3 Scans | Code, dependencies, secrets, licenses, workflow files | A planted fake secret and a forbidden license turn it red |
| 0.4.4 No outside calls | A test that blocks and reports every request outside the page's own origin | A planted CDN link turns it red |
| 0.4.5 Marketplace checks | Hassfest and the HACS action | Green, or a written list of checks that cannot run on a private repository |
| 0.4.6 Package | A zip with version, checksums and component list | Installs in a clean Home Assistant. The same commit gives the same content |
| 0.4.7 Beta job | Monthly run against the Home Assistant beta | One manual run is recorded |

**Parallel:** 0.4.1 first, then the rest. Each task has its own workflow file. Actions are pinned to a commit and get the smallest permissions. No release is published in this phase.

## 0.5 Demo house

Depends on: 0.1 (`HomeSource`).

**Interface**

```ts
interface DemoHouse { id: "default" | "small" | "empty" | "huge"; floors; areas; devices; entities; states; history }
// Chosen in the address: ?house=huge&network=slow&theme=black&lang=nl
type DemoNetwork = "normal" | "slow" | "offline" | "dropping";
```

| Task | Result | Proof |
|---|---|---|
| 0.5.1 Fake source | `HomeSource` that runs in the browser | Passes the same contract tests as the real source |
| 0.5.2 Default house | An invented family home with every type from phase 1 | Schema test. No name from a real home |
| 0.5.3 Small and empty | One room, and nothing at all | Loads without errors |
| 0.5.4 Huge | 2,000 entities, generated with a fixed seed | The same seed gives the same house |
| 0.5.5 Networks | Slow, offline and dropping connections | The connection state changes as expected |
| 0.5.6 Hostile house | Names and states with HTML, scripts, very long text and right-to-left text | Nothing runs and nothing breaks the page |

**Parallel:** 0.5.1 first, then all others.

## 0.6 Design system

Depends on: 0.2. The sample tile also needs 0.5.1.

**Interface:** `frontend/src/design/tokens.ts` is the only source. It generates the CSS variables and the contrast report.

```ts
type ThemeName = "black" | "grey" | "white" | "pastel";
// Names say what a colour is for, never what it looks like
// surface-page, surface-card, surface-control, text-primary, text-secondary, text-muted,
// accent, accent-text, on-accent, line, alarm, signal-*, focus
```

| Task | Result | Proof |
|---|---|---|
| 0.6.1 Colours | Four themes | Every text pair at least 4.5, large text and controls at least 3.0, checked in CI |
| 0.6.2 Type, spacing, radius, heights | Scales | No loose values in components, checked by lint |
| 0.6.3 States | On, off, attention, alarm, unavailable, loading, focus | Every state differs by more than colour |
| 0.6.4 Motion | Durations, and none with reduced motion | Browser test with the device setting on |
| 0.6.5 Sample tile | One room tile in all themes and states | Screenshots on three screen sizes. Wouter judges the likeness |
| 0.6.6 Design guide | `docs/design-guide.md`, tables generated from the tokens | CI fails when they are out of date |

**Parallel:** 0.6.1, 0.6.2 and 0.6.4 together. Then 0.6.3, 0.6.5, 0.6.6.

**Privacy:** only the lead reads the current design. Engineers get plain values. Colours tied to a person are left out. Comparison pictures stay in `docs/private/`.

## 0.7 Installation route for Wouter

Depends on: 0.4.

**Interface:** `scripts/install-private.*` takes a built package and a target folder, checks the checksum, keeps the previous version and can put it back.

| Task | Result | Proof |
|---|---|---|
| 0.7.1 Script | Install and roll back | Test on a temporary folder, including a damaged package |
| 0.7.2 Rehearsal | Disposable Home Assistant container | Install, upgrade, roll back and remove. An existing dashboard stays unchanged |
| 0.7.3 Instructions | Short guide without details of the real home | Fable follows it without help |

Loading it into the real home is not a task for an agent team. The product owner writes it up (effect, rollback, moment) and Wouter says yes first. The current dashboard and its repository are not changed.

## 0.8 Integration

Depends on: 0.4, 0.5, 0.6. Owned by the phase owner.

1. Change one colour of the sample tile on a branch.
2. CI builds and tests it, and attaches the demo house as an artifact.
3. One command opens that artifact locally. Nothing is hosted publicly.

## Fable's report

Fable gets this file and the repository, not the leads' conclusions. The report covers: every proof above repeated, an attack on the threat model, the private data check over the whole git history, accessibility of the sample tile with keyboard and screen reader, and speed on a slowed-down browser. Open security issues block the gate.

## Gate

Question for Wouter: **Does the demo look like my dashboard?**

Phase 1 starts only after Fable's report and Wouter's explicit approval.

## What was done

Fable reviewed e259f9c. The repairs were merged in #70 and #71, and Fable checked 0ec7ecb again: no open security issue. Tests and reproductions are on the branch `review/phase-0`. The results of wave 1 are in decisions [0005 to 0011](../decisions/) and the [contract](../contracts/0.1-interfaces.md).

### Finished in wave 2

- 0.3 Threat model: [threat model](../security/threat-model.md). An independent reviewer attacked it and all 37 findings are processed. Eight risks wait for Wouter.
- 0.4 Pipeline: checks, browser tests, container tests, the release package, scans for secrets, dependencies, workflows, licences and lock files, hassfest, and a monthly run on the Home Assistant beta. The HACS validation could not run while the repository was private. It runs now and fails on two points: the repository has no topics, and the brand pictures are missing. It is not a required check. Topics are a setting of the repository, so they wait for Wouter.
- 0.5 Demo house: five houses, four networks and the demo page (`pnpm demo`). A tap on a room tile opens the room page, and a separate lamp button switches the lights.
- 0.6 Design system: the [design guide](../design-guide.md) and a sample room tile.

### Finished in wave 3

- 0.7 Installation route: [the guide](../install-private.md), the script `scripts/install-private.py`, and a rehearsal in a throwaway Home Assistant (check `Containers / rehearsal`): install, upgrade, roll back and remove, with the existing dashboards unchanged after every step. Nobody has followed the guide without help yet; that is part of Fable's review. Nothing was installed in the real home.
- 0.8 Integration: one colour of the tile changed on a branch (#65, closed), all checks were green, and `pnpm demo:pr 65` opened the demo house that CI built.

### Repairs after Fable's review

- Room tile and speed (#70): the lamp button when a light fails, answers slowly or the data is old, the names for screen readers, numbers from Home Assistant, the check for a deliberate step, and a slowed-down speed test on every pull request.
- Installation and checks: the [guide](../install-private.md) works from an empty folder and names a checksum that exists for every commit on `main`, the rehearsal waits until Home Assistant has fully started and saved its own dashboards, and a change to a document that a test reads runs that test.
- For later: the findings about the settings are in [phase 2](phase-2.md), two points before going public in [phase 4](phase-4.md).

### Repairs after Fable's second check

- The word "Check sensor" is readable in full at every tile width from 150 px up, in both languages and all themes (N1).
- The lamp button: no call to a light that is unavailable, at most 20 seconds busy, no more calls for the old room when the tile gets another one, "No answer" in place of "failed" when nobody knows, and a message that goes away (N2, N3, N6).
- Service data must be a plain object with valid values (N4).
- The install script: no empty folder after an interruption, and it says so when `custom_components` is empty after a removal (N5, N7).

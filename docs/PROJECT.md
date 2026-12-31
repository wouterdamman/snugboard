# Snugboard: project definition

> A Home Assistant dashboard that builds itself from your rooms. Tweak it with a pencil, or just tell your AI.

| | |
|---|---|
| **Sponsor and final decision** | Wouter Damman |
| **Audience of this document** | The product owner (PO) agent and every agent below it |
| **Status** | Brainstorm finished on 28 December 2026. The foundation (phase 0) is built and under review. What is done and what is not is in [STATUS.md](STATUS.md) |
| **Home** | New, empty repository on `wouterdamman`. Public since 2026-12-29, still in development ([0015](decisions/0015-public-during-development.md)) |
| **License** | AGPL-3.0 |
| **First version** | 0.1.0 |

Items marked **[proposal]** were added while writing this down and have not been confirmed by Wouter. Items marked **[verify]** are assumptions the team must check before building on them.

---

## 1. Vision

Wouter has a beautiful dashboard for phone and wall tablet, but it is written by hand for one house. Snugboard makes that design installable for everyone.

**Two kinds of users, with the same quality for both:**

1. **People**, who install it, answer a few questions and drag things around with a pencil.
2. **AI agents**, who are told "install this for me and set it up to my liking" and come back with questions when something is unclear.

**What makes it different**

- The design. Other dashboards already build themselves from areas, including Dwains Dashboard Next. Self-building is the entry ticket, not the selling point.
- The pencil: edit mode that shakes like an iPhone home screen.
- Accessibility from day one, with a setup that asks what you need.
- Configuration that an AI can read, write and check.

**Quality bar:** small and splendid. Version one has fewer features than Wouter's own dashboard, but every feature feels finished.

**The final test:** Wouter installs Snugboard in his own house, uses settings only, and gets the dashboard he has today.

### Out of scope

- Writing automations for the user.
- Changing or removing Wouter's current dashboard before phase 3.4.
- Any cloud service, account or telemetry.

---

## 2. Decisions already made

| Topic | Decision |
|---|---|
| Name | Snugboard. No GitHub repository with this name was found. Domain and trademark are not checked yet |
| Form | One package: a custom integration that ships its own dashboard frontend as a custom panel. The integration is needed for the setup menu. See [decision 0002](decisions/0002-custom-panel.md) |
| Cards | All our own. No `button-card`, Bubble Card, Browser Mod or other add-ons |
| Screens | Phone, tablet and desktop, chosen by screen size, with an override per device |
| Settings | Three layers: automatic, house, user |
| Languages | English first, Dutch second, others through contributions |
| Accessibility | Target WCAG 2.2 level AA. Colours of the current design that fail are shifted as little as possible. See [decision 0003](decisions/0003-themes-and-contrast.md) |
| Themes | Black (default), Grey, White and Pastel |
| Network | No outside calls. Works fully offline |
| License | AGPL-3.0. It has to stay open source |
| Distribution | Home Assistant Marketplace (formerly HACS, built in since 2026.11) |
| Current dashboard | Keeps running next to Snugboard until Wouter approves the switch |

**License note.** AGPL does not forbid selling. It makes anyone who distributes a changed version, or offers it over a network, share their source under the same license. Wouter knows this and chose open source over a non-commercial license.

---

## 3. Architecture

### 3.1 Three layers of settings

| Layer | Contains | Who can change it |
|---|---|---|
| **1. Automatic** | Generated from floors, areas, devices and entities | Nobody, it is calculated |
| **2. House** | Room order, hidden items, what each room shows, defaults | Administrators only |
| **3. User** | Theme, accessibility, personal order and visibility | Each user, for themselves |

Rules:

- Layers 2 and 3 store **only the differences** from the layer below. A new lamp therefore appears by itself.
- A new user gets the house version without doing anything.
- Every layer can be reset separately.
- The screen type override is kept in the browser of that device. It is not a settings layer.
- A wall tablet can have its own Home Assistant user, so that it gets its own layout.
- A user has one order of rooms for all screens. An order per screen type can be added later ([0032](decisions/0032-choices-before-the-pencil.md)).
- The pencil changes the layer of the user. An administrator can choose "for everybody" before Done.
- Permission to change the house layer is checked **in the integration**, not only hidden in the interface.

### 3.2 Pencil and configuration are the same thing

- Every setting has a documented format with a strict schema and a version number.
- The pencil and an AI agent write to the same place through the same validation.
- Wrong input gives a clear error that says what is wrong and where.
- A check command tells an agent whether the configuration is valid.
- Export and import use the same format.

### 3.3 No house in the code

The code knows types: room, lamp, door, temperature. It never knows an entity id, a room name or a person. If something only works by hard-coding an entity, it is not finished.

### 3.4 Setup in two steps

The setup menu under Integrations runs once, for the administrator. It cannot ask other members of the household or a guest what they need. So:

1. **House setup** in Snugboard itself, at the first visit of an administrator: language, rooms to include, default theme ([0032](decisions/0032-choices-before-the-pencil.md)). The menu of Home Assistant only adds the integration.
2. **Personal setup** the first time each user opens the dashboard: text size, contrast, words next to signs and less movement. Built in 2.2 ([contract](contracts/2.2-setup.md)) without a question about colours ([0041](decisions/0041-choices-after-step-3.md)) or a screen reader: every state has a sign or a word next to its colour, and every page works with a screen reader.

Ask about **needs, not conditions**. "Larger text", not "do you see badly?". Store only the resulting display settings, never a condition. The personal questions come first, so the rest is shown the way that person reads best ([0042](decisions/0042-order-of-the-setup-and-words-next-to-signs.md)). Both steps can be skipped and run again from the gear menu.

### 3.5 To check first **[verify]**

Answered in the [plan review](reviews/2026-12-28-plan-review.md), section 4. Sub-phase 0.1 delivers the working proofs.

1. The best way for an integration to offer a dashboard: a dashboard strategy, a custom panel, or both. Compare them on edit mode, per-user storage and upgrade safety.
2. How per-user settings are stored for users without administrator rights.
3. Whether the Marketplace accepts private repositories. The HACS documentation says no, so plan for no.
4. The minimum Home Assistant version. Starting point: 2026.11.

---

## 4. Team and way of working

| Role | Agent | Responsibility |
|---|---|---|
| Sponsor | Wouter | Vision, taste, approval at the gates |
| Product owner | Opus | The whole plan, order, scope, contact with Wouter |
| Phase owner | Opus, one per phase | Delivers one complete phase |
| Team lead | Sonnet, one per sub-phase | Splits the sub-phase into tasks, reviews and merges |
| Engineer | Haiku, several per lead | One small task at a time |
| Test and security | Fable | Independent tests, accessibility, security. Never tests its own work |

### Rules

1. **Contracts first.** A lead writes down the interfaces before engineers start in parallel.
2. **One task, one engineer, one branch.** Two engineers never edit the same file at the same time.
3. **A Haiku task is small:** one clear result, the files it may touch, and a test that proves it.
4. **Start small.** Run the first sub-phase with a few engineers and scale up only when merging goes smoothly. **[proposal]**
5. **Nothing merges red.** Build, lint, tests, accessibility and security scans must pass.
6. **Every phase ends with a Fable report** and a gate for Wouter.

### Questions and votes

- When a question is about vision, taste, money, the name, the license or going public: **ask Wouter**.
- For other changes he has not approved: use the voting system from Wouter's Claude rules, with three Opus agents. Record the question, the result and the reason in `docs/decisions/`.
- **A vote can never override:** an open security issue, a failed accessibility requirement, private data in the repository, the license, or a gate.

### Definition of done, for every sub-phase

- [ ] Works in the demo house on phone, tablet and desktop
- [ ] Works with the keyboard and a screen reader
- [ ] Text goes through translation, in English and Dutch
- [ ] Within the speed budget
- [ ] Shows a clear state for loading, no connection, unavailable and empty
- [ ] Documented for people and for AI agents
- [ ] Checked by Fable

---

## 5. Requirements that run through every phase

### 5.1 Security

It runs inside people's homes, so a mistake can open a house.

- No outside calls, telemetry or CDN. Everything ships in the package.
- Treat every name and state from Home Assistant as hostile. Never run it or insert it as raw HTML.
- As few dependencies as possible, pinned and scanned.
- Automatic scans of code, dependencies, secrets and licenses on every push.
- Signed releases with a list of components.
- Locks, garage doors and alarms need a deliberate action. A history or info tap can never operate them.
- `SECURITY.md` with a private way to report a leak.
- The agent instructions never ask for passwords or tokens.
- Fable runs an attack test before every release.
- **A release with an open security issue does not ship.**

### 5.2 Privacy and origin of code

- Nothing from Wouter's home in the repository: no address, names, network details, entity ids or screenshots of his house.
- Do not copy git history from any private configuration.
- Other projects are inspiration only. No copied code, icons or images without a compatible license.

### 5.3 Accessibility

**Always on:** screen reader labels, full keyboard control, visible focus, sufficient contrast in every theme, large enough tap targets, never colour alone, never sound alone.

**In the gear menu, off by default:** large text, high contrast, extra labels, adjusted colours, reduced motion.

- Follow the device setting for reduced motion automatically. Edit mode then does not shake.
- Dragging always has an alternative with buttons.
- The European Accessibility Act probably does not apply to a free project. Do not claim legal compliance. Say "designed for WCAG 2.2 AA" and publish the test results.

### 5.4 Speed

- **Budget [proposal]:** usable within 2 seconds, visible reaction to a tap within 100 ms, smooth scrolling.
- Test on every build in a browser that is slowed down to imitate a cheap tablet. No extra hardware will be bought.
- **Slowed-down profile [placeholder, Wouter decides]:** Chromium at the size of a tablet, scripts 4 times slower, and Fast 3G: 1.6 Mbit/s down, 750 kbit/s up, 150 ms per request. The default and the huge demo house are usable after 1.2 to 1.5 seconds there in CI (middle of three loads, 2026-12-29). With scripts 6 times slower and Slow 3G (500 kbit/s, 400 ms) it took about 3.1 seconds, over the budget, mostly the download. To change it: `frontend/tests/browser/speed-profile.ts` and this line. The test (`speed.spec.ts`) measures the demo page, because the panel inside Home Assistant has no pages yet. The demo page is minified like the panel, but it also holds invented houses and demo services that a real home never loads (about 58 kB of 129 kB, roughly 0.3 seconds on this profile). `pnpm check:bundle` prints the shares and has a size limit for the panel and for our own code in the first load, so growth shows before the time does.
- Lite mode: fewer animations, no blur, simpler graphs. It suggests itself on a slow device.
- Test with a small house, an empty house and a house with 2,000 entities.

### 5.5 Reliability

- When the connection drops, say so and never show old states as live.
- Settings carry a version number and migrate automatically. An update never loses someone's layout.
- Make a copy of the settings before each migration.
- Test every month against the Home Assistant beta. The README lists supported versions.

---

## 6. Phases

Overview:

| Phase | Result | Gate for Wouter |
|---|---|---|
| **0. Foundation** | Repository, pipeline, demo house, design system | Does the demo look like my dashboard? |
| **1. Engine** | A dashboard that builds itself | Would I be proud to show this? |
| **2. Edit mode** | Setup, gear, pencil and AI configuration | Is changing something a pleasure? |
| **3. Wouter's house** | His dashboard rebuilt with settings only | Can the old one go? |
| **4. Launch** | Public, documented and shown to the world | Go public? Post it? |

### Phase 0: Foundation

**Goal:** solid ground, so that later teams never have to stop and repair it.

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 0.1 | Technical research | Answers to section 3.5, with a small working proof for each. Decisions recorded | none |
| 0.2 | Repository and rules | Structure, AGPL-3.0, `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, code of conduct, issue and PR templates | none |
| 0.3 | Threat model | What can go wrong, who could abuse it, and which measure covers it | 0.1 |
| 0.4 | Pipeline | Build, lint, tests, scans, versioning, signed releases in the format the Marketplace expects | 0.1, 0.2 |
| 0.5 | Demo house | Invented home that runs in a browser without Home Assistant. Also has slow, offline, empty and huge variants | 0.1 |
| 0.6 | Design system | Colours, type, spacing, themes and states as tokens, taken from the current design. Contrast checked | 0.2 |
| 0.7 | Installation route for Wouter | A way to load private builds in his Home Assistant next to the current dashboard | 0.4 |
| 0.8 | Integration | Proof that a change on a branch is built, tested and visible in the demo house | 0.4, 0.5, 0.6 |

**In parallel:** 0.1 and 0.2 first. Then 0.3 to 0.6. Then 0.7 and 0.8.

**Done when:** a change on a branch is built, tested and visible in the demo house without manual work, and one sample tile matches the current design in all themes.

### Phase 1: Engine

**Goal:** install it, do nothing, and have a beautiful working dashboard.

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 1.1 | Card research | Checklist of cards in UI Lovelace Minimalist, Mushroom and Dwains Dashboard Next, plus what users keep asking for. Inspiration only | none |
| 1.2 | Data layer | Reads floors, areas, devices and entities. Sorts them into types. Handles missing areas, groups, hidden and unavailable items | 0.1, 0.5 |
| 1.3 | Card base | Shared behaviour: states, tap, hold, focus, labels, errors, translation | 0.6, 1.2 |
| 1.4 | Cards A | Room tile, lamp, lamp group, switch, blinds, door, window, motion, temperature and humidity | 1.1, 1.3 |
| 1.5 | Cards B | Climate, media, camera, lock, garage door, alarm panel, fan, vacuum, battery, smoke, CO and water leak | 1.1, 1.3 |
| 1.6 | Fallback card | A decent generic card for every type without its own card | 1.3 |
| 1.7 | History pop-up | Lamp and door history, temperature and humidity graph. Averages in the line, real highest and lowest values in the table | 1.3 |
| 1.8 | Layouts | Phone, tablet and desktop, with an override per device | 0.6 |
| 1.9 | Pages | Home, room page, lamps, climate and security. Security shows only security: locks, garage, alarms and outside doors | 1.2, 1.4, 1.5, 1.6, 1.7, 1.8 |
| 1.10 | Hardening | Speed, accessibility, lost connection and large houses | 1.9 |

**In parallel:** 1.1, 1.2 and 1.8. After 1.3: 1.4 to 1.7 at the same time. 1.4 and 1.5 are the heaviest and may need two leads each.

**Lessons from the current dashboard**

- Never show "everything is fine" when a sensor is not reporting.
- An inside door belongs on its room page, not on the security page.
- A longer period can never have a lower peak than a shorter one.

**Done when:** a stranger's test setup gives a good dashboard with no settings, and Fable approves it on all three screen types.

### Phase 2: Edit mode

**Goal:** make it yours, by hand or through an AI.

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 2.1 | Settings layers | The three layers, schema, validation, permissions, versions, migration and reset. **Build this first** | 0.1, 1.2 |
| 2.2 | Setup | House setup and personal setup, as in section 3.4 | 2.1 |
| 2.3 | Gear menu | Themes, a few ready-made colour schemes plus free colour choice, functions on and off, accessibility | 2.1, 0.6 |
| 2.4 | Pencil on Home | Tiles shake, drag to reorder, hide and show, Done and Cancel. Buttons as an alternative to dragging | 2.1, 1.9 |
| 2.5 | Pencil per room | Choose what a room shows, what makes it light up, and add, hide or rename items | 2.1, 1.9 |
| 2.6 | AI configuration | Documented format, check command, `AGENTS.md` for installing and configuring, and when to ask the user | 2.1 |
| 2.7 | Export and import | Backup and moving to another installation. Warns about, and can leave out, personal names | 2.1 |

**In parallel:** everything after 2.1.

**Safeguards:** nothing is saved before Done. Colours chosen freely get a contrast warning. Imported settings are treated as hostile input.

**Done when:** a person reorders rooms without instructions, and a fresh AI agent completes the same change using only the repository's documentation.

### Phase 3: Wouter's house

**Goal:** prove it with the most demanding user there is.

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 3.1 | Inventory | Every page and card of the current dashboard, sorted into: covered, needs a setting, needs a module, or stays private | 1.9 |
| 3.2 | Module system | A safe way to add optional modules, switched on in the gear menu | 2.1 |
| 3.3 | Modules | Optional modules that follow from the inventory. Selection and order decided by Wouter after 3.1 | 3.1, 3.2 |
| 3.4 | Rebuild and side-by-side | His house through settings only. Both dashboards run together for two weeks | 3.3 |
| 3.5 | Switch | Only after Wouter's approval, with a tested way back | 3.4 |

**Privacy:** facts about the current dashboard, its configuration, exports and screenshots never enter this repository. Treat the current dashboard as read-only reference.

**Done when:** Wouter and his household use Snugboard for two weeks and miss nothing important.

### Phase 4: Launch

**Goal:** people see it, get it, and it works right away.

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 4.1 | Documentation site | A page per card and per setting, for people and AI agents. Works from the same source as the code | Phase 2 |
| 4.2 | Look of the project | Logo, icon and social images. Domain and trademark check of the name | none |
| 4.3 | Live demo | The demo house online, including the pencil, without installation | 0.5, Phase 2 |
| 4.4 | README and media | Clear first line, screenshots, short video, supported versions and tablets | 4.2, 4.3 |
| 4.5 | Community | Discussions, public roadmap, translation guide, device report form | 4.1 |
| 4.6 | Final check | Fable: full security, privacy, accessibility and license review, including the git history | 4.1, 4.4 |
| 4.7 | Quiet release | Public repository, installed by hand through the Marketplace, small group of testers | 4.6 |
| 4.8 | Default list and announcement | Request for the Marketplace's default list. Posts for Reddit and other platforms, as drafts for Wouter | 4.7 |

**Supported tablets** has two lists: **tested by us**, and **reported by users**. Users add a device through a pull request with a fixed form: device, browser, Home Assistant version and how it runs.

**Done when:** a new user goes from the README to a working dashboard in under 10 minutes **[proposal]**, both by hand and through an AI agent.

**Later:** a community gallery of shared layouts.

---

## 7. Main risks

| Risk | Measure |
|---|---|
| Too big before anyone sees it | Demo from phase 0, a gate after every phase |
| Many agents, much conflicting code | Contracts first, one file per engineer, scale up gradually |
| Home Assistant changes its frontend | Few internal dependencies, monthly beta test |
| Private data becomes public | Empty repository, scans, final check of the whole history |
| Looks like the next automatic dashboard | Design, pencil and accessibility come first in every choice |
| Users lose their layout | Versioned settings, automatic copy, migration tests |

---

## 8. Open questions for Wouter

1. ~~Is room order per user **and** per screen type right?~~ One order for all screens first ([0032](decisions/0032-choices-before-the-pencil.md)).
2. ~~Is the two-step setup from 3.4 right?~~ Yes, with the house setup in Snugboard itself ([0032](decisions/0032-choices-before-the-pencil.md)).
3. Which modules from 3.3 come first?
4. Which version number goes with the public announcement: 1.0.0, or lower?

These do not block phase 0.

---

## 9. References

- Dwains Dashboard Next: https://community.home-assistant.io/t/dwains-dashboard-next-automatic-home-assistant-dashboard-for-desktop-tablet-and-mobile/1028800
- Dashboard strategies: https://developers.home-assistant.io/docs/frontend/custom-ui/custom-strategy
- HACS and the Marketplace: https://hacs.xyz/docs/marketplace/

---

## 10. Start prompt for the PO

Replaced by a newer prompt from Wouter on 28 December 2026. The current state and next step are in [STATUS.md](STATUS.md).

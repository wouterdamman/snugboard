# Plan review before phase 0

Status: approved by Wouter on 2026-12-28. The accepted changes are in [PROJECT.md](../PROJECT.md) and in decisions 0002 to 0004. Numbers of sub-phases below are the old ones.

## 1. Contradictions

| # | Where | Problem | Proposal |
|---|---|---|---|
| C1 | 4.6 and 4.7 | The repository goes public before the final review of security, privacy and git history. A leak would be public before anyone looks for it | Do 4.7 first, then 4.6 |
| C2 | 0.6, 5.3 | "Matches the current design in all themes" and "sufficient contrast in every theme" cannot both hold. Some colours in the current design are below WCAG AA for normal text | Keep the look, shift only the failing shades by the smallest amount that passes |
| C3 | 3.1, 1.8 | There are three settings layers per user, but also "an override per device". A device is not a layer | Keep the device override in the browser's local storage. It only picks phone, tablet or desktop |
| C4 | 5.1, 2.6 | An AI agent must write configuration, but the instructions may never ask for a token | The agent uses the access to Home Assistant that the user already gave it, through Home Assistant actions. Snugboard never handles a token. Proven in 0.1 |
| C5 | 4 rule 5, repository | "Nothing merges red" cannot be enforced by GitHub on a private repository on the Free plan | Wouter takes GitHub Pro. A merge script until it is active |
| C6 | 5.1, private phase | "Signed releases" and CodeQL are not available for a private repository on this plan | Checksums, a component list and open source scanners now. Attestations and CodeQL when the repository is public |

## 2. Gaps

| # | Gap | Proposal |
|---|---|---|
| G1 | No supported browser floor, although old wall tablets are the target | Set it in 0.1, starting from Home Assistant's own legacy floor (Chrome 67, Safari 15.4) and measuring what a higher floor saves |
| G2 | The done-when of phase 0 needs 0.4, 0.5 and 0.6 together, but no sub-phase owns that | Add an integration task at the end, owned by the phase owner |
| G3 | "Visible in the demo house without manual work" does not say where. A hosted preview would be public | A build artifact plus one local command. No public hosting before phase 4.3 |
| G4 | 0.7 loads a build into a real home | Try it in a disposable Home Assistant container first. The real home needs a separate write-up and Wouter's yes |
| G5 | 1.9 does not depend on 1.6 and 1.7, although pages use the fallback card and the history pop-up | Add both dependencies |
| G6 | Icons and fonts are not chosen, and the demo runs without Home Assistant | Decide in 0.1. Material Design Icons are Apache-2.0, which is compatible. Fonts: system fonts only |
| G7 | The monthly beta test has no owner | A scheduled job in 0.4 |
| G8 | Hiding something in a dashboard is not security. Home Assistant lets every signed-in user read the area, device and entity lists | Say so in the threat model (0.3) and in the interface text of phase 2 |
| G9 | What happens to a user's settings when that user is deleted | Remove them on Home Assistant's `user_removed` event (2.1) |

## 3. Risks that are new or bigger than the plan says

| Risk | Measure |
|---|---|
| Small models write outdated Home Assistant code. Home Assistant 2026.9 and later use `probatio` instead of `voluptuous`, and Python 3.14 | Leads quote the relevant source of the pinned Home Assistant version in every backend task |
| The common Python test package for custom integrations had its last release on 25 October 2026, before 2026.11.0 | Check in 0.1. Fallback: test against a real Home Assistant container |
| Actions on a private repository has a monthly limit | Path filters, one browser on branches, the full matrix once a day |
| The review for the default Marketplace list takes months, according to its own documentation | Apply early in phase 4. The announcement must not depend on it |
| A list of private names to scan for would itself leak them | Keep the list in `docs/private/` and check it in a local hook, never in CI |

## 4. Answers to section 3.5

Checked on 28 December 2026 against the source of Home Assistant 2026.12.3. These are answers from documentation and source. The working proofs are sub-phase 0.1.

### 4.1 How to offer the dashboard: a custom panel

The integration registers its own panel, without a dashboard strategy.

| | Dashboard strategy | Custom panel |
|---|---|---|
| Edit mode | Home Assistant opens its own strategy dialog. "Take control" turns the result into a fixed dashboard that no longer builds itself. The pencil would compete with this | Fully ours |
| Per user | One stored configuration per dashboard. Saving needs an administrator | We load and store per user through our own commands |
| Upgrade safety | Depends on cards, views and layout of Home Assistant | Depends on four properties: `hass`, `narrow`, `route`, `panel` |
| Setup | A resource must be registered and a dashboard created | The integration registers the panel itself |
| Downside | | Snugboard cannot be mixed with other cards in one dashboard, and we build navigation and layout ourselves |

"Both" doubles the test work and has no user yet, so it is dropped.

Sources: [strategies](https://developers.home-assistant.io/docs/frontend/custom-ui/custom-strategy), [custom panels](https://developers.home-assistant.io/docs/frontend/custom-ui/creating-custom-panels), [`panel_custom`](https://github.com/home-assistant/core/blob/2026.12.3/homeassistant/components/panel_custom/__init__.py), [`hui-root.ts`](https://github.com/home-assistant/frontend/blob/20261125.7/src/panels/lovelace/hui-root.ts), [saving a dashboard](https://github.com/home-assistant/core/blob/2026.12.3/homeassistant/components/lovelace/websocket.py)

Still to prove: choosing the panel as a user's default page, use in the companion apps, and hiding the sidebar on a wall tablet.

### 4.2 Settings for users without administrator rights: our own store

The integration keeps its own versioned store and offers its own WebSocket commands. The server takes the user from the connection, never from the message. House commands require an administrator.

Home Assistant also has `frontend/set_user_data`, which works for every user. It accepts any value without our validation or migration, so it does not meet section 3.2.

Reading works too: the lists of floors, areas, devices and entities do not require an administrator.

Sources: [`frontend/storage.py`](https://github.com/home-assistant/core/blob/2026.12.3/homeassistant/components/frontend/storage.py), [registry commands](https://github.com/home-assistant/core/tree/2026.12.3/homeassistant/components/config)

### 4.3 Private repositories in the Marketplace: no

The Marketplace documentation requires a public repository and says the connection does not request access to private ones. The HACS documentation says the same. Private builds need the route of 0.7.

Sources: [Marketplace](https://next.home-assistant.io/integrations/marketplace/), [HACS and the Marketplace](https://hacs.xyz/docs/marketplace/), [private repositories](https://hacs.xyz/docs/faq/private_repositories/)

### 4.4 Minimum Home Assistant version: 2026.11.0

This confirms the starting point. The Marketplace first ships in 2026.11.0, so there is one installation route to support. The panel option `handle_safe_area` is already there from at least 2026.9.0. The current stable version is 2026.12.3. CI tests the minimum, the current and the beta version.

Sources: [Home Assistant releases](https://github.com/home-assistant/core/releases), [HACS and the Marketplace](https://hacs.xyz/docs/marketplace/)

## 5. GitHub limits

- Branch protection: this repository returns "Upgrade to GitHub Pro or make this repository public". [Plans](https://docs.github.com/en/get-started/learning-about-github/githubs-plans)
- Attestations: public repositories only on Free, Pro and Team. [Use artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)
- Code scanning on private repositories needs a Code Security license. [About code scanning](https://docs.github.com/en/code-security/code-scanning/introduction-to-code-scanning/about-code-scanning)

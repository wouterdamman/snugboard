# 0001: Starting points

- **Date:** 2026-12-28
- **Status:** accepted
- **Decided by:** Wouter

## Question

Which choices are fixed before the work starts?

## Result

Taken from [PROJECT.md](../PROJECT.md), section 2.

| Topic | Decision |
|---|---|
| Name | Snugboard. No GitHub repository with this name was found. Domain and trademark are not checked yet |
| Form | One package: a custom integration that ships its own dashboard frontend. The integration is needed for the setup menu |
| Cards | All our own. No `button-card`, Bubble Card, Browser Mod or other add-ons |
| Screens | Phone, tablet and desktop, chosen by screen size, with an override per device |
| Settings | Three layers: automatic, house, user |
| Languages | English first, Dutch second, others through contributions |
| Accessibility | Target WCAG 2.2 level AA |
| Network | No outside calls. Works fully offline |
| License | AGPL-3.0. It has to stay open source |
| Distribution | Home Assistant Marketplace (formerly HACS, built in since 2026.11) |
| Current dashboard | Keeps running next to Snugboard until Wouter approves the switch |

**License note.** AGPL does not forbid selling. It makes anyone who distributes a changed version, or offers it over a network, share their source under the same license. Wouter knows this and chose open source over a non-commercial license.

## Reason

Wouter made these choices during the brainstorm that ended on 28 December 2026. There was no vote. A later decision can replace one of them, with a new number.

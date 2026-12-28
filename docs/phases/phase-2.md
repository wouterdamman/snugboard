# Phase 2: Edit mode

Status: Not started. Blocked by the gate of phase 1.

Taken from [PROJECT.md](../PROJECT.md), section 6. If the two differ, PROJECT.md wins.

**Goal:** make it yours, by hand or through an AI.

## Sub-phases and dependencies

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

## Security acceptance points

From the [threat model](../security/threat-model.md). Short extra points for the gate:

- Safety settings stay outside import and export, and a normal save cannot remove one. Every save carries its base revision (T46).
- Limits on size, depth and rate; a failed write is reported; a damaged or newer store file never loses a layout (T23, T27, T28).
- System users and inactive users are refused on both layers; a house write is logged without its settings (T21, T24).

## Gate

Question for Wouter: **Is changing something a pleasure?**

The gate opens only after an independent report from Fable and Wouter's explicit approval. Phase 3 does not start before that.

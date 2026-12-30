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

## Found by Fable in phase 0, to repair in 2.1

Each one gets a test that fails before the repair.

- **M5:** an open subscription to the settings goes silent after the integration is reloaded. The page keeps showing old settings until it is loaded again (`websocket_api.py`, `store.py`).
- **L1:** a settings file that is valid JSON with the wrong shape stops the whole integration from starting (`store.py`).
- **L2:** the personal layer of a deleted user stays in the settings file.
- **L3:** an unknown key is repeated in the error message as it came in, line breaks included, so it can fake a line in the log (`validation.py`, `services.py`).
- **L4:** the validate command has no limit on the size of what it checks.
- **L5:** the subscription of a normal user fires when another user saves a personal layer. It shows that something was saved, not what.

## Points from reviews of phase 1

- **Sensors on the Security page:** let a person take one off, for example a vibration sensor on a washing machine ([0023](../decisions/0023-floors-and-more-sensors.md)), and say which doors are inside.
- **A long state text:** a state of more than 40 characters is cut, and it can be read in full nowhere.
- **The dash for a room without a sensor** on its tile.
- **A home without areas** has only the page of things without a room.
- **Safety sensors that are gone:** an entity without a registry entry (for example YAML without `unique_id`) disappears from Home Assistant completely when its integration is gone, so the data has no trace of it and a room can look fine without its smoke detector. Let the settings remember which safety sensors a house has, so that a missing one shows as not reporting (contract 1.2, section 5, "The room tile and text that is not a state").

## Security acceptance points

From the [threat model](../security/threat-model.md). Short extra points for the gate:

- Safety settings stay outside import and export, and a normal save cannot remove one. Every save carries its base revision (T46).
- Limits on size, depth and rate; a failed write is reported; a damaged or newer store file never loses a layout (T23, T27, T28).
- System users and inactive users are refused on both layers; a house write is logged without its settings (T21, T24).

## Gate

Question for Wouter: **Is changing something a pleasure?**

The gate opens only after an independent report from Fable and Wouter's explicit approval. Phase 3 does not start before that.

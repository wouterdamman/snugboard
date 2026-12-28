# 0009: Per-user settings store and the action route for AI agents

- **Date:** 2026-12-28
- **Status:** proposed
- **Decided by:** a vote

## Question

How are house and user settings stored and written, and how does an AI agent write them without Snugboard handling a token? Part of this is already decided by the plan review (own store, user from the connection). One point is a real choice: what happens when an action is called without a user.

## Facts

Proofs on Home Assistant 2026.11.0 and 2026.12.3, both green, rerun by the lead and by the phase owner (34 and 28 checks, 0 failed): branches `proof/0.1.3-store` (store and WebSocket commands) and `proof/0.1.4-actions` (actions). The contract is in [0.1-interfaces.md](../contracts/0.1-interfaces.md).

- The store is a Home Assistant `Store` (`snugboard.settings`, version 1, `{house, users: {<user id>: ...}}`). It survives a reload of the integration.
- The user is `connection.user.id`; message schemas reject extra fields, so a message cannot name another user (`invalid_format`). `save_house` is wrapped in `require_admin` (non-administrator gets `unauthorized`), and the house layer stayed unchanged.
- Actions `snugboard.validate_settings` and `snugboard.save_settings` use the caller's own Home Assistant access. The code contains no token handling (AST check of the integration, and none of four token values appears in the container log). Invalid input returns `<path>: <reason>` lines (REST 400, WebSocket `service_validation_error`).
- Home Assistant's own admin helper for services lets a call without a user id through (`if call.context.user_id:`, `helpers/service.py`). Snugboard therefore checks the administrator itself. An automation without a user, calling `save_settings` for the user layer, was refused.

Not tested: ban behaviour after repeated 401s on the REST route, a script started by a user, an administrator-less automation on the house layer (covered by code, not run), reload of the actions.

## Options (for the open point: a call without a user id)

**Hard requirement, not open to the vote:** a call without a user never writes the house layer, unless the option shows how the write stays traceable and limited to administrators.

1. **Refuse both layers** (implemented). Simple and safe; an automation cannot configure Snugboard.
2. **Allow the house layer for calls without a user.** Lets automations and blueprints set house settings; any automation author then writes the house layer, and the log cannot say who.
3. **Allow only through a dedicated service account (administrator user) created by the owner.** More setup, clear audit trail.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Simplicity and upkeep | | | |
| 2 | Security and failure | | | |
| 3 | User and existing conventions | | | |

## Result

Open until the vote has been held. The rest of this decision (own store, user from the connection, house layer checked in the integration, actions through Home Assistant's own access) follows the plan review and the proofs.

## Reason

Open.

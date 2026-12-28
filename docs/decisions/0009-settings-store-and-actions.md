# 0009: Per-user settings store and the action route for AI agents

- **Date:** 2026-12-28
- **Status:** accepted
- **Decided by:** a vote of three independent agents

## Question

How are house and user settings stored and written, and how does an AI agent write them without Snugboard handling a token? Part of this is already decided by the plan review (own store, user from the connection). One point is a real choice: what happens when an action is called without a user.

## Facts

Proofs on Home Assistant 2026.11.0 and 2026.12.3, both green, rerun by the lead and by the phase owner (34 and 28 checks, 0 failed): branches `proof/0.1.3-store` (store and WebSocket commands) and `proof/0.1.4-actions` (actions). The contract is in [0.1-interfaces.md](../contracts/0.1-interfaces.md).

- The store is a Home Assistant `Store` (`snugboard.settings`, version 1, `{house, users: {<user id>: ...}}`). It survives a reload of the integration.
- The user is `connection.user.id`; message schemas reject extra fields, so a message cannot name another user (`invalid_format`). `save_house` is wrapped in `require_admin` (non-administrator gets `unauthorized`), and the house layer stayed unchanged.
- Actions `snugboard.validate_settings` and `snugboard.save_settings` use the caller's own Home Assistant access. The code contains no token handling (AST check of the integration, and none of four token values appears in the container log). Invalid input returns `<path>: <reason>` lines (REST 400, WebSocket `service_validation_error`).
- Home Assistant's own admin helper for services lets a call without a user id through (`if call.context.user_id:`, `helpers/service.py`). Snugboard therefore checks the administrator itself. An automation without a user, calling `save_settings` for the user layer, was refused.

Not tested: ban behaviour after repeated 401s on the REST route, a script started by a user, reload of the actions.

## Options (for the open point: a call without a user id)

**Hard requirement, not open to the vote:** a call without a user never writes the house layer, unless the option shows how the write stays traceable and limited to administrators.

1. **Refuse both layers** (implemented). Simple and safe; an automation cannot configure Snugboard.
2. **Allow the house layer for calls without a user.** Lets automations and blueprints set house settings; any automation author then writes the house layer, and the log cannot say who.
3. **Allow only through a dedicated service account (administrator user) created by the owner.** More setup, clear audit trail.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Simplicity and upkeep | 1 | One rule without exceptions, already built and proven | Automations cannot change Snugboard settings |
| 2 | Security and failure | 1 | It fails closed. Home Assistant's own helper lets a call without a user through | People may store an administrator token in a script instead |
| 3 | User and existing conventions | 1 | An agent with its own access has a user, so the intended route works. Allowing it later breaks nobody | Changing the house theme at sunset is a reasonable wish that this blocks |

## Result

**Option 1: a call without a user is refused for both layers**, 3 to 0. All three said that option 2 breaks the hard requirement: the write is not traceable and not limited to administrators.

Proven after the vote by the phase owner on 2026.11.0 and 2026.12.3 (`proof/0.1.4/no_user_house.py`): an automation without a user tried to write the house layer every minute. It was refused each time, and the house layer stayed as the administrator had set it.

The rest is accepted as proven: our own store, the user from the connection, the house layer checked in the integration, and actions through the caller's own access.

Conditions for phase 2.1, and input for the threat model (0.3):

- The refusal says why, and what to do instead.
- Check that the user exists and is active, for the user layer too. The proof only checks that there is a user id.
- Test a script started by an administrator and by a normal user. It is not known which user such a call carries.
- Log the user id and the layer of each house write, without the settings.
- Set a limit on the size and depth of `settings`. Every user can write to the store.
- Decide whether `validate_settings` may run without a user. It stores nothing.

## Reason

Refusing is safe and can be relaxed later, the reverse would break people. The best argument of the losing side: automations that change a theme are a reasonable wish. A narrow action could serve that later.

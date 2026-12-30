# 0031: How the panel gets its settings

- **Date:** 2026-12-30
- **Status:** accepted, easy to undo
- **Decided by:** a vote of three independent agents. Hearing about changes: 2-1. The first draw: 3-0

## Question

How does an open panel hear about a change? And what does it draw before the settings are there, when the first tiles may not wait?

## Hearing about changes

1. **A subscription** through `hass.connection`, inside the one function that checks every message (T10). At once, and the normal way of Home Assistant. But that object also holds the login, and the panel never touched it.
2. **Asking again** through `callWS`: at the start, after a reconnect, when the page becomes visible, and with the check of the connection every 30 seconds.
3. **A question that waits** until something changes. At once and without new access, but an unusual form.

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Consistency and upkeep | 2 | It fits the source, which opens no subscription, and M5 and L5 disappear with the command | 30 seconds looks slow to somebody who edits on a phone and watches the wall tablet |
| 2 | Security and failure | 2 | No access to the object with the login, and every question repairs an earlier failure. A subscription goes silent when the integration reloads while the connection stays | A safety setting reaches another open screen later |
| 3 | Use | 1 | People expect the wall tablet to follow at once. Half a minute looks broken | It opens a way to the object with the login |

**Option 2, 2-1.** The command `subscribe` is removed. The answer is "unchanged" when nothing changed, so a question stays small. If half a minute turns out to annoy people, option 1 can still be added.

## The first draw

1. **Automatic first,** then move the tiles. A hidden room can flash at every opening.
2. **The house order comes with the registration of the panel,** which Home Assistant's page has before it loads us.
3. **Remember it in the browser.** New use of browser storage, and room ids of a user stay on a shared tablet.

All three voted for option 2, on the condition that it does not disturb open pages. We then read the frontend (20261125.7, `partial-panel-resolver.ts` `_updateRoutes`, `ha-panel-custom.ts` `update`): when Home Assistant announces a changed registration, every open panel is built again. So we never announce it. We give the registration an object of our own and change it after a house save. `panel_custom.async_register_panel` copies only the outer object and `get_panels` reads it at every request, so a new page has the new order.

Two voters had already named this form in their condition. The third voted again with these facts and chose it.

**Conditions that we took over:** the object changes only after the file is written, it is new at every setup, it never holds safety settings, and a container test on both versions of Home Assistant looks whether `get_panels` really gives the new order.

## The arguments against

- It leans on an object that is shared without a promise. If Home Assistant ever copies it, new pages get the order of the last start and move their tiles once, as in option 1.
- After a house save an open page is built again when something else changes the list of panels, or after a reconnect. The address brings the page back. A dialog is lost and nothing is sent. The pencil (2.4) has to think of its draft.
- Somebody with a personal order still sees the tiles move once at the start.

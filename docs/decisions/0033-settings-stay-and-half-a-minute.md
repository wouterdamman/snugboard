# 0033: The settings stay after a removal, and another screen follows within 30 seconds

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** the product owner, on the advice of the phase owner. No vote: both are easy to undo

## Decision

1. **Removing Snugboard keeps its settings file.** Installing it again brings everything back. [docs/settings.md](../settings.md) says how to remove the file.
2. **A change shows on another screen within 30 seconds** ([0031](0031-how-the-panel-gets-settings.md)). On the screen where a person saves it shows at once.

## Why

1. Many people remove and add an integration to repair something. Losing every choice then is worse than a small file that stays.
2. Showing it at once everywhere needs a subscription, and for that our code would need an object that also holds the login.

## Arguments against

1. Somebody who removes Snugboard expects that nothing stays behind, and the file says who has large text or strong contrast.
2. Two people next to each other with a phone and a tablet see a difference for up to half a minute, and can think that the save failed.

## To undo

1. Remove the file in `async_remove_entry` of the integration.
2. A shorter time between two questions, or a subscription.

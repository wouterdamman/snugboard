# 0029: Safety settings have a place of their own

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** a vote of three independent agents, 3-0

## Question

Some settings of a house protect it: what always asks for a confirmation, which doors are inside, which sensors are off the Security page, which safety sensors must exist, and when a silent device is old. A normal save, an import or a misled agent must never empty them (T46). Where do they live?

## Options

1. **Inside the house layer.** A house save compares old and new and refuses to drop an entry. Import and export filter these keys.
2. **A section of their own,** with its own revision and its own command for administrators. A house save cannot carry them. A change that makes the house less safe is refused with the list of what gets weaker, and is stored only when that exact list comes back.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Consistency and upkeep | 2 | The rules follow from the structure. With option 1 every later save, reset, migration, import and export has to remember the exception | A third section, revision and command |
| 2 | Security and failure | 2 | It fails closed without a filter that somebody can forget | Sending the list back is no proof of a person |
| 3 | Use | 2 | An agent often leaves out what it did not mean to change. That cannot touch safety now, and the list is the text of the dialog | Two places and two commands to learn |

## Result

Option 2, 3-0. Taken over from the voters: no action can write safety, and the comparison and the save happen in one step under a lock.

## Reason

A rule that follows from the structure cannot be forgotten. The losing side is right that nothing proves that a person said yes: whoever has the access of an administrator can send the list back. Home Assistant decides who is one.

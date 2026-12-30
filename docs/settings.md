# Settings

Snugboard builds itself from the rooms in Home Assistant. Settings only hold what somebody wants to be different. There is no screen to edit them yet: that comes later in phase 2. Until then they can be read and written with three actions.

## Whose settings

| | Who can change it | For whom |
|---|---|---|
| **House** | administrators | everybody |
| **Yours** | you | only you, on top of the house |
| **Safety** | administrators, not through an action | everybody. Nobody can override it |

Leave something out and it is as the layer below has it. Save an empty layer to start again.

Everybody who signs in can read the settings of the house. An administrator of Home Assistant can read every layer, because it is in a file on the server. **Hiding only tidies the screen.** It does not stop anyone from seeing or using a thing.

## What works now

```json
{
  "rooms_order": ["kitchen", "hall"],
  "rooms": {
    "attic": { "hidden": true }
  }
}
```

- `rooms_order`: these rooms come first on their floor, in this order. The other rooms follow as they were. Your list goes on top of the list of the house.
- `rooms`, then the id of a room, `hidden`: the room is gone from Home, Lamps and Climate. Security always shows everything, and the address of the room still works. Use `false` in your own layer to show a room that the house hides.

The ids are the area ids of Home Assistant. An id that does not exist is kept and ignored. The check command warns about it.

[settings.schema.json](../custom_components/snugboard/settings.schema.json) has every key, also the ones that are stored but not used yet. A save tells which ones those are, in `not_applied`.

An open dashboard shows a change within 30 seconds, or at once when it is opened again.

## The actions

In Home Assistant, under Developer tools, Actions:

1. `snugboard.get_settings` gives the layers and a `revisions` number for each.
2. `snugboard.validate_settings` checks a layer and stores nothing. `errors` stop a save. `warnings` do not: they name the ids that Home Assistant does not have, often a typing mistake.
3. `snugboard.save_settings` replaces one whole layer. Give the `base_revision` that you read. It is a long number, or 0 when nobody saved this layer yet.

```yaml
action: snugboard.save_settings
data:
  layer: user
  base_revision: 0
  settings:
    rooms_order: [kitchen, hall]
```

**For somebody else.** An administrator can read and save the layer of another person: add `user_id` to `get_settings` and `save_settings`. A `person` entity has it in its attribute `user_id`. So nobody needs the password or the token of another person. Home Assistant logs who changed whose settings, never what.

A save replaces the layer: start from what you read, or you lose the rest. An automation that runs by itself has no user, so it cannot save. A script that you start yourself has your access.

| The error starts with | It means | Do this |
|---|---|---|
| `invalid_settings` | Something in the settings is wrong. Each line names the place | Repair it |
| `conflict` | Somebody saved in the meantime | Read again, make your change on top, save |
| `unauthorized` | No user, or the house without being an administrator | Use the access of the right person |
| `unknown_user` | There is no active person with that `user_id` | Look at the `person` entity again |
| `too_fast` | More than ten saves at once | Wait a few seconds |
| `read_only` | The settings file cannot be used | See Repairs in Home Assistant |
| `not_loaded` | Snugboard is not set up, or is being loaded again | Try again in a moment |
| `write_failed` | The disk did not take it. Nothing changed | Look whether the disk is full |

Limits: 64 KiB per layer, 2,000 keys and list entries, 256 characters per text, 8 levels deep. A name or an id with a character that nobody can see, such as a line break, is refused (`not_visible`).

## The file, and what if it breaks

The settings are in `.storage/snugboard.settings` of Home Assistant, so they are in its backups. Snugboard keeps up to three copies next to it, `snugboard.settings.backup.<time>`, one per day and one before an update of the format. Copies older than 30 days are removed.

- **Damaged file:** Snugboard still starts. The damaged part comes from the newest copy, or is empty. The damaged file is kept for 30 days, and Repairs says its name.
- **File from a newer version:** it is not touched. The dashboard shows the automatic layout and nothing can be saved until the newer version is back.
- **You put an older file back:** restart Home Assistant, or load Snugboard again under Settings, Devices and services. Without that Snugboard notices it at the next save, uses it, and does not write over it.
- **Snugboard is removed:** the file stays, so a new installation has everything back. To remove it too, delete the files in `.storage` whose names start with `snugboard.settings`, after removing Snugboard and restarting Home Assistant.
- **Somebody is removed from Home Assistant:** the settings of that person go too. They can still be in a copy for 30 days.

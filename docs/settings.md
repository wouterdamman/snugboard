# Settings

Snugboard builds itself from the rooms in Home Assistant. Settings only hold what somebody wants to be different. People change them with two buttons next to the title: **the pencil** for the rooms on Home and for the things on the page of a room, **the gear** on Home for how it looks. An agent or a script uses the actions below.

## Whose settings

| | Who can change it | For whom |
|---|---|---|
| **House** | administrators | everybody |
| **Yours** | you | only you, on top of the house |
| **Safety** | administrators, not through an action | everybody. Nobody can override it |

**The first time** Snugboard offers a few short questions, above the navigation on Home: what opens a door and how it starts for everybody (administrators), and what is easy for you. You can skip them, and find them again behind the gear.

Leave something out and it is as the layer below has it. Save an empty layer to start again.

Everybody who signs in can read the settings of the house. An administrator of Home Assistant can read every layer, because it is in a file on the server. That includes choices such as larger text. **Hiding only tidies the screen.** It does not stop anyone from seeing or using a thing.

## What works now

```json
{
  "theme": "grey",
  "accent": "#4fb3e8",
  "text_scale": 120,
  "font": "legible",
  "high_contrast": false,
  "extra_labels": true,
  "reduce_motion": true,
  "language": "nl",
  "rooms_order": ["kitchen", "hall"],
  "rooms": {
    "attic": { "hidden": true },
    "kitchen": {
      "name": "The big kitchen",
      "items_order": ["light.counter", "light.ceiling"],
      "extra_items": ["sensor.garden_temperature"],
      "in_use_by": ["binary_sensor.kitchen_motion", "light.ceiling"]
    }
  },
  "items": {
    "light.ceiling": { "name": "Big lamp" },
    "switch.old_plug": { "hidden": true }
  },
  "modules": {
    "greeting": { "on": true, "weather": ["weather.home"] },
    "now": {
      "on": true,
      "lamps": true,
      "rows_order": ["dishwasher"],
      "rows": {
        "dishwasher": {
          "entity": "sensor.dishwasher",
          "is": ["run", "finished"],
          "title": "Dishwasher",
          "text_from": "sensor.dishwasher_time_left",
          "open": "details",
          "icon": "dishwasher"
        },
        "robot": { "entity": "vacuum.downstairs", "open": "room" },
        "power": { "entity": "sensor.power_now", "above": 3000, "open": "room", "room": "hall" }
      }
    },
    "controls": { "on": true, "items": ["climate.living_room", "media_player.kitchen", "cover.garage", "script.water_the_garden"], "lamps": true },
    "media": {
      "on": true,
      "items": ["media_player.kitchen", "media_player.living_room_tv"],
      "radio": [{ "entity": "media_player.kitchen", "source": "Radio North" }]
    },
    "energy": {
      "on": true,
      "grid": ["sensor.grid_power"],
      "grid_turned": true,
      "solar": ["sensor.solar_power"],
      "battery": ["sensor.battery_out", "sensor.battery_in"],
      "battery_turned": false,
      "battery_level": "sensor.battery_level",
      "home": ["sensor.house_power"],
      "car_apart": true,
      "charger_power": "sensor.charger_power",
      "charger_car": "sensor.car_level",
      "charger_state": "sensor.charger_state",
      "charger_mode": "select.charger_mode",
      "charger_limit": "number.charger_limit",
      "devices": ["sensor.dishwasher_power"]
    },
    "remote": { "on": true, "items": ["media_player.living_room_tv"] },
    "rest": { "inside": "sensor.hall_temperature" }
  }
}
```

- `theme`: `device`, `black`, `grey`, `white` or `pastel`. `device` is light or dark, as the device asks, and is what you get without this key.
- `accent`: the colour of what is on, as `#rrggbb`, or `theme` for the one that belongs to the theme. Snugboard makes it lighter or darker where nobody could read it. What needs a look stays orange, an alarm stays red.
- `text_scale`: the size of the text in percent, 80 to 200.
- `font`: `standard` (the one of the device), `legible` (Atkinson Hyperlegible Next, made to tell letters apart) or `round` (Nunito). There are no others: a name or an address of another font is refused.
- `high_contrast`, `extra_labels` (words next to signs), `reduce_motion`: `true` or `false`.
- `language`: `en`, `nl`, or `home_assistant` for the language that each person chose in their profile, which is what you get without this key.
- `setup_done`: `true` when the questions of the setup were answered or skipped, for this layer only. Leave it as you read it: without it the questions are offered again. It is never in a file.

- `rooms_order`: these rooms come first on their floor, in this order, on Home, Lamps and Climate. The other rooms follow as they were. Your list comes first, then the list of the house, then the rest: with `[hall]` for you and `[kitchen, attic]` for the house you see hall, kitchen, attic. A room never leaves its floor. Floors come by level, then the ones without a level, then the rooms without a floor.
- `rooms`, then the id of a room, `hidden`: the room is gone from Home, and it and everything in it from Lamps and Climate. Security always shows everything, and the address of the room still works. Use `false` in your own layer to show a room that the house hides.
- `name` of a room or a thing: another name on every page, at most 80 characters. The question before a lock or a door opens also says the name in Home Assistant.
- `items_order`: these things come first in their group on the page of the room, and on Lamps and Climate. Your list comes first, then the list of the house, then the rest.
- `extra_items`: things from other rooms that this page shows too. They stay in their own room as well. Your list takes the place of the list of the house, so `[]` takes them off. A helper, script, scene, button, number, choice or automation in this list becomes something to operate, also when it is in this room already or in no room at all ([which ones](#controls)).
- `in_use_by`: what makes the room light up on Home, in place of a lamp, media or a sensor that sees somebody. `[]` means that nothing does.
- `items`, then the id of a thing, `hidden`: gone from the pages, and it does not count on the tile. Security still shows a door or a detector, and an alarm always shows.

**Modules** are optional parts. Each is off until `on` is `true`, and the names are a fixed list: nothing else can be added. Your own layer says only what is different, so `{"now": {"on": false}}` turns off for you what the house turned on. With one on, Home has another form. On a wide screen the clock and the list of what goes on stand at the left, the rooms in the middle and the controls at the right. On a narrower one you see one floor at a time, with tabs. Home shows as much as fits on the screen and folds the rest under a heading that says how many more there are. A tap on that heading is your choice, and this device remembers it. A warning never folds.

- `modules.greeting`: a clock with the date, in the time of Home Assistant, and a greeting on a phone. `weather`: where the weather comes from, a list of `weather` entities. The first one that reports is used, with its temperature when it has one. Without it, or with `[]`, there is no weather.
- `modules.now`: a list of only what is going on. When nothing is, there is no list. Nothing takes part before somebody says so.
  - `lamps`: one row that says how many lamps are on.
  - `rows`: the rows, each under a key that you choose. `rows_order` has the keys that come first.
- One row of `rows`:
  - **When it shows.** `entity` decides. Without a condition the row shows while that thing is on, open, playing, cleaning, heating or running, and for a `weather` entity while it rains, snows or storms. With `is` it shows while the state is one of a list, with `is_not` while it is none of a list, with `above` and `below` while the number is higher or lower. More than one: all of them must be true. States are written exactly as Home Assistant has them under Developer tools, States. A `sensor` or a `select` always says something, so it needs a condition. The check command warns with `never_shows` when it has none. `Run` is not `run`: the check warns with `state_differs` when only capitals, spaces, `_` or `-` differ from a state that the entity has or lists, and names the right one. With `state_not_listed` it says that the entity does not have or list that state now, so it only counts when Home Assistant ever writes it exactly so.
  - **What it says.** `title`, or else the name of the entity. After it stands the state of `text_from`, or else that of the entity.
  - **Its sign.** `icon` is `washer`, `dishwasher`, `car`, `bin`, `tv`, `music`, `light`, `power`, `heat`, `water`, `vacuum`, `door`, `motion`, `print`, `clock` or `other`. Without it the sign follows from the icon of the entity in Home Assistant, or else from what it is.
  - **What a tap opens.** `open` is `room` (the room of the entity, or the one in `room`), `lamps`, `climate`, `security` or `details` (the history, for things that have one). Without it the row cannot be pressed. A link or an action is not possible.
  - **For whom.** `hidden: true` in your own layer takes a row away for you. `always: true`, only in the layer of the house, means that nobody can hide or change that row for themselves, and it stands first. It is no safety function.
  - **When the entity does not report**, the row does not disappear in silence: a line under the list says "Not known now" with its name. The same when its state is empty, or when `above` or `below` asks for a number and the state is none.
  - Alarms do not depend on any of this. They have the line above, which no module can hide, and a thing that gives an alarm stands there and not in the list.
- `modules.controls`: a few things to operate on Home. When room is short the last ones fold first. `items`: which ones, in this order: a thermostat (`climate`), a media player, a blind, a garage door, a gate, a plug (`switch`), or one of [these](#controls). Without it, or with `[]`, there are none. `lamps`: a last line to turn all the lamps off. It leaves a lamp that asks first as it is.
- `modules.media`: a page in the bar with the speakers, which of them play together, and the TVs ([more](#the-page-media)). `items`: what is on it, `media_player` entities. Without it, or with `[]`, every one that is shown in a room. `radio`: at most 8 sources that the button Radio can start, each with the speaker in `entity` and the source in `source`, exactly as the attribute `source_list` of that speaker has it. Without it there is no such button. A source can be a favourite with a name in it, so a file without names has none of them.
- `modules.energy`: a page in the bar with the power of the sun, the house, the grid, the battery and the charger ([more](#the-page-energy)). With only `on` it shows what the energy settings of Home Assistant have. The rest is for what is missing there, and goes before it.
  - `grid`, `battery`: one power sensor that counts both ways, or two: first what comes from the grid or out of the battery, then what goes back or in. `solar` and `home` (the meter of the whole house): one. Each sensor has to have a unit of power, such as W or kW.
  - `grid_turned`, `battery_turned`: `true` when the page says the opposite of what happens. Positive is from the grid and out of the battery.
  - `battery_level`: a sensor in percent.
  - `car_apart`: `true` when the meter in `home` does not count the car, because the charger has a connection of its own.
  - `charger_power`, `charger_car` (how full the car is, in percent), `charger_state`: sensors. `charger_mode`: a `select` or `input_select`. `charger_limit`: a `number` or `input_number`. Each can be left out.
  - `devices`: at most 12 power sensors, in place of the devices of Home Assistant. `[]` in any of these lists means: as Home Assistant has it.
- `modules.remote`: a remote for a TV, on a page of its own. The card of that TV gets a button for it. `items`: which TVs, `media_player` entities. Without it, or with `[]`, there are none.

- `modules.rest`: for a tablet on the wall that nobody touches ([more](#a-tablet-on-the-wall)). `inside`: the sensor of the temperature inside, beside the weather. That is the only key: whether a device rests, and when, is kept on that device.

### The page Media

- **A group** is what Home Assistant reports: two speakers that each name the other. The page changes after the speakers did, and not before.
- **Who can play together:** speakers of one integration that Home Assistant can group. What happens to the others when the one that started the group leaves is up to the brand: with some they play on, with others they stop.
- **The slider of the whole group** shows the average. It moves everybody by the same number and keeps the difference, also when somebody slides to 0 or 100 and back before letting go. Nothing is sent before that. Somebody who lets go at 0 has all speakers at 0: Snugboard does not remember the old volumes.
- **A speaker in `deliberate`** is not moved by that slider, and "Pause all" leaves it alone. Its name stands there. Its own slider asks first, and so does letting it play along.
- **Nobody tried it with real speakers yet.** It was built from the source code of Home Assistant.

### The page Energy

- **What it reads:** the energy settings of Home Assistant, the states of the sensors, and the statistics of today and the last 24 hours. It asks when the page opens and every five minutes while somebody looks. It changes nothing there and keeps nothing on the device.
- **Who can see it:** every user of the home. Energy use tells when a house is empty. Home Assistant shows the same numbers to every user, so Snugboard hides nothing. Think of that before you give somebody an account.
- **"House" is without the car**, when the power of the charger is known. It is grid plus sun plus battery, minus the charger, unless `home` has a meter. When one of those does not report, the house is "Not known" and not a wrong number. When Home Assistant keeps no history of the charger, the line of 24 hours says "House with the car".
- **Where the sun goes** is measured for the grid and the battery. For the rest Snugboard chooses an order: first the house, then the car. No meter can tell which of the two got the sun, so this is a choice and not a measurement.
- **Without power sensors** there is no "Now". Today and a line per hour come from the meters.
- **Full around** is there only when the energy settings know the capacity of the battery. It counts on as the battery charges now, so it changes.
- **A charger** is shown, and with `charger_mode` and `charger_limit` operated, under the same rules as every other [control](#controls). Snugboard knows no brand, and plans nothing.
- **Nobody tried it with a real meter, battery or charger yet.**

### A tablet on the wall

A device that nobody touches for a while can show only a clock. Turn it on **on that device**: the gear, "A tablet on the wall". It is kept in the browser of that device, so a phone of the same user does not do it, and no action or file can turn it on.

- **By day** it shows the time, the date, the weather and the temperature inside, then what needs attention, and at most two rows of Now. The weather is that of `modules.greeting.weather`, also when the greeting is off. **At night** it shows only the time, in dark red. Both times are those of Home Assistant.
- **An alarm** comes on the whole screen at once: what the Security page calls an alarm, such as smoke, water or a siren. No setting turns that off. A tap goes to Security and operates nothing. One that ended before anybody saw it stays, with its times, until the first tap or until the page loads again.
- **It is not an alarm system.** It makes no sound, and when the screen of the tablet is off nobody sees anything.
- **Without a connection** it says since when, and everything that could be old goes away. An alarm that was there stays.
- **The first tap** only takes this screen away. The dashboard under it does not get that tap, nor a second one within a third of a second.
- **It does not rest** while the pencil or the gear menu is open, so nothing that was not saved is lost. An open question, such as "Open the garage?", is answered with no.
- **After the page loads again** the time starts by itself. When the page cannot load at all, the browser shows its own error, and Snugboard cannot help that.
- **Burn-in:** everything moves a little every minute. Nobody can promise that a screen does not wear.

A page in a browser cannot make a screen darker, keep it on or turn it on. This can. It was read in the documentation on 2027-01-02, and not tried on a tablet:

| Wish | Android | iPad |
|---|---|---|
| Brightness | An automation that sends `command_screen_brightness_level` to the Home Assistant app | An automation that sends `kiosk_set_brightness` to the app in its kiosk mode |
| Keep the screen on | "Keep screen on" in the settings of the app | The settings of the iPad, or the kiosk mode |
| Turn the screen on when somebody comes near | A motion sensor and an automation that sends `command_screen_on` | |

The kiosk mode of the app on iPad has a clock of its own. Use one of the two.

### The remote of a TV

- **Which TVs:** those of the integrations Android TV Remote (`androidtv_remote`), Apple TV (`apple_tv`), LG webOS (`webostv`), Philips (`philips_js`), Roku (`roku`), Samsung (`samsungtv`) and Sony Bravia (`braviatv`). Except for LG, Home Assistant has to have a `remote` entity of the same device and the same integration, and it has to be enabled. Another TV gets a page that says that there is no remote for it.
- **Nobody tried it on a real TV yet**, of any brand. The names of the keys come from the documentation of Home Assistant ([per brand](contracts/3.3b-remote.md#1-which-tvs)).
- **What it can do:** arrows, OK, back and home, and when the TV can: louder, softer, mute, on and off, and its sources or apps. The names of the keys are fixed. Nothing in the settings can add a command.
- **Holding** an arrow or the volume repeats it, until you let go and never longer than 10 seconds.
- **A TV that is in `deliberate`** has no keys: it would ask at every one. Turn on "Ask first" for a TV or a remote, and this page says so.
- It says what the TV reports, and never that a key worked. Some TVs cannot be turned on over the network when they are off: see the page of the integration in Home Assistant.

### Controls

A thing that is in `extra_items` of a room, or in `modules.controls.items` while that module is on, can be operated. Nothing becomes a control by itself, and never because of its name.

- **Which kinds:** `input_boolean`, `automation`, `script`, `scene`, `button`, `input_button`, `number`, `input_number`, `select` and `input_select`. In `modules.controls.items` also `climate`, `media_player`, `cover` and `switch`, with their own card in a short form. Another kind there, such as a lock, shows nothing. Dates, times and texts cannot be changed from Snugboard.
- **What it sends:** on and off, run and stop, press, one number between `min` and `max`, or one option that the thing lists. A script gets no fields.
- **It asks first** for a script, scene, button or automation, because one of those can open a door. Only an administrator can take that away for one thing, on the screen: Security, "Safety settings", "Need not ask". No action and no file can.
- **What it says after a press:** "Sent. Home Assistant took it." for a script, scene or button. That is not proof that the work was done.

The ids of rooms are the area ids of Home Assistant, the ids of things are its entity ids. An id that does not exist is kept and ignored. `snugboard.validate_settings` warns about it.

[settings.schema.json](../custom_components/snugboard/settings.schema.json) has every key. All of them work now. A later version can store a key before it does something: a save tells which ones those are, in `not_applied`.

An open dashboard shows a change within 30 seconds, or at once when it is opened again.

**A tablet that everybody shares** keeps the look of the last person on the device until somebody else opens Snugboard there, or until that person chooses "Start again" behind the gear. Somebody else does not get it. It is only the look: names, rooms and safety settings are not kept on the device.

## The safety settings

An administrator finds them at the bottom of the page Security. They are for everybody, and only this screen can change them.

- **Ask first:** a switch, button, script or blind that opens a door, gate or garage. Snugboard asks before it does something. That is all: the thing does not come on the page Security, and hiding its room does not change it. It cannot see this by itself, so choose them. A scene or script does not say what it does: choose the scene or script too.
- **Doors and windows inside**, and **Off the Security page:** what no longer has to say that it is open or stopped reporting. An alarm, such as smoke, gas, water or carbon monoxide, always shows.
- **Must be there:** the sensors that this house has to have. Home Assistant can forget a sensor completely when its integration is gone. Then Snugboard still says that it does not report.
- **When is a state old?** After 24 hours, or what you choose, a detector or a thermometer shows how old its state is. It is no warning: many detectors only speak when something changes. To hear that one is gone, use Must be there.

A change that makes the house less safe shows what changes, and asks. Until the page has read these settings, everything asks first.

**After damage.** When these settings were damaged and there is no copy, everything asks first, and Security says so. An administrator chooses them again and presses Done, also when there is nothing to choose. An agent sees `safety: null` and `safety_problem: "lost"`.

When there is a copy, Snugboard uses it. Security says of when the copy is, because what was chosen after that is not in it. An administrator looks at the parts and presses Done, also when nothing has to change. An agent sees the settings of the copy, `safety_problem: "from_copy"` and `safety_copy_from`, the moment in milliseconds.

These settings help against a wrong tap. They do not lock anything: somebody with access to Home Assistant can still use a switch there.

## The actions

In Home Assistant, under Developer tools, Actions:

1. `snugboard.get_settings` gives the layers and a `revisions` number for each. `may_save_house` says whether you may change the house, `problem` why nothing can be saved now (or nothing), and `version` which version of the format this is.
2. `snugboard.validate_settings`, with `layer` and `settings`, checks a layer and stores nothing. `errors` stop a save. `warnings` do not: they name the ids that Home Assistant does not have, often a typing mistake.
3. `snugboard.save_settings` replaces one whole layer. Give the `base_revision` that you read. It is a long number, or 0 when nobody saved this layer yet. The answer has the new number as `revision`.

```yaml
action: snugboard.save_settings
data:
  layer: user
  base_revision: 0
  settings:
    rooms_order: [kitchen, hall]
```

**To undo a change:** read again, put the old values back in what you read (leave out a key that was not there), and save. There is no list of old versions. On the screen: the pencil on Home, "For everybody" when it was for the house, "Show" at a hidden room and the arrows for the order. "Start again" behind the gear takes away everything of that layer.

**For somebody else.** An administrator can read and save the layer of another person: add `user_id` to `get_settings` and `save_settings`. A `person` entity has it in its attribute `user_id`. So nobody needs the password or the token of another person. Home Assistant logs who changed whose settings, never what.

A save replaces the layer: start from what you read, or you lose the rest. An automation that runs by itself has no user, so it cannot save. A script that you start yourself has your access.

| The error starts with | It means | Do this |
|---|---|---|
| `invalid_settings` | Something in the settings or in the file is wrong. Each line names the place | Repair it |
| `conflict` | Somebody saved in the meantime | Read again, make your change on top, save |
| `unauthorized` | No user, or the house without being an administrator | Use the access of the right person |
| `unknown_user` | There is no active person with that `user_id` | Look at the `person` entity again |
| `too_fast` | More than ten saves at once | Wait a few seconds |
| `read_only` | The settings file cannot be used | See Repairs in Home Assistant |
| `not_loaded` | Snugboard is not set up, or is being loaded again | Try again in a moment |
| `write_failed` | The disk did not take it. Nothing changed | Look whether the disk is full |

Under `invalid_settings` every problem has a code of its own, which `validate_settings` gives too. Two that need a word:

- `not_a_colour`: a colour is `#` with six digits or letters from a to f, such as `#4fb3e8`. A word such as `blue` is not one.
- `not_a_file`: what you gave to `import_settings` did not come from `export_settings`. Give the whole `file` from that answer, with `snugboard_settings` in it, and not only the settings.

Limits: 64 KiB per layer, 2,000 keys and list entries, 256 characters per text, 8 levels deep. A name or an id with a character that nobody can see, such as a line break, is refused (`not_visible`).

## Keep them in a file, or take them to another home

**On the screen:** the gear, "Settings in a file". You choose whether names go along, and before a file is used you see what it changes.

**With an action:**

```yaml
action: snugboard.export_settings
data:
  layer: user
```

Copy what the answer has under `file` and keep it. Two things are left out, because they can say something about a person: the names that somebody gave to rooms and things, and larger text, contrast and the like. For a copy that stays with you, add `names: true` and `accessibility: true`. **Look at the file before you share it:** ids stay in it, and an id such as `light.anna` holds a name too. Safety settings are never in a file.

`snugboard.import_settings` with `layer` and that `file` first only shows what would happen, with a warning for every room or thing that does not exist here. Add the `revision` from the answer as `base_revision` to store it. It takes the place of that layer. What the file left out stays as it is. A file that says its names are left out never brings a title for a row of "Now".

Only import a file from somebody you trust as much as you trust their taste: it cannot open, switch or unlock anything and it cannot change a safety setting, but it can hide rooms.

## The settings file of Home Assistant, and what if it breaks

The settings are in `.storage/snugboard.settings` of Home Assistant, so they are in its backups. Snugboard keeps up to three copies next to it, `snugboard.settings.backup.<time>`, one per day and one before an update of the format. Copies older than 30 days are removed. One more file, `snugboard.settings.safety.<time>`, has the newest safety settings and nothing else.

- **Damaged file:** Snugboard still starts. The damaged part comes from the newest copy, or is empty. For the safety settings, see After damage above. The damaged file is kept for 30 days, and Repairs says its name.
- **File from a newer version:** it is not touched. The dashboard shows the automatic layout and nothing can be saved until the newer version is back.
- **You put an older file back:** restart Home Assistant, or load Snugboard again under Settings, Devices and services. Without that Snugboard notices it at the next save, uses it, and does not write over it.
- **Snugboard is removed:** the file stays, so a new installation has everything back. To remove it too, delete the files in `.storage` whose names start with `snugboard.settings`, after removing Snugboard and restarting Home Assistant.
- **Somebody is removed from Home Assistant:** the settings of that person go too. They can still be in a copy for 30 days.

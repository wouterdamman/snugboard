# Installing Snugboard by hand

This guide is for one careful person who has never seen this project. It puts Snugboard into a Home Assistant config folder with one script, lets you check the result, and shows how to undo every step. There is no store, no automatic update and no network use: you do each step yourself.

> **Putting Snugboard into a real home needs the owner of that home to say yes, in person.** It is not a task for an assistant or an agent. The steps below were rehearsed on a throwaway Home Assistant with invented data (the "Containers / rehearsal" check in this repository). That proves the steps work. It does not replace your own backup.

## What the script does and does not touch

It touches two folders inside your Home Assistant config folder, and nothing else:

| Folder | What it holds |
|---|---|
| `custom_components/snugboard` | The installed version of Snugboard |
| `snugboard-install` | The previous version (one), a lock file, and a small journal while a run is in progress |

It never edits `configuration.yaml`, never touches `.storage` (your dashboards, users and settings), never restarts Home Assistant, never uses the network, and never touches other folders in `custom_components`. It refuses to run when `custom_components`, `custom_components/snugboard` or `snugboard-install` is a symbolic link.

Exit codes: 0 means done (or nothing to do), 1 means it refused and **changed nothing**, 2 means something is half done and the message says exactly what to do (usually: run the same command again). The terminal does not show the exit code by itself. To see it, run this right after a command, before anything else:

Ctrl-C or another stop signal does not break this. The script stops at the next safe place and puts everything back (1), or, when the work was already final, finishes it and says that it was already done (0). One limit: a stop signal in the last few milliseconds, after the work is whole and saved, may end the script without its closing message. The command `status` shows the real state.

<!-- test: state=none -->
```sh
echo $?
```

You can do without it: the message always says in words whether nothing was changed or something is half done.

## What you need

**On the computer where you build the package** (a Mac or Linux):

- Access to GitHub. The repository is public, so git does not ask you to sign in.
- git. "Download ZIP" on GitHub is not enough: the build asks git which files belong in the package.
- Node 26.15.1, exactly. Another version is refused.
- pnpm 9.15.9. When Node is there, this installs it:

<!-- test: state=tools -->
```sh
npm install --global --ignore-scripts pnpm@9.15.9
```

**On the computer where you run the install script:**

- A Mac or Linux. The script does not work on Windows.
- Python 3.9 or newer. Check it:

<!-- test: state=none -->
```sh
python3 --version
```

- The Home Assistant config folder, the one that holds `configuration.yaml`, as a folder you can write to. See "Where can the script run?" below.
- A way to restart Home Assistant (Settings, System, the power button, Restart). Always let it finish starting before you restart or stop it again. If its process or container is stopped during the start, Home Assistant can lose changes to its own dashboards that it had not saved yet. That has nothing to do with Snugboard, but you restart a few times here.

In the commands below, replace `YOUR-CONFIG-FOLDER` with the path of your config folder, `YOUR-PACKAGE.zip` with the name of the package, `YOUR-COMMIT` with the commit you choose in step 2, and `YOUR-CHECKSUM` with the checksum you read in step 2. Keep the quotes around the config folder: they make folder names with spaces work.

### Where can the script run?

| Your Home Assistant | Where to run the script | Tested by this project? |
|---|---|---|
| Home Assistant Container, with the config folder on a Linux machine | On that machine, as the user who owns the folder (or with sudo) | Yes, in the rehearsal |
| Home Assistant OS, through the app "Terminal & SSH" | In that terminal. Its documentation says that the config folder is `/config`. Run `python3 --version` there first: we did not check that Python is in it. Its option `apks` can add packages | **No** |
| Home Assistant OS, through the app "Samba share" | On your Mac or Linux computer, with the share `config` opened as a folder | **No.** Locks and renames can behave differently on a network share |

If yours is one of the untested ways, do the dry run (step 3) first, and stop when anything looks different from this guide. The backup of step 1 is then your only sure way back.

## 1. Make a Home Assistant backup first

In Home Assistant: Settings, System, Backups, Create backup. Wait until it finishes and download the file to somewhere that is not the Home Assistant machine. Menu names can differ between Home Assistant versions. If you cannot make and download a backup, stop here.

**Undo:** nothing to undo. The backup is your last resort for every step below.

## 2. Get the package and its checksum

The package is one zip file named `snugboard-<version>.zip`. Nobody publishes it yet, so you build it yourself. The checksum is a 64-character fingerprint of the file. You read it somewhere else than where the zip came from, and compare.

**Choose the commit and read its checksum.** On GitHub, open Actions, choose "Containers" on the left, set the filter Branch to `main` and the filter Event to `push`, and open the newest run with a green check mark. (The weekly runs have no checksum.) At the bottom of its page, under "Package checksum", you find the commit (40 characters) and the checksum (64 characters). Write both down. GitHub built the package itself to compute that checksum, twice, so it does not depend on your computer. Every run on `main` since this guide was repaired has it, also when only a document changed. GitHub keeps a run for about 90 days, so take the newest one, not an old one. No "Package checksum" on the page, or no run that new? Then stop and ask for a new run; do not go on without a checksum.

The same checksum is in the log of that run: the job "Containers / package", the step "Build it again from a clone in another directory", the lines `first :` and `second:`.

**Never take the checksum from your own build or from next to the zip** (the build prints it, and writes a file with the same name ending in `.sha256`): whoever can change the zip can change that too. The installer refuses to run without a checksum you type yourself.

**Build the package.** This puts the zip and the install script together in a new folder `snugboard-package`, and goes into it:

<!-- test: state=build -->
```sh
git clone https://github.com/wouterdamman/snugboard.git
cd snugboard
git checkout YOUR-COMMIT
pnpm install --frozen-lockfile --ignore-scripts
pnpm package
mkdir ../snugboard-package
cp dist/snugboard-*.zip scripts/install-private.py ../snugboard-package/
cd ../snugboard-package
ls
```

The last command shows the name of your package. Run every command below in this folder. To install from another machine, copy the whole folder there. If someone else gives you the zip, take `install-private.py` from the repository at the same commit, not from that person.

Now compute the checksum of your zip and compare it with the one you read. On a Mac:

<!-- test: state=none -->
```sh
shasum -a 256 YOUR-PACKAGE.zip
```

On Linux:

<!-- test: state=none -->
```sh
sha256sum YOUR-PACKAGE.zip
```

If the two are not exactly the same, **do not install**. The usual reason is another commit: check that `YOUR-COMMIT` is the commit on the page where you read the checksum, and build again. If they still differ, stop and ask.

**Undo:** nothing was changed in your home. Delete the folders `snugboard` and `snugboard-package` if you do not want them.

## 3. Dry run

A dry run checks the package and your config folder and says what it would do. It writes nothing, not even an empty folder.

<!-- test: state=fresh -->
```sh
python3 install-private.py install YOUR-PACKAGE.zip --config "YOUR-CONFIG-FOLDER" --sha256 YOUR-CHECKSUM --dry-run
```

You should see lines with `dry run:`, and the last one says where the version would go. If it refuses, read "When something goes wrong" below.

**Undo:** nothing was changed.

## 4. Install

<!-- test: state=fresh -->
```sh
python3 install-private.py install YOUR-PACKAGE.zip --config "YOUR-CONFIG-FOLDER" --sha256 YOUR-CHECKSUM
```

It checks the checksum, checks every file in the zip against the list inside it, unpacks into `snugboard-install`, and only then swaps the folder into place. If the same version is already installed with the same files, it says so and changes nothing. A newer version goes through the same command: the old one is kept as the previous version, and the one before that is deleted. You can always go back one step.

**Undo:** step 8 (roll back) or step 9 (remove).

## 5. Restart Home Assistant

Settings, System, the power button, Restart. Home Assistant only reads new integration files at a restart. Nothing changes in your dashboards yet.

**Undo:** roll back (step 8) and restart again.

## 6. Add the integration

Settings, Devices & services, Add integration, search for Snugboard, and add it. A "Snugboard" entry appears in the sidebar for every user.

Home Assistant shows a warning for every custom integration that it has not tested. That is normal.

**Undo:** in Settings, Devices & services, Snugboard, open the three dots and choose Delete. This removes the panel. Your own dashboards stay as they were.

## 7. Check

- Open Snugboard from the sidebar as yourself, and as a second, non-administrator user if you have one.
- Ask the script what it sees:

<!-- test: state=installed -->
```sh
python3 install-private.py status --config "YOUR-CONFIG-FOLDER"
```

It should say that the installed version has every file matching, and which previous version is ready. Exit code 2 here means an earlier run was interrupted; run the install command again.
- Open one of your existing dashboards and check that it looks as before. The script never touches them, and the rehearsal checked that they stay unchanged, but you should see it once on your own system.

**Undo:** steps 8 and 9.

## 8. Roll back to the previous version

<!-- test: state=two -->
```sh
python3 install-private.py rollback --config "YOUR-CONFIG-FOLDER"
```

It first checks the previous version against its own file list, then swaps the two. Restart Home Assistant afterwards. Running it a second time goes forward again, because the version you left becomes the previous one. You can try it first:

<!-- test: state=two -->
```sh
python3 install-private.py rollback --config "YOUR-CONFIG-FOLDER" --dry-run
```

## 9. Remove Snugboard completely

First delete the integration in Home Assistant (step 6, Undo). Deleting the entry is what removes the panel; removing the files first leaves a broken entry behind. Then:

<!-- test: state=two -->
```sh
python3 install-private.py remove --config "YOUR-CONFIG-FOLDER" --dry-run
```

<!-- test: state=two -->
```sh
python3 install-private.py remove --config "YOUR-CONFIG-FOLDER"
```

This deletes `custom_components/snugboard` and `snugboard-install`, and nothing else. When `custom_components` is empty afterwards, the script says so and leaves it: you can delete it yourself. Restart Home Assistant. What stays, on purpose: the settings file `.storage/snugboard.settings`, and the "default dashboard" choice that a user may have set to Snugboard in their profile. If a wall tablet was set up to open Snugboard, it falls back to Home Assistant's own dashboard, which shows every entity without Snugboard's hiding and confirmations. Change the tablet user's default dashboard back before you remove, if that matters to you.

## When something goes wrong

Every message is one line. This table lists the ones you may see, and what to do. "Nothing was changed" is a promise of the script when the exit code is 1.

| What the message says | What it means and what to do |
|---|---|
| `checksum of the package file does not match` | The file is not the one the checksum belongs to, or it is damaged. Build the zip again and take the checksum from the run on GitHub (step 2), not from next to the file. |
| `not a Snugboard package` | The file is not a package made by the build, or it is damaged. Build it again. |
| `unsafe name` or `Do not use this file` | The zip holds something a real package never holds. Do not use it, and tell whoever gave it to you. |
| `has no configuration.yaml` | The folder after `--config` is not a Home Assistant config folder. Use the folder that holds `configuration.yaml`. |
| `symbolic link` | One of the folders the script writes to is a link. The script will not follow it. Replace the link by a real folder, or ask whoever set it up. |
| `differs from the package it came from` | Someone changed files inside `custom_components/snugboard`. The message names the files. Copy your changes somewhere else, then either run again with `--discard-changes` (the edited folder is deleted and not kept as the previous version), or put the files back as they were. |
| `extra file: .DS_Store` | The Finder on a Mac put a hidden `.DS_Store` file in the folder when you opened it. Delete only that file (command below). Do not use `--discard-changes` for this. |
| `no previous version to go back to` | Nothing was installed before this version, so there is nothing to roll back to. |
| `previous version does not match its own package-info.json` | The saved previous version was changed or damaged. It will not be put back. Install the package again instead. |
| `another run of this script holds the lock` | The script is running somewhere else, or a run is still closing. Wait a minute and try again. |
| `Permission denied` | You may not write in the config folder, or Home Assistant (often another user) made files that you may not delete. Run the script as the user that owns the folder, or as the user Home Assistant runs as (or with sudo). When the message names a file or folder, you can also delete that one yourself as that user. Then run the same command again. |
| `No space left on device` | The disk is full. Free some space and run the same command again. |
| `HALF DONE` | A run was interrupted (power cut, closed window, full disk). Run the same command again: the script reads its journal, puts everything back or finishes, and says what it did. `status` shows the state without changing anything. |
| `journal.json is damaged` | The journal cannot be read. The message lists which folders exist. If `custom_components/snugboard` holds a working version, delete `snugboard-install/journal.json` and run again. Otherwise restore your backup. |

Deleting the hidden file that Finder made:

<!-- test: state=ds-store -->
```sh
rm "YOUR-CONFIG-FOLDER/custom_components/snugboard/.DS_Store"
```

Do not use `--discard-changes` for that file. It throws away the version that is installed now instead of keeping it as the previous version, so a rollback would skip it and go to an older one, or find none. When you really do want to replace an edited folder:

<!-- test: state=edited -->
```sh
python3 install-private.py install YOUR-PACKAGE.zip --config "YOUR-CONFIG-FOLDER" --sha256 YOUR-CHECKSUM --discard-changes
```

If you are stuck: change nothing more, keep the backup, and ask. The script writes nothing while it refuses.

## Before you put it on a wall tablet

A wall tablet is a device that anyone standing next to it can touch. Three things matter, and the first two are done by people, not by Snugboard.

1. **Use a separate user without administrator rights for the tablet.** Create it in Settings, People, with a login of its own, and sign the tablet in as that user. Never sign a tablet in as an administrator. Set Snugboard as that user's default dashboard.
2. **Lock the tablet into a kiosk.** Use a kiosk browser or kiosk mode that cannot reach the address bar, other pages, the settings or the profile page. Snugboard asks for a deliberate step before doors, garage doors, gates and locks, but that does not stop someone who can leave Snugboard.
3. **Review and remove long-lived access tokens.** Home Assistant lets every signed-in user, also a normal user, create a long-lived access token. Anyone who reaches the profile page can create one and take a photo of it, and it keeps working from anywhere after they have left, until someone deletes it. This was confirmed by a test in this project (fact F13 in the [threat model](security/threat-model.md)). So, now and every few months: sign in as the tablet user on a computer, open the profile, Security, and delete every long-lived access token and every sign-in you do not recognise. If you suspect a stolen tablet, deactivate the tablet user in Settings, People: that ends all of its sessions. Then reactivate it and sign the tablet in again. Menu names can differ between Home Assistant versions.

Also keep tablets with an old browser (the project supports old ones, see [decision 0008](decisions/0008-browser-floor.md)) on a separate network, and let them open nothing but Home Assistant. An old browser no longer gets security updates, and whoever takes it over has that user's access to the house.

Do not mount a tablet where guests can reach it until the kiosk lock works.

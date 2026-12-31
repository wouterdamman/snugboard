# 0043: A choice of font, and a way back

- **Date:** 2026-12-31
- **Status:** accepted
- **Decided by:** Wouter, who missed both when he tried the setup. Passed on by the product owner. No vote. The form: the phase owner
- **Replaces:** "System fonts only, never a web font" in the [design guide](../design-guide.md), [contract 0.6](../contracts/0.6-design-tokens.md) and [0007](0007-icons.md)

## The fonts

| Name on the screen | Value of `font` | Font | Version | File |
|---|---|---|---|---|
| Standard | `standard` | the one of the device, as before | | none |
| Easy to read | `legible` | Atkinson Hyperlegible Next, made for people with low vision | 2.001 | 29.1 kB |
| Round | `round` | Nunito | 3.602 | 27.4 kB |

- **Nothing from outside.** The files are a part of the integration and Home Assistant serves them.
- **Only who chose a font downloads it.** Standard downloads nothing. The page where a font is chosen needs each name in its own font: two files with only those letters, 3.2 and 1.7 kB. The first load has only the check whether there is a font to fetch.
- **The letters:** Latin with the accents of European languages, in the weights 300 to 600 in one file. Another character comes from the font of the device. The digits are all equally wide, so numbers stay aligned.
- **The page does not jump.** The choice is a part of the look that the device remembers ([0039](0039-the-last-look-on-the-device.md)). Until the file is here the text uses a font of the device, stretched to the same height and width. When the file comes after that, the page takes no press for 0.8 seconds ([0024](0024-focus-and-presses-when-cards-move.md)).
- **A file that does not arrive** leaves the font of the device. There is no error, because nothing is missing.
- **A fixed list.** The setting is one of three words, never the name or the address of a font (threat T57).
- It belongs to what makes the dashboard easier to read. So a person keeps it while they change something for everybody, and a file leaves it out unless somebody asks (T51).

### Where they come from

Both projects are under the SIL Open Font License 1.1, which allows shipping a font with a program under another licence. Neither has a Reserved Font Name, so a smaller file may keep its name. The licence texts are in `frontend/fonts/` and ship next to the fonts.

| Font | Source, at one commit | Checksum (SHA-256) of the source |
|---|---|---|
| Atkinson Hyperlegible Next | `googlefonts/atkinson-hyperlegible-next` at `7925f50` | `5a455d1c`...`31745` |
| Nunito | `googlefonts/nunito` at `8c6a9bb` | `bb55a5ca`...`85207` |

`scripts/make_fonts.py` has the full checksums, refuses another file, and makes the same bytes every time. `FONT_SUMS` in `scripts/bundle-check-lib.mjs` has the checksums of what we ship: the build and the package refuse any other font.

## The way back

- **In the setup** there is "Back" from the second question on. A saved answer is there again. An answer that was not saved is kept too, in both directions, and nothing is sent by going back.
- **The way back of the browser and the phone** does the same in the setup. Each question after the first is an entry in the history with the same address, as Home Assistant does for its dialogs. The entries go away when the questions are over. After a reload in the middle of the setup up to three of them stay, and then a press on back does nothing.
- **Every other screen** (the gear menu, the files, the safety settings) has an arrow next to its title, as a room has. It goes to where the person came from: the files and the questions go to the gear menu when they were opened there.
- **Nothing is lost or saved in silence.** With a change that is not kept yet the page asks: keep it, throw it away, or stay here. Keep saves the answers of every question that has one. It does not say that the setup is done. What was filled in beforehand is not a change.
- Cancel and Skip stay as they were: each says what it does.

## The arguments against

- A font is more to download and to keep up to date, and two pictures more of every page to look at.
- The setup has three buttons now on a small phone.

## To undo

Take the two names out of `FONTS` in `design/look.ts` and out of the format, with a new version of it. The way back is `edit/steps.ts`, and `back` and `leave` in `edit/editor.ts`.

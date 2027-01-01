// <snugboard-small-tile>: the room tile of a Home with modules (docs/contracts/3.2-modules.md, section 4). The same
// room, the same words for a screen reader and the same two buttons as cards/room-tile.ts, on three short lines: the
// temperature and the lamp, the name, and then what needs a look or else the humidity. Three of them fit
// beside each other on a phone. Somebody who asked for words next to the signs keeps the large tile.
import { nothing, type TemplateResult } from "lit";
import { bar, DOT, quiet, RoomTile } from "../cards/room-tile.ts";
import "../app/shared-first.ts";
import { html } from "lit";
import { renderName } from "../cards/base/text.ts";
import { smallTileStyles } from "../design/home-form-styles.ts";
import { STATE_ICONS } from "../design/states.ts";
import { firstIcon } from "../icons/first.ts";

export class SmallTile extends RoomTile {
  static override styles = [...RoomTile.styles, smallTileStyles];

  protected override render(): TemplateResult {
    if (this.home?.settings?.look.wishes.includes("extra_labels")) return super.render();
    const [
      summary,
      t,
      bars,
      lamp,
      word,
      room,
      lit,
      old,
      ,
      lampLabel,
      used,
      glyph,
      message,
      damp,
      temperature,
      look,
      main,
      lampButton,
      status,
    ] = this.facts();
    // "On" and "Off" are what the lamp itself shows: with its number, and as another sign.
    const quietly = summary.state === "on" || summary.state === "off";
    const count = lit ? html`<span>${summary.lightsOn}</span>` : nothing;
    const says = message
      ? html`${glyph} ${message}`
      : !quietly && word !== ""
        ? html`${firstIcon(STATE_ICONS[summary.state])} ${word}`
        : damp
          ? html`${firstIcon("humidity")} ${damp}`
          : nothing;
    return html`<div class="tile small" data-state=${look} ?data-in-use=${summary.inUse} ?data-old=${old}>
      ${main}
      <span class="first">
        ${bars ? bar("bar-temp") : quiet("temp", temperature)}
        ${
          lamp === "none"
            ? nothing
            : lampButton(
                "corner",
                // In the form with the pill its word stands next to it. Here only the number does.
                lamp === "pill" ? `${word}, ${lampLabel}` : lampLabel,
                html`${firstIcon(lit ? "light-on" : "light")}${count}`,
              )
        }
      </span>
      ${quiet("who", bars ? bar("bar-name") : renderName(room, t.unnamed, "name"))}
      <span class="last">
        ${quiet(!message && !quietly ? "meta stands" : "meta", bars ? nothing : says)}
        <span class="signs">${summary.playing ? firstIcon("play") : nothing}${used ? DOT : nothing}</span>
      </span>
      ${status}
    </div>`;
  }
}

if (!customElements.get("snugboard-small-tile"))
  customElements.define("snugboard-small-tile", SmallTile);

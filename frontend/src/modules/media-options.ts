// What somebody chose for the Media page (docs/contracts/3.3c-media.md, sections 1 and 6). Pure. The layers are
// hostile, as in options.ts: what has the wrong type is as if it was not there.
import { MAX_ROWS, own } from "./options.ts";

/** A source of a speaker that somebody calls radio. */
export interface Station {
  readonly entity: string;
  readonly source: string;
}

export interface MediaOptions {
  /** Null: every speaker and TV that is shown in a room. An empty list says the same. */
  readonly items: readonly string[] | null;
  readonly radio: readonly Station[];
}

/** So many sources can be radio. More is a list, and no button. */
export const MAX_STATIONS = 8;

/** The list of the highest layer that has one. */
const listOf = (layers: readonly unknown[], key: string): readonly unknown[] | null => {
  const lists = layers.map((layer) => own(own(layer, "media"), key)).filter(Array.isArray);
  return (lists[lists.length - 1] as readonly unknown[] | undefined) ?? null;
};

/** `layers`: what each layer says under `modules`, the lowest first. */
export function mediaOptions(layers: readonly unknown[]): MediaOptions {
  const items = listOf(layers, "items");
  return {
    items:
      items === null || items.length === 0
        ? null
        : items.slice(0, MAX_ROWS).filter((id): id is string => typeof id === "string"),
    radio: (listOf(layers, "radio") ?? []).slice(0, MAX_STATIONS).reduce<Station[]>((all, one) => {
      const entity = own(one, "entity");
      const source = own(one, "source");
      return typeof entity === "string" && typeof source === "string"
        ? [...all, { entity, source }]
        : all;
    }, []),
  };
}

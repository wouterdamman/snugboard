// The shape of the words of the pencil in a room. They come with that page, a file per language.
export interface RoomWords {
  readonly hint: string;
  /** The page of what has no room. */
  readonly hintLoose: string;
  readonly nameOfRoom: string;
  readonly nameOf: (name: string) => string;
  /** Under a box for a name. `name` is the one of Home Assistant. */
  readonly nameHelp: (name: string) => string;
  readonly earlier: (name: string) => string;
  readonly later: (name: string) => string;
  readonly hideWord: string;
  readonly showWord: string;
  readonly nameWord: string;
  readonly awayWord: string;
  readonly hideThing: (name: string) => string;
  readonly showThing: (name: string) => string;
  readonly rename: (name: string) => string;
  /** Takes something from another room off this page. */
  readonly away: (name: string) => string;
  readonly hidden: string;
  readonly from: (room: string) => string;
  readonly moved: (name: string, place: number, total: number) => string;
  readonly nowHidden: (name: string) => string;
  readonly nowShown: (name: string) => string;
  readonly nowAway: (name: string, room: string) => string;
  readonly stays: (name: string) => string;
  readonly extra: { readonly title: string; readonly text: string; readonly none: string };
  /** Helpers, scripts, scenes, buttons and automations (contract 3.3a). */
  readonly controls: { readonly title: string; readonly text: string; readonly none: string };
  readonly light: {
    readonly title: string;
    readonly text: string;
    readonly auto: string;
    readonly autoShort: string;
    readonly asHouse: string;
    readonly choose: string;
    readonly never: string;
    readonly none: string;
  };
  readonly chosen: (count: number) => string;
  readonly search: string;
  readonly more: (count: number) => string;
  readonly nothingFound: string;
  readonly gone: string;
}

// The shape of the words of the safety settings. They come with that page, a file per language.
import type { SafetyList } from "../edit/safety.ts";

export interface SafetyWords {
  readonly intro: string;
  /** They were damaged: what to do, and the line in the list of what gets less safe. */
  readonly lost: { readonly text: string; readonly less: string };
  /** They came back from a copy of this moment: what to look at. */
  readonly copy: (when: string) => string;
  /** The question when they are saved again after they were lost, and nothing gets less safe but that. */
  readonly fresh: SafetyWords["question"];
  /** What a thing is, by its domain. */
  readonly kinds: Readonly<Record<string, string>>;
  /** The first list as a question of the setup (contract 2.2). */
  readonly setup: {
    readonly title: string;
    readonly text: string;
    /** There is no switch, button or script. */
    readonly empty: string;
    /** The part with blinds, lamps and fans. */
    readonly others: string;
    readonly othersText: string;
  };
  /** One part per list: its question, what choosing does, and what is said when there is nothing. */
  readonly lists: Readonly<
    Record<
      SafetyList,
      {
        readonly title: string;
        readonly text: string;
        readonly none: string;
        /** The line in the list of what gets less safe. */
        readonly less: (name: string) => string;
      }
    >
  >;
  readonly old: {
    readonly title: string;
    readonly text: string;
    readonly option: (hours: number) => string;
    readonly less: (hours: number) => string;
  };
  readonly chosen: (count: number) => string;
  /** Before the box where somebody types a part of a name. */
  readonly search: string;
  readonly more: (count: number) => string;
  readonly nothingFound: string;
  /** Behind a thing that the settings name and Home Assistant does not know. */
  readonly gone: string;
  readonly allDetectors: (count: number) => string;
  readonly allChosen: string;
  readonly question: {
    readonly title: string;
    readonly text: string;
    readonly yes: string;
    readonly no: string;
  };
}

// The alarms that a tablet at rest shows (docs/contracts/3.3e-rest.md, section 4). Pure. What an alarm is, is decided
// in data/security.ts and nowhere else. Here is only what stands, what ended, and what nobody saw yet.
import { isLive, securitySummary } from "../data/security.ts";
import type { HomeModel, Item } from "../data/types.ts";

export interface Alarm {
  readonly item: Item;
  /** Milliseconds, on the clock of Home Assistant. */
  readonly since: number;
  /** It said no more since: it can be over, or the thing can be broken. */
  readonly silent: boolean;
}

export interface EndedAlarm extends Alarm {
  readonly until: number;
}

/** So many that ended stay. A detector that comes and goes must not push the others away. */
const MOST = 6;

const sinceOf = (item: Item) => item.entity.state?.lastChanged ?? 0;

export class AlarmWatch {
  /** The newest first. */
  standing: readonly Alarm[] = [];
  /** They ended before anybody touched the screen. The last one that ended first. */
  ended: readonly EndedAlarm[] = [];
  /** The ones that stood there while somebody touched the screen. */
  private told = new Set<string>();

  /**
   * Looks at new data. `keep`: nobody is looking, so an alarm only goes away when live data says that it is over.
   * Without that the page itself shows what there is.
   */
  see(model: HomeModel, keep: boolean): void {
    if (model.snapshot.freshness === "loading") return;
    const now = securitySummary(model).alarm;
    const here = new Set(now.map(({ id }) => id));
    const gone = this.standing.filter(({ item }) => !here.has(item.id));
    const over = ({ item }: Alarm) => isLive(model) && model.items.get(item.id)?.report === "live";
    if (keep)
      this.ended = [
        ...gone.filter(over).map((alarm) => ({
          ...alarm,
          until: sinceOf(model.items.get(alarm.item.id) as Item),
        })),
        ...this.ended,
      ].slice(0, MOST);
    this.standing = [
      ...now.map((item) => ({ item, since: sinceOf(item), silent: false })),
      ...(keep
        ? gone.filter((alarm) => !over(alarm)).map((alarm) => ({ ...alarm, silent: true }))
        : []),
    ].sort((one, other) => other.since - one.since);
    for (const id of Array.from(this.told)) if (!here.has(id)) this.told.delete(id);
  }

  /** There is an alarm that began after the last touch. */
  get news(): boolean {
    return this.standing.some(({ item }) => !this.told.has(item.id));
  }

  /** Somebody touched the screen. */
  touch(): void {
    for (const { item } of this.standing) this.told.add(item.id);
    this.ended = [];
  }
}

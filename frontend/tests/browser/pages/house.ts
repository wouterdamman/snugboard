// What a browser test makes the demo house do: report something, lose its line, and write down what was sent to it.
import type { Locator, Page } from "@playwright/test";

/** Writes down every call, and gives it to the demo. With a time it only answers, after that
 * time: nothing is reported. A code is an answer that it did not work. */
export const listen = (card: Locator, ms = 0, code?: string) =>
  card.evaluate(
    (element, [ms, code]) => {
      type Action = { entityId: string; service: string; data?: object };
      type Source = { call(action: Action): Promise<void> };
      const { source } = element as unknown as { source: Source };
      const sent: string[] = [];
      const times: number[] = [];
      const to: string[] = [];
      Object.assign(window, { sent, times, to });
      const call = source.call.bind(source);
      source.call = async (action) => {
        times.push(performance.now());
        to.push(action.entityId);
        sent.push(`${action.service} ${JSON.stringify(action.data ?? null)}`);
        if (ms > 0)
          return new Promise((resolve, reject) =>
            setTimeout(() => (code ? reject({ code }) : resolve()), ms),
          );
        return call(action);
      };
    },
    [ms, code] as const,
  );
export const sent = (page: Page) =>
  page.evaluate(() => (window as never as { sent: string[] }).sent);

/** To what the calls went, and when. */
export const sentTo = (page: Page) => page.evaluate(() => (window as never as { to: string[] }).to);
export const timesOf = (page: Page) =>
  page.evaluate(() => (window as never as { times: number[] }).times);

/** What Home Assistant reports about one thing, that the line with it is gone (or back), or that nobody knows what asks first. */
export const report = (
  page: Page,
  id: string,
  next: { value?: string; attributes?: object; lost?: boolean; safety?: null },
) =>
  page.locator("snugboard-demo-root").evaluate(
    (root, [id, to]) => {
      type State = { value: string; attributes: ReadonlyMap<string, unknown> };
      type Home = { entities: ReadonlyMap<string, { state: State }>; settings: object };
      const page = root as unknown as { home: Home };
      const entity = page.home.entities.get(id);
      if (entity === undefined) throw new Error(id);
      const { state } = entity;
      const attributes = new Map([
        ...Array.from(state.attributes),
        ...Object.entries(to.attributes ?? {}),
      ]);
      const entities = new Map(page.home.entities).set(id, {
        ...entity,
        state: {
          ...state,
          value: to.value ?? state.value,
          ...(to.value === "unavailable" ? { availability: "unavailable" } : {}),
          attributes,
        },
      });
      page.home = {
        ...page.home,
        entities,
        ...(to.safety === null ? { settings: { ...page.home.settings, safety: null } } : {}),
        ...(to.lost ? { connection: "reconnecting", freshness: "stale" } : {}),
        ...(to.lost === false ? { connection: "connected", freshness: "live" } : {}),
      };
    },
    [id, next] as const,
  );
export const idOf = async (card: Locator) => (await card.getAttribute("item-id")) ?? "";

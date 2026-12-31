// "Not now" to the questions of the setup (contract 2.2): stores that they were skipped, and nothing else.
// For the house too when an administrator was asked about it: the invitation says so. What opens a door stays unanswered then, and the
// safety settings keep saying that nothing was chosen (decision 0040). Pure: no Lit and no page.
import { SETTINGS_VERSION } from "../data/settings.ts";
import type { SettingsRoute, SetupOpen } from "../home/types.ts";

type Layer = Readonly<Record<string, unknown>>;
const isLayer = (value: unknown): value is Layer =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** True when it is certain that it was kept. */
export async function notNow(route: SettingsRoute | undefined, open: SetupOpen): Promise<boolean> {
  if (route === undefined) return false;
  try {
    const answer = await route.send("get");
    if (!isLayer(answer) || answer.version !== SETTINGS_VERSION || answer.problem != null)
      return false;
    const revisions = answer.revisions as Layer;
    for (const one of open === "all" ? (["house", "user"] as const) : [open]) {
      const settings = answer[one];
      // Never a layer that was not read: saving replaces the whole layer.
      if (!isLayer(settings)) return false;
      if (settings.setup_done !== true)
        await route.send(`save_${one}`, {
          settings: { ...settings, setup_done: true },
          base_revision: revisions[one],
        });
    }
    // floor-ok: use is our own HomeSource, not the browser one
    route.use(await route.send("get"));
    return true;
  } catch {
    return false;
  }
}

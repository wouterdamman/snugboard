// The demo with TVs that have a remote (docs/contracts/3.3b-remote.md): invented TVs in the first room, one of
// each situation. Fetched only when the address asks for it.
import type { Entity } from "../src/home/types.ts";
import { thing } from "./controls.ts";
import type { DemoHouse } from "./types.ts";

type Layer = Record<string, unknown>;

/** On and off, mute and the volume in steps. 2048 more: sources. */
const KEYS = 128 + 256 + 8 + 1024;

/** A TV and, when it is given, the remote of the same device. */
function tv(
  platform: string,
  key: string,
  name: string,
  value: string,
  attributes: Layer,
  remote?: Layer,
): readonly Entity[] {
  const more = { platform, deviceId: `dev-demo-${key}` };
  return [
    thing(
      `media_player.demo_${key}`,
      name,
      value,
      { supported_features: KEYS, ...attributes },
      more,
    ),
    ...(remote === undefined
      ? []
      : [
          thing(
            `remote.demo_${key}`,
            name,
            value === "off" ? "off" : value === "unavailable" ? value : "on",
            remote,
            more,
          ),
        ]),
  ];
}

const NOW = { volume_level: 0.3, is_volume_muted: false };

const thingsOf = (): readonly Entity[] => [
  ...tv("androidtv_remote", "tv", "Television", "on", NOW, {
    supported_features: 4,
    activity_list: ["Films", "Music", "Photos"],
    current_activity: "Films",
  }),
  ...tv("webostv", "lg", "TV with sources", "on", {
    ...NOW,
    supported_features: KEYS + 2048,
    source: "HDMI 1",
    source_list: ["HDMI 1", "HDMI 2", "Live TV", "<img src=x>", "\u202eright to left", "", 4],
  }),
  ...tv("samsungtv", "off", "<b>A TV that is off</b>", "off", {}, {}),
  ...tv("roku", "silent", "A TV that is silent", "unavailable", {}, {}),
  ...tv("philips_js", "asks", "A TV that asks first", "on", NOW, {}),
  ...tv("vizio", "other", "A TV without a remote", "on", NOW),
];

export const REMOTE_SAFETY = { deliberate: ["media_player.demo_asks"] };

const roomOf = (house: DemoHouse) => house.areas[0]?.id;

export const withRemotes = (house: DemoHouse): DemoHouse => ({
  ...house,
  entities: [
    ...house.entities,
    ...thingsOf().map((entity) => ({ ...entity, areaId: roomOf(house) ?? null })),
  ],
});

export const remotesFor = (): Layer => ({
  modules: {
    remote: {
      on: true,
      items: thingsOf()
        .filter(({ domain }) => domain === "media_player")
        .map(({ id }) => id),
    },
  },
});

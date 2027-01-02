// The demo with TVs that have a remote is at the end: in a file of its own it would give this one an extra trip.
//
// The demo with controls (docs/contracts/3.3a-controls.md): invented helpers, scripts and scenes, on the page of
// the first room and in a row on Home. Fetched only when the address asks for it, so no other visit pays.
import type { Entity } from "../src/home/types.ts";
import type { DemoHouse } from "./types.ts";

type Layer = Record<string, unknown>;

/** An hour before the demo starts. Not from clock.ts: that would put it in a file of its own for every visit. */
const EARLIER = Date.UTC(2026, 11, 29, 5);

const thing = (
  id: string,
  name: string,
  value: string,
  attributes: Layer = {},
  more: Partial<Entity> = {},
): Entity => ({
  id,
  domain: id.split(".")[0] ?? "",
  name,
  deviceId: null,
  areaId: null,
  hidden: false,
  category: null,
  registered: true,
  iconName: null,
  state: {
    value,
    availability: value === "unavailable" || value === "unknown" ? value : "available",
    attributes: new Map(Object.entries(attributes)),
    lastChanged: EARLIER,
  },
  ...more,
});

const THINGS: readonly Entity[] = [
  thing("input_boolean.demo_guests", "Guests are staying", "off"),
  thing("scene.demo_film", "Film night", "2026-12-28T19:30:00+00:00", {
    entity_id: ["light.demo_gone"],
  }),
  thing(
    "script.demo_garden",
    "Water the garden",
    "off",
    { mode: "single" },
    { iconName: "mdi:water" },
  ),
  thing("input_select.demo_mode", "House mode", "At home", {
    options: ["At home", "Away", "Holiday", "Only the cat is at home"],
  }),
  thing(
    "input_number.demo_evening",
    "Evening temperature",
    "19.5",
    {
      min: 15,
      max: 23,
      step: 0.5,
      unit_of_measurement: "\u00b0C",
    },
    { iconName: "mdi:thermometer" },
  ),
  thing("button.demo_filter", "The filter was cleaned", "unknown"),
  thing("automation.demo_blinds", "Blinds follow the sun", "on"),
  thing(
    "number.demo_power",
    "Most power to charge with",
    "3680",
    {
      min: 1380,
      max: 11000,
      step: 0.0001,
      unit_of_measurement: "W",
    },
    { iconName: "mdi:lightning-bolt" },
  ),
  thing("select.demo_silent", "Program of the dryer", "unavailable", { options: ["cotton"] }),
  thing("input_select.demo_strange", "<b>A strange list</b>", "one", {
    options: ["two", "<img src=x>", "\u202eright to left", "", 4, "a".repeat(300)],
  }),
  thing("input_select.demo_long", "Hour of the alarm clock", "7 o'clock", {
    options: Array.from({ length: 12 }, (_, hour) => `${hour + 1} o'clock`),
  }),
];
/** The choices of the house: what need not ask, and which scripts ask as everything of their kind. */
export const NOT_ASKED = ["scene.demo_film", "button.demo_filter"];

/** The house with these things. They are in no room, like most scripts and helpers. */
export const withControls = (house: DemoHouse): DemoHouse => ({
  ...house,
  entities: [...house.entities, ...THINGS],
});

export function controlsFor(house: DemoHouse): Layer {
  const ids = THINGS.map(({ id }) => id);
  const rooms: Layer = Object.create(null);
  const [room] = house.areas;
  if (room !== undefined) rooms[room.id] = { extra_items: ids };
  return { rooms, modules: { controls: { on: true, items: ids.slice(0, 5) } } };
}

// The remote of a TV (docs/contracts/3.3b-remote.md): invented TVs in the first room, one of each situation.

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

export const REMOTE_SAFETY = {
  deliberate: ["media_player.demo_asks", "media_player.demo_s_asks"],
};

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

// The Media page (docs/contracts/3.3c-media.md): invented speakers, one of each situation, and the TVs above.

/** Pause, volume, mute, previous, next, sources, play and playing together. */
const SPEAKS = 1 + 4 + 8 + 16 + 32 + 2048 + 16384 + 524288;

const speaker = (key: string, name: string, value: string, attributes: Layer, platform = "sonos") =>
  thing(
    `media_player.demo_s_${key}`,
    name,
    value,
    { supported_features: SPEAKS, device_class: "speaker", is_volume_muted: false, ...attributes },
    { platform },
  );

const ids = (...keys: readonly string[]) => keys.map((key) => `media_player.demo_s_${key}`);
const song = (title: string, artist: string) => ({
  media_title: title,
  media_artist: artist,
  entity_picture: "/local/demo/cover.svg",
});
const FIRST = { ...song("Morning light", "The Invented Band"), group_members: ids("big", "small") };
const SECOND = {
  ...song("<b>Slow</b> train", "Nobody"),
  group_members: ids("up", "quiet", "elsewhere"),
};
const RADIO = ["Radio North", "Radio <i>South</i>", "Line in"];

const speakersOf = (): readonly Entity[] => [
  speaker("big", "Living room", "playing", { ...FIRST, volume_level: 0.6, source_list: RADIO }),
  speaker("small", "Kitchen", "playing", { ...FIRST, volume_level: 0.2 }),
  speaker("bath", "Bathroom", "idle", { volume_level: 0.3, group_members: ids("bath") }),
  speaker("asks", "A speaker that asks first", "idle", {
    volume_level: 0.5,
    group_members: ids("asks"),
  }),
  speaker("up", "Bedroom", "paused", { ...SECOND, volume_level: 0.4, is_volume_muted: true }),
  speaker("quiet", "A speaker without a volume", "paused", SECOND),
  speaker("gone", "Attic", "unavailable", {}),
  speaker(
    "alone",
    "<b>A speaker that plays alone</b>",
    "playing",
    { ...song("News", ""), supported_features: 1 + 4 + 8 + 16384, volume_level: 0.25 },
    "other",
  ),
];

const asTv = (one: Entity): Entity => ({
  ...one,
  state: one.state && {
    ...one.state,
    attributes: new Map(one.state.attributes).set("device_class", "tv"),
  },
});

export const withSpeakers = (house: DemoHouse): DemoHouse => {
  const more = withRemotes(house);
  return {
    ...more,
    entities: [
      ...more.entities
        .filter(({ id, domain }) => domain !== "media_player" || /\.demo_(tv|off|asks)$/.test(id))
        .map((one) => (one.domain === "media_player" ? asTv(one) : one)),
      ...speakersOf().map((entity, at) => ({
        ...entity,
        areaId: house.areas[at % Math.max(1, house.areas.length)]?.id ?? null,
      })),
    ],
  };
};

export const mediaFor = (): Layer => ({
  modules: {
    controls: { on: true, items: ids("big") },
    media: {
      on: true,
      radio: RADIO.slice(0, 2).map((source) => ({ entity: ids("big")[0], source })),
    },
    remote: { on: true, items: ["media_player.demo_tv"] },
  },
});

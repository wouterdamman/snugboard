"""The check of settings, the migrations and the reading of a damaged file (contract 2.1). None of
them needs Home Assistant, so they run without a container."""

from __future__ import annotations

import copy
import importlib
import json
import re
import sys
import types
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[2]
COMPONENT = ROOT / "custom_components/snugboard"
FIXTURES = Path(__file__).parent / "fixtures/settings"

# A package without its __init__.py, because that one imports Home Assistant.
_package = types.ModuleType("snugboard_plain")
_package.__path__ = [str(COMPONENT)]
sys.modules["snugboard_plain"] = _package
const: Any = importlib.import_module("snugboard_plain.const")
layout: Any = importlib.import_module("snugboard_plain.layout")
backups: Any = importlib.import_module("snugboard_plain.backups")
exchange: Any = importlib.import_module("snugboard_plain.exchange")
validation: Any = importlib.import_module("snugboard_plain.validation")


def codes(settings: object, layer: str = "user") -> list[tuple[str, str]]:
    return [(e["path"], e["code"]) for e in validation.check_settings(layer, settings).errors]


# One example with every key that exists. Kept next to the schema: a new key must be added here.
def as_user(settings: dict[str, Any]) -> dict[str, Any]:
    """The same for a person, who cannot say that a row of Now always shows."""
    own = copy.deepcopy(settings)
    for row in own["modules"]["now"]["rows"].values():
        row.pop("always", None)
    return own


EVERY_KEY: dict[str, Any] = {
    "theme": "white",
    "accent": "#3B82f6",
    "text_scale": 120,
    "font": "legible",
    "high_contrast": True,
    "extra_labels": False,
    "reduce_motion": True,
    "language": "nl",
    "setup_done": True,
    "rooms_order": ["kitchen", "hall"],
    "rooms": {
        "kitchen": {
            "hidden": False,
            "name": "Cooking",
            "items_order": ["light.sink"],
            "extra_items": ["sensor.outside"],
            "in_use_by": [],
        }
    },
    "items": {"light.sink": {"hidden": True, "name": "Sink"}},
    "modules": {
        "greeting": {"on": True, "weather": ["weather.home"]},
        "controls": {"on": True, "items": ["script.water", "climate.hall"], "lamps": True},
        "media": {
            "on": True,
            "items": ["media_player.kitchen"],
            "radio": [{"entity": "media_player.kitchen", "source": "Radio North"}],
        },
        "energy": {
            "on": True,
            "grid": ["sensor.grid_power"],
            "grid_turned": True,
            "solar": ["sensor.solar_power"],
            "battery": ["sensor.battery_out", "sensor.battery_in"],
            "battery_turned": False,
            "battery_level": "sensor.battery_level",
            "home": ["sensor.house_power"],
            "car_apart": True,
            "charger_power": "sensor.charger_power",
            "charger_car": "sensor.car_level",
            "charger_state": "sensor.charger_state",
            "charger_mode": "select.charger_mode",
            "charger_limit": "number.charger_limit",
            "devices": ["sensor.dishwasher_power"],
        },
        "remote": {"on": True, "items": ["media_player.tv"]},
        "rest": {"inside": "sensor.hall_temperature"},
        "now": {
            "on": True,
            "lamps": True,
            "rows_order": ["dishwasher"],
            "rows": {
                "dishwasher": {
                    "entity": "sensor.dishwasher",
                    "is": ["run", "finished"],
                    "is_not": ["off"],
                    "above": 0.5,
                    "below": 100,
                    "title": "Dishwasher",
                    "text_from": "sensor.dishwasher_text",
                    "icon": "dishwasher",
                    "open": "room",
                    "room": "kitchen",
                    "hidden": False,
                    "always": True,
                }
            },
        },
    },
}
EVERY_SAFETY_KEY: dict[str, Any] = {
    "deliberate": ["switch.gate"],
    "inside": ["binary_sensor.pantry"],
    "not_asked": ["scene.film"],
    "not_watched": ["binary_sensor.shed"],
    "expected": ["binary_sensor.smoke"],
    "silent_after_hours": 24,
}


def test_every_key_of_the_schema_is_accepted_and_kept() -> None:
    house = validation.SCHEMA["$defs"]["house"]["properties"]
    assert set(EVERY_KEY) == set(house)
    room = house["rooms"]["additionalProperties"]["properties"]
    assert set(EVERY_KEY["rooms"]["kitchen"]) == set(room)
    modules = house["modules"]["properties"]
    assert set(EVERY_KEY["modules"]) == set(modules)
    for name, options in EVERY_KEY["modules"].items():
        assert set(options) == set(modules[name]["properties"])
    row = validation.SCHEMA["$defs"]["now_row"]["properties"]
    assert set(EVERY_KEY["modules"]["now"]["rows"]["dishwasher"]) == set(row)
    assert set(EVERY_SAFETY_KEY) == set(validation.SCHEMA["$defs"]["safety"]["properties"])
    for layer, settings in (
        ("house", EVERY_KEY),
        ("user", as_user(EVERY_KEY)),
        ("safety", EVERY_SAFETY_KEY),
        ("house", {}),
        ("safety", {}),
    ):
        checked = validation.check_settings(layer, settings)
        assert checked.errors == []
        assert checked.settings == settings


def test_a_key_that_is_not_used_yet_is_said(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = {"theme": "grey", "rooms": {"a": {"hidden": True, "name": "B"}}}
    # Every key of today does something. A later one may be stored before it does.
    assert validation.check_settings("user", settings).not_applied == []
    assert "x-not-used-yet" not in json.dumps(validation.SCHEMA["$defs"])
    schema = copy.deepcopy(validation.SCHEMA)
    room = schema["$defs"]["house"]["properties"]["rooms"]["additionalProperties"]
    room["properties"]["name"]["x-not-used-yet"] = True
    monkeypatch.setattr(validation, "SCHEMA", schema)
    assert validation.check_settings("house", settings).not_applied == ["/rooms/a/name"]


def test_every_word_of_the_schema_is_checked_and_an_unknown_word_is_an_error() -> None:
    def walk(node: Any, named: bool) -> None:
        """`named`: the keys of this object are names, not words of JSON Schema."""
        if not isinstance(node, dict):
            return
        if not named:
            validation._resolve(node)
        for key, inner in node.items():
            walk(inner, not named and key in ("properties", "$defs"))

    for layer in validation.SCHEMA["$defs"].values():
        walk(layer, False)
    with pytest.raises(ValueError, match="pattern"):
        validation._resolve({"type": "string", "pattern": "^a$"})


def test_settings_must_be_an_object() -> None:
    assert codes([]) == [("", "wrong_type")]
    assert codes("black") == [("", "wrong_type")]


# One of every JSON type, empty and filled, and nested in each other.
SHAPES: tuple[Any, ...] = (
    None,
    True,
    1,
    1.5,
    "x",
    [],
    ["grey"],
    [1],
    [[]],
    [["grey"]],
    [{}],
    [{"theme": "grey"}],
    {},
    {"grey": 1},
    {"theme": ["grey"]},
    {"a": {"b": ["c"]}},
    {"items": []},
)
JSON_TYPES: dict[str, type | tuple[type, ...]] = {
    "object": dict,
    "array": list,
    "string": str,
    "integer": int,
    "number": (int, float),
    "boolean": bool,
}


def _places(node: Any) -> list[tuple[str, str, Any]]:
    """Every place in the schema: its path, its type, and what puts a value there."""
    rule = validation._resolve(node)
    found: list[tuple[str, str, Any]] = [("", rule.get("type", "string"), lambda value: value)]

    def inside(inner: Any, key: str, wrap: Any) -> None:
        for path, kind, put in _places(inner):
            found.append((f"/{key}{path}", kind, lambda v, put=put, wrap=wrap: wrap(put(v))))

    for key, inner in rule.get("properties", {}).items():
        inside(inner, key, lambda value, key=key: {key: value})
    if isinstance(rule.get("additionalProperties"), dict):
        inside(rule["additionalProperties"], "a.b", lambda value: {"a.b": value})
    if "items" in rule:
        inside(rule["items"], "0", lambda value: [value])
    return found


@pytest.mark.parametrize("layer", ["house", "user", "safety"])
def test_no_place_takes_a_wrong_shape_and_none_raises(layer: str) -> None:
    places = _places(validation.SCHEMA["$defs"][layer])
    assert len(places) > (5 if layer == "safety" else 40)
    assert ("/modules/now/rows/a.b/is/0" in [path for path, *_ in places]) == (layer != "safety")
    for path, kind, put in places:
        for shape in SHAPES:
            checked = validation.check_settings(layer, put(shape))
            said = [(error["path"], error["code"]) for error in checked.errors]
            if path.endswith("/always") and layer != "house":
                assert said == [(path, "house_only")], (path, shape)
                continue
            if isinstance(shape, JSON_TYPES[kind]) and (kind == "boolean" or shape is not True):
                continue
            if said and said[0][1] == "too_deep":
                # The rows of Now are deep already: the first look at the whole refuses it.
                assert len(said) == 1
                assert said[0][0].startswith(path)
                assert path.count("/") > 5
                continue
            # Said once, at the right place, and nothing of what is in it is looked at.
            assert said == [(path, "wrong_type")], (path, shape)


def test_only_the_fonts_that_come_with_snugboard() -> None:
    for font in ("standard", "legible", "round"):
        assert codes({"font": font}) == []
    for font in ("comic", "../../x", "", "Legible", 'x"; src: url(//x)', "legible "):
        assert codes({"font": font}) == [("/font", "not_one_of")]


def test_unknown_key_names_its_path_as_json_pointer() -> None:
    assert codes({"user_id": "x"}) == [("/user_id", "unknown_key")]
    assert codes({"a/b": 1, "c~d": 1}) == [("/a~1b", "unknown_key"), ("/c~0d", "unknown_key")]
    assert codes({"rooms": {"hall": {"icon": "x"}}}) == [("/rooms/hall/icon", "unknown_key")]


def test_safety_is_no_part_of_a_layer() -> None:
    checked = validation.check_settings("house", {"deliberate": []})
    assert checked.errors[0]["code"] == "unknown_key"
    assert "safety setting" in checked.errors[0]["message"]
    assert codes({"theme": "grey"}, "safety") == [("/theme", "unknown_key")]


def test_wrong_values() -> None:
    assert codes({"theme": "neon"}) == [("/theme", "not_one_of")]
    assert codes({"theme": 3}) == [("/theme", "wrong_type")]
    for scale, code in ((79, "out_of_range"), (201, "out_of_range"), (True, "wrong_type")):
        assert codes({"text_scale": scale}) == [("/text_scale", code)]
    assert codes({"text_scale": 1.5}) == [("/text_scale", "wrong_type")]
    assert codes({"text_scale": 80}) == codes({"text_scale": 200}) == []
    assert codes({"high_contrast": 1}) == [("/high_contrast", "wrong_type")]
    assert codes({"rooms_order": "hall"}) == [("/rooms_order", "wrong_type")]
    assert codes({"rooms_order": ["a", 1]}) == [("/rooms_order/1", "wrong_type")]
    assert codes({"rooms_order": ["a", "b", "a"]}) == [("/rooms_order/2", "duplicate")]
    assert codes({"rooms": {"a": {"name": ""}}}) == [("/rooms/a/name", "wrong_length")]
    assert codes({"rooms": {"a": {"name": "   "}}}) == [("/rooms/a/name", "wrong_length")]
    assert codes({"rooms": {"a": {"name": "x" * 81}}}) == [("/rooms/a/name", "wrong_length")]
    assert codes({"rooms": {"": {}}}) == [("/rooms/", "wrong_length")]
    assert len(codes({"theme": "neon", "text_scale": 5, "x": 1})) == 3


@pytest.mark.parametrize("colour", ["theme", "#3b82f6", "#ABCDEF"])
def test_a_colour_is_six_digits_or_the_one_of_the_theme(colour: str) -> None:
    assert codes({"accent": colour}) == []


@pytest.mark.parametrize(
    "colour",
    [
        "red",
        "device",
        "#fff",
        "#12345g",
        "3b82f6",
        "#3b82f6;",
        "#3b82f\n",
        "url(x)",
        "#\uff11\uff12\uff13\uff14\uff15\uff16",
        "",
        5,
        None,
    ],
)
def test_nothing_else_reaches_the_styles_of_the_page(colour: Any) -> None:
    [(path, code)] = codes({"accent": colour})
    assert path == "/accent"
    assert code in ("not_a_colour", "wrong_length", "wrong_type")


def nested(depth: int) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for _ in range(depth - 1):
        out = {"a": out}
    return out


def test_the_limits_come_first_and_give_one_error() -> None:
    assert codes(nested(validation.MAX_DEPTH + 1))[0][1] == "too_deep"
    assert codes(nested(validation.MAX_DEPTH))[0][1] == "unknown_key"
    assert codes(nested(100_000))[0][1] == "too_deep"
    many = [f"area_{i}" for i in range(validation.MAX_ENTRIES)]
    assert codes({"rooms_order": many}) == [("/rooms_order", "too_large")]
    assert codes({"rooms_order": many[:-1]}) == []
    assert codes({"theme": "x" * 257}) == [("/theme", "too_large")]
    assert codes({"x" * 257: 1}) == [("", "too_large")]
    big = {"rooms_order": [f"{i:0250}" for i in range(300)]}
    assert codes(big) == [("", "too_large")]
    assert codes({"text_scale": 10**400}) == [("/text_scale", "out_of_range")]


def test_at_most_50_errors() -> None:
    assert len(codes({f"k{i}": 1 for i in range(1500)})) == validation.MAX_ERRORS


@pytest.mark.parametrize("value", [float("nan"), float("inf"), object(), {1}, "\ud800", b"x"])
def test_what_is_not_json_is_refused(value: Any) -> None:
    assert codes({"theme": value}) == [("/theme", "wrong_type")]
    assert codes({3: "x"}) == [("", "wrong_type")]
    assert codes({"\ud800": 1}) == [("", "wrong_type")]


@pytest.mark.parametrize(
    "key", ["x\n/theme: fake", "a\u2028b", "\x1b[31m", "\u202egnp", "\x00", "z" * 200]
)
def test_a_hostile_key_never_makes_a_second_line(key: str) -> None:
    (error,) = validation.check_settings("user", {key: 1}).errors
    for text in (error["path"], error["message"]):
        assert text.isprintable()
        assert len(text) < 500


def test_the_result_is_a_plain_copy() -> None:
    class Text(str):
        pass

    order = [Text("hall")]
    checked = validation.check_settings("user", {"rooms_order": order})
    order.append(Text("attic"))
    assert checked.settings == {"rooms_order": ["hall"]}
    assert type(checked.settings["rooms_order"][0]) is str


def test_what_makes_a_house_less_safe() -> None:
    weaker = validation.weaker_safety
    assert weaker({}, EVERY_SAFETY_KEY) == [
        "inside/binary_sensor.pantry",
        "not_asked/scene.film",
        "not_watched/binary_sensor.shed",
    ]
    assert weaker(EVERY_SAFETY_KEY, {}) == [
        "deliberate/switch.gate",
        "expected/binary_sensor.smoke",
    ]
    assert weaker({}, {"deliberate": ["a"], "expected": ["b"], "silent_after_hours": 5}) == []
    assert weaker({}, {"silent_after_hours": 25}) == ["silent_after_hours"]
    # Taking away a stricter number is weaker too.
    assert weaker({"silent_after_hours": 5}, {}) == ["silent_after_hours"]


def test_what_makes_a_house_less_safe_is_the_same_rule_as_in_the_demo() -> None:
    """The unit test of the demo reads the same cases (frontend/tests/unit/edit/safety.test.ts)."""
    cases = json.loads((FIXTURES / "less-safe.json").read_text(encoding="utf-8"))
    for case in cases:
        assert validation.weaker_safety(case["old"], case["new"]) == case["weaker"]


# The file --------------------------------------------------------------------------------------


@pytest.mark.parametrize("version", range(1, const.SETTINGS_VERSION + 1))
def test_every_version_that_existed_can_be_read(version: int) -> None:
    """A new version needs a fixture of the one before it, or this test fails."""
    envelope = json.loads((FIXTURES / f"v{version}.json").read_text(encoding="utf-8"))
    assert envelope["version"] == version
    result, damaged = layout.read_layout(layout.migrate(version, envelope["data"]))
    assert damaged == []
    assert result["house"]["settings"]["theme"] == "grey"
    assert result["users"]["user-a"]["settings"]["text_scale"] == 120
    assert set(layout.MIGRATIONS) == set(range(1, const.SETTINGS_VERSION))


@pytest.mark.parametrize("version", range(3, const.SETTINGS_VERSION + 1))
def test_a_file_that_somebody_kept_can_always_be_read(version: int) -> None:
    """Version 3 is the first with files. A new version needs a file of the one before it here, and
    a way to read it in exchange.py."""
    file = json.loads((FIXTURES / f"file-v{version}.json").read_text(encoding="utf-8"))
    assert file[exchange.MARK] == version
    settings, left_out = exchange.from_file(file)
    checked = validation.check_settings("user", settings)
    assert checked.errors == []
    assert checked.settings["theme"] == "grey"
    assert left_out == ["accessibility"]


def test_every_key_is_in_a_file_and_every_name_can_stay_behind() -> None:
    whole = exchange.to_file(EVERY_KEY, names=True, accessibility=True)
    there = {key: value for key, value in EVERY_KEY.items() if key != "setup_done"}
    assert (whole["settings"], whole["left_out"]) == (there, [])
    assert exchange.names_in(EVERY_KEY) == 4
    bare = exchange.to_file(EVERY_KEY, names=False, accessibility=False)
    assert bare["left_out"] == ["accessibility", "names"]
    assert '"name"' not in json.dumps(bare)
    assert not set(exchange.ACCESSIBILITY_KEYS) & set(bare["settings"])
    # What was left out comes back from what is there.
    assert exchange.keep_left_out(bare["settings"], bare["left_out"], EVERY_KEY) == EVERY_KEY
    # The settings that were given did not change.
    assert EVERY_KEY["rooms"]["kitchen"]["name"] == "Cooking"


def test_a_file_never_says_that_the_setup_was_done() -> None:
    """Another home would not be asked what opens a door then (decision 0040)."""
    told = {"theme": "grey", "setup_done": True}
    assert exchange.keep_left_out(told, [], {}) == {"theme": "grey"}
    assert exchange.keep_left_out({"theme": "grey"}, [], {"setup_done": True}) == told
    with pytest.raises(exchange.NotAFile):
        exchange.from_file({"snugboard_settings": 2, "settings": {}})


def test_a_file_that_does_not_say_what_it_left_out_takes_nothing_away() -> None:
    settings, left_out = exchange.from_file({"snugboard_settings": 3, "settings": {}})
    now = {"text_scale": 160, "rooms": {"hall": {"name": "Entry", "hidden": True}}}
    assert exchange.keep_left_out(settings, left_out, now) == {
        "text_scale": 160,
        "rooms": {"hall": {"name": "Entry"}},
    }


def test_a_file_that_holds_what_it_says_it_left_out_wins() -> None:
    """Nobody loses what is in the file: what is there now only fills what is missing."""
    settings = {"text_scale": 90, "rooms": {"hall": {"name": "From the file"}}}
    now = {"text_scale": 160, "rooms": {"hall": {"name": "Old"}, "attic": {"name": "Loft"}}}
    assert exchange.keep_left_out(settings, ["accessibility", "names"], now) == {
        "text_scale": 90,
        "rooms": {"hall": {"name": "From the file"}, "attic": {"name": "Loft"}},
    }


def test_less_movement_is_an_accessibility_choice_of_a_file() -> None:
    """Written out, so that a key that is taken off the list is noticed (T51)."""
    easier = {
        "text_scale": 90,
        "font": "round",
        "high_contrast": True,
        "extra_labels": True,
        "reduce_motion": True,
    }
    for key, value in easier.items():
        file = exchange.to_file({"theme": "grey", key: value}, names=True, accessibility=False)
        assert file["settings"] == {"theme": "grey"}, key


def test_after_a_migration_nobody_saves_as_the_first_one() -> None:
    """Revision 0 says that nobody saved yet. A migrated layer was saved by somebody."""
    old = {"version": 1, "house": {"theme": "grey"}, "users": {"a": {"theme": "white"}}}
    data = layout.migrate(1, old)
    assert (data["house"]["revision"], data["users"]["a"]["revision"]) == (1, 1)


@pytest.mark.parametrize("value", [True, False, None, "1", 1.0, [], {}])
def test_a_revision_is_a_whole_number_and_no_truth_value(value: Any) -> None:
    with pytest.raises(ValueError, match="whole number"):
        validation.whole_number(value)
    assert validation.whole_number(0) == 0


def test_a_damaged_part_comes_from_the_backup_and_the_rest_stays() -> None:
    good = {"revision": 2, "settings": {"theme": "grey"}}
    spare: dict[str, Any] = {
        "house": {"revision": 1, "settings": {"theme": "white"}},
        "safety": {"revision": 1, "settings": {"deliberate": ["switch.gate"]}},
        "users": {"b": {"revision": 1, "settings": {"theme": "black"}}},
    }
    raw = {"house": good, "safety": 5, "users": {"a": good, "b": {"revision": 1}, "c": "x"}}
    result, damaged = layout.read_layout(raw, spare)
    assert damaged == ["safety", "user", "user"]
    assert result == {
        "house": good,
        "safety": spare["safety"],
        "users": {"a": good, "b": spare["users"]["b"]},
    }
    # Without a backup the safety settings are lost. Empty would mean that nothing asks first.
    lost = layout.read_layout(raw)[0]
    assert lost["safety"] == {"revision": 0, "settings": {}, "lost": True}
    assert layout.read_layout(lost) == (lost, [])


def _file(theme: str) -> dict[str, Any]:
    section = {"revision": 3, "settings": {"theme": theme}}
    safety = {"revision": 3, "settings": {"deliberate": ["switch.gate"]}}
    return {"house": section, "safety": safety, "users": {"a": section}}


def _fails_on(monkeypatch: pytest.MonkeyPatch, words: str, error: type[Exception]) -> None:
    real = layout.check_settings

    def check(layer: str, settings: Any) -> Any:
        if any(word in json.dumps([layer, settings]) for word in words.split()):
            raise error("a name")
        return real(layer, settings)

    monkeypatch.setattr(layout, "check_settings", check)


@pytest.mark.parametrize("where", ["house", "safety", "user"])
def test_a_mistake_of_ours_without_a_copy_is_no_damage(
    monkeypatch: pytest.MonkeyPatch, where: str
) -> None:
    """L1: nobody knows whether the part is good, so nothing empty may be written over it."""
    _fails_on(monkeypatch, where, LookupError)
    raw = _file("white")
    with pytest.raises(layout.OwnMistake):
        layout.read_layout(raw, None, last=True)
    # The copies had the same mistake, and the part is really damaged now.
    key = {"user": "users"}.get(where, where)
    with pytest.raises(layout.OwnMistake):
        layout.read_layout({**raw, key: 5}, {"unsure": [where]}, last=True)
    monkeypatch.undo()
    assert layout.read_layout(raw, None, last=True) == (raw, [])
    # Real damage without a copy works as it did.
    found, damaged = layout.read_layout({**raw, "house": 5}, None, last=True)
    assert (found["house"], damaged) == (layout.empty_section(), ["house"])


def test_an_error_that_is_not_about_the_contents_is_never_damage(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for error in (MemoryError, OSError, ImportError, NameError):
        _fails_on(monkeypatch, "house", error)
        with pytest.raises(error):
            layout.read_layout(_file("white"), _file("grey"))
        monkeypatch.undo()


def test_a_copy_that_our_code_cannot_read_is_passed_over_and_told(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """L2."""
    path = tmp_path / "snugboard"

    def put(kind: str, day: int, theme: str) -> None:
        copy_ = path.with_name(f"snugboard.{kind}.202612{day:02}T000000000000")
        copy_.write_text(json.dumps({"version": const.SETTINGS_VERSION, "data": _file(theme)}))

    put("backup", 1, "grey")
    put("backup", 2, "white")
    _fails_on(monkeypatch, "white", LookupError)
    # The newest one fails, the older one is good.
    spare = backups.newest_backup(path)
    assert (spare["house"]["settings"], spare["unsure"]) == ({"theme": "grey"}, [])
    monkeypatch.undo()
    # None can be read: that is not the same as no copies.
    _fails_on(monkeypatch, "white grey", LookupError)
    assert backups.newest_backup(path) == {"unsure": ["house", "safety", "user"]}
    # The copy of the safety settings is still good, and says nothing about the rest.
    put("safety", 3, "black")
    spare = backups.newest_backup(path)
    assert spare["safety"]["settings"] == {"deliberate": ["switch.gate"]}
    assert "house" not in spare
    with pytest.raises(layout.OwnMistake):
        layout.read_layout({**_file("black"), "house": 5}, spare, last=True)
    monkeypatch.undo()
    # A copy that is really damaged is no reason for doubt.
    for file in tmp_path.iterdir():
        file.write_text("{")
    assert backups.newest_backup(path) is None


def test_safety_settings_from_a_copy_keep_the_mark_and_the_first_moment() -> None:
    section = {"revision": 1, "settings": {"deliberate": ["switch.gate"]}}
    copied = layout.section_from_copy(section, 5000.7)
    assert copied == {**section, "from_copy": 5000}
    assert layout.section_from_copy(copied, 9000) == copied
    assert layout.section_from_copy(layout.lost_section(), 5) == layout.lost_section()
    whole = {**layout.empty_layout(), "safety": copied}
    assert layout.read_layout(whole) == (whole, [])
    # A moment that is no moment is damage, and damage is never read as "all is well".
    for wrong in (True, None, "5", -1, 2**60, 1.5):
        bad = {**whole, "safety": {**section, "from_copy": wrong}}
        assert layout.read_layout(bad)[1] == ["safety"]


@pytest.mark.parametrize("raw", [None, 5, "x", [], {}, {"house": {}}, {"users": []}])
def test_reading_never_raises(raw: Any) -> None:
    result, damaged = layout.read_layout(raw)
    assert damaged
    assert result == {**layout.empty_layout(), "safety": layout.lost_section()}
    assert layout.read_layout(layout.migrate(1, raw))[0]["safety"] == layout.empty_section()


# What must agree -------------------------------------------------------------------------------


def test_the_schema_names_the_version() -> None:
    assert validation.SCHEMA["title"].endswith(f"version {const.SETTINGS_VERSION}")


def test_the_frontend_reads_the_same_format() -> None:
    """The panel ignores an answer with another version, so the numbers must rise together."""
    source = (ROOT / "frontend/src/data/settings.ts").read_text()
    found = re.search(r"^export const SETTINGS_VERSION = (\d+);", source, re.MULTILINE)
    assert found is not None
    assert int(found[1]) == const.SETTINGS_VERSION


def test_every_theme_of_the_demo_can_be_stored() -> None:
    source = (ROOT / "frontend/demo/params.ts").read_text()
    found = re.search(r"^const THEMES[^=]*= \[([^\]]+)\]", source, re.MULTILINE)
    assert found is not None
    themes = re.findall(r'"(\w+)"', found[1])
    assert themes
    for theme in themes:
        assert codes({"theme": theme}) == []
    assert codes({"theme": "device"}) == []
    assert codes({"theme": "no-such-theme"}) != []


def test_the_panel_checks_a_colour_as_the_integration_does() -> None:
    source = (ROOT / "frontend/src/design/look.ts").read_text()
    assert "/^#[0-9a-f]{6}$/i" in source
    assert "#[0-9a-fA-F]{6}" in validation._COLOUR.pattern


def test_every_id_in_the_format_is_found_with_what_it_is_an_id_of() -> None:
    """The check command warns about ids that do not exist, so no list of ids may be forgotten."""
    checked = validation.check_settings("house", EVERY_KEY)
    found = {(kind, value) for _, kind, value in checked.ids}
    assert ("area", "kitchen") in found
    assert ("entity", "light.sink") in found
    assert ("entity", "sensor.outside") in found
    # Everything that looks like an entity id is one, and nothing else is.
    text = json.dumps(EVERY_KEY)
    assert {v for k, v in found if k == "entity"} == set(
        re.findall(r'"([a-z_]+\.[a-z_0-9]+)"', text)
    )
    safety = validation.check_settings("safety", EVERY_SAFETY_KEY).ids
    lists = [value for value in EVERY_SAFETY_KEY.values() if isinstance(value, list)]
    assert [value for _, _, value in safety] == [entry for entries in lists for entry in entries]
    assert {kind for _, kind, _ in safety} == {"entity"}


@pytest.mark.parametrize(
    "char",
    [
        "\n",
        "\r",
        "\t",
        "\x00",
        "\x1b",
        "\x7f",
        "\u2028",
        "\u2029",
        "\u200b",
        "\u200e",
        "\u200f",
        "\u202e",
        "\u2066",
        "\ufeff",
        "\u00ad",
        "\u3164",
        "\u2800",
    ],
)
def test_a_character_that_nobody_can_see_is_refused_in_names_and_ids(char: str) -> None:
    text = f"a{char}b"
    for settings, path in (
        ({"rooms": {"hall": {"name": text}}}, "/rooms/hall/name"),
        ({"items": {"light.a": {"name": text}}}, "/items/light.a/name"),
        ({"rooms_order": [text]}, "/rooms_order/0"),
    ):
        assert codes(settings) == [(path, "not_visible")]
    assert [code for _, code in codes({"rooms": {text: {}}})] == ["not_visible"]
    assert [code for _, code in codes({"deliberate": [text]}, "safety")] == ["not_visible"]
    [error] = validation.check_settings("user", {"rooms_order": [text]}).errors
    assert f"U+{ord(char):04X}" in error["message"]
    assert error["message"].isprintable()


def test_names_of_every_language_are_kept() -> None:
    names = [
        "Woonkamer",
        "Café 2",
        "\u063a\u0631\u0641\u0629",
        "\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645",
        "👨\u200d👩\u200d👧",
        "❤️",
        "居間",
        "a b",
    ]
    for name in names:
        assert codes({"rooms": {"hall": {"name": name}}}) == [], name
    # Only joiners: nobody sees a name.
    assert codes({"rooms": {"hall": {"name": "\u200d \u200c"}}})[0][1] == "wrong_length"
    # Two ids that look the same are not the same thing.
    assert codes({"rooms_order": ["hall\u200d"]}) == [("/rooms_order/0", "not_visible")]


def test_every_id_that_home_assistant_makes_is_accepted() -> None:
    ids = ["living_room", "living_room_2", "0a1b2c3d", "a" * 255, "constructor"]
    assert codes({"rooms_order": ids}) == []
    assert codes({"deliberate": ["light.a_1", "binary_sensor.x"]}, "safety") == []


def test_l8_the_limits_are_exact() -> None:
    assert validation.check_settings("user", nested(8)).errors[0]["code"] == "unknown_key"
    assert validation.check_settings("user", nested(9)).errors[0]["code"] == "too_deep"
    path = validation.check_settings("user", {"k" * 64: 1}).errors[0]["path"]
    assert path == "/" + "k" * 64
    path = validation.check_settings("user", {"k" * 65: 1}).errors[0]["path"]
    assert path == "/" + "k" * 64 + "..."


def test_a_revision_that_a_browser_cannot_hold_is_damaged() -> None:
    good = {"revision": 2**53 - 1, "settings": {}}
    for revision, damaged in ((2**53 - 1, []), (2**53, ["house"])):
        raw = {"house": {**good, "revision": revision}, "safety": good, "users": {}}
        assert layout.read_layout(raw)[1] == damaged


def test_the_text_of_a_file_is_read_in_one_place() -> None:
    assert exchange.read_text('{"a": [1, "b"]}') == {"a": [1, "b"]}
    for text, code in (
        ("", "not_a_file"),
        ("{'a': 1}", "not_a_file"),
        ('{"a": NaN}', "not_a_file"),
        ('{"a": -Infinity}', "not_a_file"),
        ("[" * 200_000, "not_a_file"),
        ("9" * 5_000, "not_a_file"),
        ("x" * (exchange.MAX_FILE + 1), "too_large"),
    ):
        with pytest.raises(exchange.NotAFile) as caught:
            exchange.read_text(text)
        assert caught.value.error["code"] == code


def test_the_guide_has_every_key_with_an_example_that_is_right() -> None:
    """2.6b: an agent has only docs/settings.md."""
    text = (ROOT / "docs/settings.md").read_text(encoding="utf-8")
    example = json.loads(text.split("```json\n")[1].split("```")[0])
    assert validation.check_settings("user", example).errors == []
    # `setup_done` is explained and never something to choose, so it is not in the example.
    assert "`setup_done`" in text
    assert set(example) == set(EVERY_KEY) - {"setup_done"}
    assert set().union(*example["rooms"].values()) == set(EVERY_KEY["rooms"]["kitchen"])
    assert set().union(*example["items"].values()) == set(EVERY_KEY["items"]["light.sink"])
    assert set(example["modules"]) == set(EVERY_KEY["modules"])
    for name, options in EVERY_KEY["modules"].items():
        assert set(example["modules"][name]) == set(options)
    assert validation.rows_that_never_show(example) == []


def module(name: str, options: object, layer: str = "house") -> list[tuple[str, str]]:
    checked = validation.check_settings(layer, {"modules": {name: options}})
    return [(error["path"], error["code"]) for error in checked.errors]


def row(settings: object, layer: str = "house") -> list[tuple[str, str]]:
    found = module("now", {"rows": {"a": settings}}, layer)
    return [(path.removeprefix("/modules/now/rows/a"), code) for path, code in found]


def test_energy_takes_ids_and_short_lists() -> None:
    def energy(key: str, value: Any) -> list[tuple[str, str]]:
        return [
            (path.removeprefix(f"/modules/energy/{key}"), code)
            for path, code in module("energy", {key: value})
        ]

    ids = [f"sensor.a{number}" for number in range(13)]
    for key, most in (("grid", 2), ("solar", 1), ("battery", 2), ("home", 1), ("devices", 12)):
        assert energy(key, ids[:most]) == []
        assert energy(key, ids[: most + 1]) == [("", "out_of_range")]
        assert energy(key, ids[0]) == [("", "wrong_type")]
    assert energy("charger_mode", "select.mode") == []
    assert energy("charger_mode", ["select.mode"]) == [("", "wrong_type")]
    assert energy("charger_mode", "") == [("", "wrong_length")]
    assert energy("car_apart", "yes") == [("", "wrong_type")]
    assert energy("price", 1) == [("", "unknown_key")]


def test_radio_is_a_short_list_of_a_speaker_and_a_source() -> None:
    def radio(value: Any) -> list[tuple[str, str]]:
        return [
            (path.removeprefix("/modules/media/radio"), code)
            for path, code in module("media", {"radio": value})
        ]

    one = {"entity": "media_player.kitchen", "source": "Radio North"}
    assert radio([one] * 8) == []
    assert radio([one] * 9) == [("", "out_of_range")]
    assert radio(one) == [("", "wrong_type")]
    assert radio(["Radio North"]) == [("/0", "wrong_type")]
    assert radio([{**one, "service": "x"}]) == [("/0/service", "unknown_key")]
    assert radio([{**one, "source": ""}]) == [("/0/source", "wrong_length")]
    assert radio([{**one, "source": "x" * 256}]) == [("/0/source", "wrong_length")]
    assert radio([{**one, "source": 4}]) == [("/0/source", "wrong_type")]


def test_modules_are_a_fixed_list_with_fixed_options() -> None:
    """T58: an unknown module or option is refused, and none can say anything about safety."""
    assert module("clock", {"on": True}) == [("/modules/clock", "unknown_key")]
    assert module("__proto__", {"on": True}) == [("/modules/__proto__", "unknown_key")]
    assert module("greeting", True) == [("/modules/greeting", "wrong_type")]
    assert module("greeting", {"on": 1}) == [("/modules/greeting/on", "wrong_type")]
    assert module("greeting", {"url": "x"}) == [("/modules/greeting/url", "unknown_key")]
    for key in EVERY_SAFETY_KEY:
        assert module("now", {key: []}) == [(f"/modules/now/{key}", "unknown_key")]
        assert row({key: []}) == [(f"/{key}", "unknown_key")]
    assert module("now", {"rows": {"k" * 41: {}}}) == [
        ("/modules/now/rows/" + "k" * 41, "wrong_length")
    ]


def test_a_row_has_conditions_and_a_fixed_list_of_taps() -> None:
    assert row({"entity": "sensor.a", "above": 5, "below": 7.5}) == []
    assert row({"above": True}) == [("/above", "wrong_type")]
    assert row({"above": "5"}) == [("/above", "wrong_type")]
    assert row({"above": float("nan")})[0][1] == "wrong_type"
    assert row({"is": ["x" * 81]}) == [("/is/0", "wrong_length")]
    assert row({"is": ["run", "run"]}) == [("/is/1", "duplicate")]
    assert row({"is": ["a\u202eb"]}) == [("/is/0", "not_visible")]
    # Never a link and never an action.
    for wrong in ("https://example.org", "javascript:alert(1)", "/lovelace", "light.toggle", ""):
        assert row({"open": wrong}) == [("/open", "not_one_of")]
    assert row({"tap_action": {}}) == [("/tap_action", "unknown_key")]


def test_only_the_house_says_that_a_row_always_shows() -> None:
    for value in (True, False, "x"):
        assert row({"always": value}, "user") == [("/always", "house_only")]
    assert row({"always": True}) == []


def test_a_row_that_never_shows_is_found() -> None:
    def never(settings: dict[str, Any]) -> list[str]:
        return validation.rows_that_never_show({"modules": {"now": {"rows": {"a": settings}}}})

    assert never({"entity": "sensor.dishwasher"}) == ["/modules/now/rows/a"]
    assert never({"entity": "sensor.dishwasher", "is": ["run"]}) == []
    assert never({"entity": "light.sink"}) == []
    assert never({"entity": "light.sink", "is": []}) == ["/modules/now/rows/a"]
    assert never({"hidden": True}) == []
    assert validation.rows_that_never_show({}) == []


def test_a_state_that_will_not_match_is_found() -> None:
    def odd(row: dict[str, Any], entity: str, now: str | None, options: Any = None) -> Any:
        found = validation.odd_states(row, entity, now, options)
        return [(path, code) for path, code, _ in found]

    states = ["Run", "not_running"]
    assert odd({"is": ["Run"], "is_not": ["not_running"]}, "sensor.a", "Run", states) == []
    assert odd({"is": ["run", "Not running"]}, "sensor.a", "Run", states) == [
        ("/is/0", "state_differs"),
        ("/is/1", "state_differs"),
    ]
    assert odd({"is_not": ["spin"]}, "sensor.a", "Run", states) == [
        ("/is_not/0", "state_not_listed")
    ]
    assert odd({"is": ["cleaning"]}, "vacuum.a", "docked") == []
    assert odd({"is": ["Cleaning"]}, "vacuum.a", None) == [("/is/0", "state_differs")]
    # A list from an integration is hostile: another shape, or things that are no text.
    assert odd({"is": ["run"]}, "sensor.a", "run", [5, None, {}]) == []
    message = validation.odd_states({"is": ["x"]}, "sensor.a", "a\u202eb", None)[0][2]
    assert "\u202e" not in message
    assert "Now it says" in message


def test_the_page_extras_knows_the_same_states() -> None:
    source = (ROOT / "frontend/src/edit/modules.ts").read_text()
    block = source.split("export const KNOWN_STATES = {")[1].split("} as const;")[0]
    assert dict(re.findall(r'(\w+):\s*"([^"]+)"', block)) == validation.KNOWN_STATES


def test_a_file_that_says_it_has_no_names_brings_no_titles() -> None:
    """L8: somebody who shares such a file trusts what it says."""
    settings = copy.deepcopy(EVERY_KEY)
    rows = settings["modules"]["now"]["rows"]
    assert "title" in rows["dishwasher"]
    kept = exchange.without_titles(settings, {"left_out": ["names"]})
    assert "title" not in kept["modules"]["now"]["rows"]["dishwasher"]
    assert "radio" not in kept["modules"]["media"]
    assert "title" in rows["dishwasher"]
    # A file that somebody wrote by hand says nothing about it.
    files: list[dict[str, Any]] = [{}, {"left_out": []}, {"left_out": ["accessibility"]}]
    for file in files:
        assert exchange.without_titles(settings, file) == settings


def test_titles_of_rows_are_names() -> None:
    """T51: a title is typed by a person, so a file without names has none."""
    bare = exchange.to_file(EVERY_KEY, names=False, accessibility=True)["settings"]
    assert "title" not in bare["modules"]["now"]["rows"]["dishwasher"]
    # A favourite of a speaker can have a name in it.
    assert bare["modules"]["media"] == {"on": True, "items": ["media_player.kitchen"]}
    # A title comes back only for a row that the file has.
    assert "modules" not in exchange.keep_left_out({}, ["names"], EVERY_KEY)


def test_a_module_that_names_something_unknown_is_found() -> None:
    found = validation.check_settings("house", EVERY_KEY).ids
    rows = "/modules/now/rows/dishwasher"
    assert ("/modules/greeting/weather/0", "entity", "weather.home") in found
    assert (f"{rows}/entity", "entity", "sensor.dishwasher") in found
    assert (f"{rows}/text_from", "entity", "sensor.dishwasher_text") in found
    assert (f"{rows}/room", "area", "kitchen") in found

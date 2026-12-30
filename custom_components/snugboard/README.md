# Snugboard integration

The custom integration for Home Assistant that adds the Snugboard dashboard and keeps its settings.

| File | What it does |
|---|---|
| `__init__.py`, `panel_files.py` | Set up, take down, register the panel |
| `settings.schema.json`, `validation.py` | The format of the settings and the only check of it |
| `layout.py` | The shape of the settings file, its migrations, and how a damaged one is read |
| `backups.py`, `store.py` | The file on disk and what is in memory |
| `saving.py` | Who may save, how often, and the one way into the store |
| `websocket_api.py`, `services.py` | The commands of the panel and the actions, both through `saving.py` |

`validation.py`, `layout.py` and `backups.py` do not need Home Assistant. A change of the format raises `SETTINGS_VERSION` in `const.py` and adds a migration and a fixture ([contract 2.1](../../docs/contracts/2.1-settings.md)).

The build puts the frontend in `frontend/`. It is not in git and is never edited by hand.

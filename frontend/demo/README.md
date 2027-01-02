# Frontend demo

An invented house and a fake connection, so the Snugboard frontend runs without Home Assistant.

- `source.ts`: the demo `HomeSource`. `network.ts` gives it a slow, offline or dropping connection. `clock.ts` is its time.
- `houses/`: `default`, `small`, `empty`, `huge` (2,000 entities), `family` (Dutch names, for Home with modules) and `hostile` (text that tries to break a dashboard). Invented data only.
- `params.ts`: reads `?house=`, `?network=`, `?theme=`, `?lang=`, `?view=`, `?settings=` (`example`: a new order and a hidden room, `hidden`: every room hidden) and `?screen=` (`auto`, `phone`, `tablet`, `desktop`; the demo passes it as the screen choice and stores nothing). An unknown value falls back to the default.
- `main.ts`: `mountDemo(root, location.search)`, the entry of the demo page. `page.ts` is its plain page. Names, states and attributes are hostile input: the page writes them with `textContent` only.

The hostile house is proven in a real browser by `frontend/tests/browser/hostile-house.spec.ts`. Demo code never goes into `custom_components/`.

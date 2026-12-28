# Proof 0.1.2: panel in daily use

Tested on Home Assistant 2026.11.0 and 2026.12.3 (disposable containers on 127.0.0.1,
invented users "Owner One" and "Guest Two"). Browser: headless Chrome via playwright-core,
channel "chrome", each scenario in a fresh browser context.

Repeat: `python3.14 -I proof/0.1.2/run.py --scratch <dir>` (about 7 minutes; raw
observations go to `<dir>/results-<version>.json`, screenshots to `<dir>/shots/`).

Scratch evidence of the last full run (both versions):
`/private/tmp/claude-501/s/824179737377/scratchpad/lead-0.1/eng-0.1.2/run/`.

Source references are from the compiled frontend of image 2026.12.3 (copied to
`/private/tmp/claude-501/s/824179737377/scratchpad/lead-0.1/eng-0.1.2/hass_frontend_12_3/frontend_latest/`),
and from the core source in `.../src/2026.12.3/homeassistant/components/`. I did not
diff the 2026.11.0 frontend against 2026.12.3; the behaviour below was observed on both
versions, and where the two differed it is stated.

## Item 1: default page per user

**Done:** owner and guest landing on `/` with no setting, with each setting alone, and with
several set at once. User settings written with `frontend/set_user_data` (key `core`), system
setting with `frontend/set_system_data` (key `core`), localStorage `defaultPanel`.

**Result: PASS** (same on both versions, except noted).

| Scenario | Lands on |
|---|---|
| Owner, nothing set (1a) | `/home/overview` |
| Guest, nothing set (1b) | `/home/overview` |
| Guest, localStorage `defaultPanel`="snugboard" (1c) | `/snugboard` |
| Guest, user data `default_panel`="snugboard" (1d) | `/snugboard` |
| Owner, system `default_panel`="snugboard" (1e) | `/snugboard` |
| Guest, no own setting, system snugboard (1f) | `/snugboard` |
| Owner: user "profile" + system "snugboard" + localStorage "config" (1g) | `/profile/dashboard` |
| Owner: no user, system "snugboard" + localStorage "config" (1h) | `/snugboard` |
| Owner: no user, no system, localStorage "config" (1i) | `/config/dashboard` |

**Which one wins:** user data first, then system data, then localStorage, then `home`.
This matches the compiled code: `d=t=>{const e=t.userData?.default_panel||t.systemData?.default_panel||(()=>{const t=window.localStorage.getItem("defaultPanel");return t?JSON.parse(t):null})()||c;...` with `c="home"` (app `.js`, module with `const c="home"`). Note: if the chosen value is `lovelace` and there is no lovelace config, it falls back to `home`.

**Caveats:**
- A system default is shown to every user with no own setting, including the owner.
- `frontend/set_system_data` requires admin (`@websocket_api.require_admin` in `components/frontend/storage.py`). `frontend/set_user_data` and `frontend/get_user_data` do not.
- The "Appearance" profile setting in the UI writes `core` user data (`_dashboardChanged` → `default_panel`), so a user can change it themselves.
- `history` and `logbook` as default were not used: they are not registered without their integrations (the first run gave `home/overview` for them, which is why the precedence test uses `profile` and `config`).

## Item 2: sidebar hidden on a wall tablet (1280x800)

### 2a: localStorage `dockedSidebar` = `"always_hidden"`: **PASS, with a gap**

- Stored value: `localStorage["dockedSidebar"] = "\"always_hidden\""` (JSON string). The frontend reads it as `hass.dockedSidebar="always_hidden"` and the sidebar width is 0 at 1280x800 on both versions.
- **Not visible:** the sidebar is not shown (`ha-sidebar` width 0). Source, `frontend/app.js` (compiled): `const t=!1===this._ui?.kioskMode&&!0!==this._config?.auth.external?.config.hasSidebar&&(this._narrow||"always_hidden"===this._ui.dockedSidebar);...this._show=t||this._alwaysVisible` (file `630.*.js`, also `93513`, `94582`, `98911`).
- **Way to open the menu:** HA draws **no visible menu button** on the custom panel. Before the toggle the label probe found no sidebar button on 2026.11.0. On 2026.12.3 it found two elements labelled "Sidebar" with width 0 (hidden); I did not take a screenshot before the toggle, so this is **not verified visually**.
- The panel *can* open the drawer itself: dispatching `hass-toggle-menu` on the panel (`afterToggle` = sidebar width 256 on both versions). The frontend listens for it: `this.addEventListener("hass-toggle-menu",e=>{...this._sidebarNarrow||this.hass.kioskMode?this._drawerOpen=...:(0,s.r)(this,"hass-dock-sidebar",...)})` in `app.js`. So a wall-tablet panel needs its own hamburger button that fires `hass-toggle-menu`. Snugboard does not have one yet (out of scope for 0.1.2).

### 2b: owner with the same setting: sidebar hidden too (same result as 2a). Confirms the setting applies to the browser, not to the user.

### 2c: no setting: sidebar visible (width 255, "Sidebar toggle" button present). Control case: PASS.

### 2d/2e: the panel dispatches `hass-kiosk-mode` (test-only addition, behind `?kiosk`, in `snugboard-panel.js`): **PASS**

- With `?kiosk`: `hass.kioskMode = true`, sidebar width 0, and the screenshot shows **no Home Assistant header and no sidebar**, only the panel (`shots/2026.12.3-2d-guest-kiosk-query.png`). Kiosk hides the whole HA chrome (header and sidebar), not only the sidebar.
- Source: `app.js` `window.addEventListener("hass-kiosk-mode",e=>{this._updateHass({kioskMode:e.detail.enable})})`.
- Leaving the panel (in-app navigation to `/profile`) turns kiosk off again: `afterNavigate.kioskMode=false` on both versions. The panel's `disconnectedCallback` sends `enable: false`.
- A fresh load of `/snugboard` without `?kiosk` has `kioskMode=false` (2e). Kiosk is not persisted.

### 2f: per browser or per user (2a, 2b, 1d, 2c)

- **Per browser.** The setting is stored in the browser's localStorage, not on the server. Compiled `app.js`: `const o=["dockedSidebar","selectedTheme","selectedLanguage","vibrate","debugConnection","suspendWhenHidden","enableShortcuts"]` and `bK:function(e){...o.forEach(t=>{...window.localStorage.setItem(t,JSON.stringify(...))})}`, plus the event handler `this.addEventListener("hass-dock-sidebar",e=>{this._updateHass({dockedSidebar:e.detail.dock}),(0,r.bK)(this.hass)})`.
- The owner and the guest both get the same sidebar in the same browser profile (2b vs 2a). The user data never contains `dockedSidebar` (`hass.userData` = `{}` or `{default_panel}` only, see 1d).
- Tested with a fresh browser context per scenario. I did not test two users in one shared browser session, so the "same browser, two users" case is only shown by the reasoning above.

## Item 3: companion apps: SIMULATED ONLY

**Not a real app test.** There is no iOS or Android app here. What was run is a stub (`externalInit` in `proof/0.1.2/daily-check.mjs`) that sets `window.externalApp` before any page script, answers `config/get` with `{hasSettingsScreen:false, hasSidebar:true, canWriteTag:false, ...}`, and answers `getExternalAuth` with the guest's access token.

**Observed (simulated, 3a):**
- The panel loads: `snugboard-panel` found, `narrow=false`, `route` and `panel` received.
- `hass.auth.external` exists and `config.hasSidebar=true`. The sidebar width is 0, so HA does not draw its own sidebar and the external app owns the menu. Whether HA hides its header in this mode was **not checked on a screenshot**.
- External bus messages seen from the page: `config/get`, `getExternalAuth`, `connection-status`, `theme-update`, `frontend/loaded`. Same on both versions.

**Source:**
- `76318.*.js` (external messaging): `window[a]=e=>this.receiveMessage(e)` (bus channel name `externalBus`); send path `window.externalAppV2 ? ... : window.externalApp ? window.externalApp.externalBus(JSON.stringify(e)) : window.webkit.messageHandlers.externalBus.postMessage(e)`.
- `getExternalAuth`: `window.externalApp.getExternalAuth(JSON.stringify(t))` and the callback `window[o]=(n,s)=>n?e(s):t(s)`. The stub answers `(true, {access_token, expires_in})`. My first stub used `null` and broke the page: `hass` was null (this is why it is not in the results).
- `hasSidebar` used in `630.*.js` etc. (see 2a).

**Companion docs:** a web search found no official Home Assistant companion-app documentation for `hasSidebar` or `config/get`. The only hits were third-party issues, not official docs, so I did not rely on them. Secondary pointers (not verified): https://github.com/shmuelie/windows-ha-app/issues/70 and https://github.com/elchininet/custom-sidebar/issues/130. One of them says the frontend stops drawing its menu button for `hasSidebar` only from a specific frontend release; I could not confirm this, so it is **not verified**.

**Result: NOT TESTED on a real app.** The web side behaves as the source says, in simulation only.

## Item 4: safe area: PASS on the web side, notch device NOT TESTED

- `get_panels` on both versions: `handle_safe_area: True`, `component_name: custom`, `webcomponent: snugboard-panel`, `require_admin: False` (for admin and guest).
- In the browser, the panel's wrapper (`ha-panel-custom`) has `style.paddingTop = ""`: the frontend adds no padding of its own.
- Source, `53383.*.js`: `const t=e.config._panel_custom,s=h(t),a=!t.handle_safe_area;...a&&!t.embed_iframe&&(this.style.display="block",...this.style.paddingTop="var(--safe-area-inset-top)",...)`. With `handle_safe_area: True`, `a` is false and the padding branch is skipped.
- Not verified: an actual notch or safe-area inset on a device. In the browser the inset values are 0.

## Item 5: phone viewport 390x844: PASS

Values read from the panel element on 2026.11.0 and 2026.12.3 (`shots/…-5a-phone.png` shows the panel):
- `narrow` = `true` (`_narrow` on the element; the element has setters only, so the value is read from the stored field).
- `route` = `{prefix: "/snugboard", path: ""}`.
- `panel` = `{component_name: "custom", url_path: "snugboard"}`.
- Sidebar: not present (width 0). At desktop width 1280 it is 255.

## Not tested on a real device

- Wall tablet: real touch and screen, real Chrome/Fully-kiosk/Android kiosk apps, real screen sizes (only 1280x800 headless).
- Companion apps (iOS, Android): the real external-app bridge, the real `config/get` reply, safe-area insets from the device, theme updates, `haptic`, sidebar and header from the app side. Only the simulated stub in item 3 was run.
- Notch device: the actual inset values for `handle_safe_area` (item 4).
- Hamburger for the always-hidden sidebar: not checked visually before the toggle (item 2a gap).
- Header in companion external-app mode (item 3): not checked on a screenshot.
- Two different users sharing one real browser profile (item 2f): inferred from source, not run.
- Cause of the intermittent `Object` page errors (no stack): they also appear on the default home page, so they are not from the panel code. Not investigated further.

## Changes in this branch

- `custom_components/snugboard/frontend/snugboard-panel.js`: `connectedCallback` / `disconnectedCallback` send `hass-kiosk-mode` only when the URL has `?kiosk`. Test-only; remove or keep behind the flag before release.
- `proof/0.1.2/run.py`, `proof/0.1.2/daily-check.mjs`, `proof/0.1.2/RESULTS.md`.
- No snugboard-01 container remains. Lock folder removed.

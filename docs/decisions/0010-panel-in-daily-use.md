# 0010: Panel in daily use (default page, companion apps, wall tablet)

- **Date:** 2026-12-28
- **Status:** accepted
- **Decided by:** the findings below, no vote. The product owner agreed

## Question

Do the claims of decision 0002 hold in daily use? Written result per item, from branch `proof/0.1.2-daily-use` (`proof/0.1.2/RESULTS.md`), on Home Assistant 2026.11.0 and 2026.12.3, headless Chrome. The phase owner repeated the whole run on both versions: the same landing page in all nine default-page scenarios, and kiosk mode confirmed on a screenshot.

## Findings

| Item | Result | Evidence |
|---|---|---|
| Panel as the default page of one user | Works. The user sets it in their own user data (`frontend/set_user_data`, key `core`, `default_panel`). Order: user data, then system data (`frontend/set_system_data`, administrator only), then browser `defaultPanel`, then the home dashboard | Guest landed on `/snugboard`, owner without a setting on `/home/overview`. Tested with panels that exist in the minimal container |
| Sidebar hidden on a wall tablet | Works two ways. The profile switch ("always hide the sidebar") stores `dockedSidebar` in the browser, so it is per device, not per user. The panel can also dispatch `hass-kiosk-mode` itself (tried behind `?kiosk`), which hides the sidebar and the Home Assistant header; it resets on in-app navigation and on reload | Screenshots and values in the results file. Home Assistant draws no hamburger on a custom panel when the sidebar is hidden; the panel can open the drawer by dispatching `hass-toggle-menu` |
| Companion apps | Only simulated: a stub of the external app interface (`config/get` with `hasSidebar: true`) loads the panel and hides Home Assistant's sidebar. Not a test of the real apps. Companion documentation was not found by search, so there is no cited source | Real app behaviour is unknown |
| Safe area | `handle_safe_area` is registered and the frontend adds no padding for it. Notch insets not tested | Web side only |
| Phone size (390x844) | `narrow` is true, `route` and `panel` are set | Values read from the panel element |

**Does not work or unknown:** a real wall tablet kiosk, the iOS and Android apps, safe-area values on a notch device, two users in one real browser (the per-browser claim for the sidebar is inferred), intermittent uncaught `Object` page errors that also happen on Home Assistant's own pages (not from the panel).

**Consequence for the plan:** a wall tablet needs its own Home Assistant user (as the plan says) with the panel as the default page; hiding the sidebar is a browser setting or the panel's own kiosk option. Both have to be written in the installation guide, and a real device check stays on the list for Fable and Wouter.

// The plain page of the demo house. It exists to show that a house and a
// connection reach a screen, and that hostile text stays text. It has no design
// tokens and no cards: those come with phase 1.
//
// Every name, state and attribute is data from the house and is hostile input.
// It goes into the page with `textContent` only. Never with innerHTML,
// outerHTML, insertAdjacentHTML or a template that builds markup from data.
import type { Entity, HomeSnapshot } from "../src/home/types.ts";
import type { DemoParams } from "./types.ts";

const STYLE = [
  "body{font:14px/1.4 sans-serif;margin:8px;overflow-wrap:anywhere;max-width:100%}",
  "ul{padding-left:16px;margin:4px 0}",
  "li{margin:2px 0;max-width:100%;overflow-wrap:anywhere}",
  "h2,h3{margin:8px 0 2px}",
  "code{white-space:pre-wrap;overflow-wrap:anywhere}",
  ".state{font-weight:bold;margin:0 8px}",
].join("");

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Long values are cut for the overview of attributes only, never for names. */
const ATTRIBUTE_LIMIT = 200;

function attributeText(entity: Entity): string {
  const parts: string[] = [];
  const attributes = entity.state?.attributes;
  if (attributes) {
    attributes.forEach((value, key) => {
      let text: string;
      try {
        text = String(value);
      } catch {
        text = "(no text)";
      }
      parts.push(`${key}=${text.slice(0, ATTRIBUTE_LIMIT)}`);
    });
  }
  return parts.join("; ");
}

function entityRow(entity: Entity): HTMLLIElement {
  const row = element("li");
  row.setAttribute("data-entity", "");
  row.appendChild(element("span", entity.name));
  const state = element("span", entity.state ? entity.state.value : "(no state)");
  state.className = "state";
  state.setAttribute("data-state", "");
  row.appendChild(state);
  row.appendChild(element("small", `${entity.id} ${entity.state?.availability ?? ""}`));
  const attributes = attributeText(entity);
  if (attributes) {
    const code = element("code", attributes);
    code.style.display = "block";
    row.appendChild(code);
  }
  return row;
}

/** Everything the page shows, drawn again for every snapshot. */
export function renderHome(root: HTMLElement, params: DemoParams, home: HomeSnapshot): void {
  const fragment = document.createDocumentFragment();
  const status = element("p");
  status.setAttribute("data-status", "");
  status.textContent =
    `house ${params.house}, network ${params.network}: ` +
    `${home.connection}, ${home.freshness}, revision ${home.revision}, ` +
    `${home.entities.size} entities`;
  fragment.appendChild(status);

  const byArea = new Map<string, Entity[]>();
  const loose: Entity[] = [];
  home.entities.forEach((entity) => {
    const areaId = entity.areaId;
    if (areaId !== null && home.areas.has(areaId)) {
      const list = byArea.get(areaId);
      if (list) list.push(entity);
      else byArea.set(areaId, [entity]);
    } else {
      loose.push(entity);
    }
  });

  const section = (title: string, entities: readonly Entity[]) => {
    fragment.appendChild(element("h3", title));
    const list = element("ul");
    for (const entity of entities) list.appendChild(entityRow(entity));
    fragment.appendChild(list);
  };
  home.areas.forEach((area, id) => {
    const entities = byArea.get(id);
    if (entities) section(area.name, entities);
  });
  if (loose.length > 0) section("Other", loose);

  root.textContent = "";
  root.appendChild(fragment);
}

/** The list brings its own plain style. The tiles page only removes the margin of the body. */
export function addPageStyle(view: "tiles" | "list" | "cards"): void {
  const style = element("style", view === "list" ? STYLE : "html,body{margin:0}");
  style.setAttribute("data-demo-style", "");
  const old = document.head.querySelector("style[data-demo-style]");
  if (old) old.remove();
  document.head.appendChild(style);
}

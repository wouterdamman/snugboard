/** The part of CustomElementRegistry that registerPanel uses, so a test can pass a fake. */
export interface PanelRegistry {
  get(name: string): CustomElementConstructor | undefined;
  define(name: string, element: CustomElementConstructor): void;
}

/**
 * Defines the panel element. If the name is already taken by something that is not Snugboard
 * (another integration or a script on the page), it fails loudly: an exception with a message
 * that names the element, instead of a panel that silently shows someone else's element.
 * A second copy of the Snugboard bundle (the same class marker) is not an error.
 */
export function registerPanel(
  registry: PanelRegistry,
  name: string,
  panel: CustomElementConstructor,
): void {
  const existing = registry.get(name);
  if (existing === undefined) {
    registry.define(name, panel);
    return;
  }
  if (existing === panel || (existing as { snugboardPanel?: unknown }).snugboardPanel === true) {
    return;
  }
  throw new Error(
    `Snugboard cannot start: the custom element "${name}" is already defined by something else on this page. ` +
      "Another integration or a script uses the same name. Remove it, or report this at the Snugboard project.",
  );
}

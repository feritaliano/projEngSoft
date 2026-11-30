/**
 * Text of each text node joined by one space: Angular drops the whitespace between elements. The "info" icon, the
 * trigger of "Como foi calculado" (C1), has no text: it reads as "ⓘ" so a test sees which number has one.
 */
export function text(element: Element | null | undefined): string {
  const parts: string[] = [];
  const walker = document.createTreeWalker(
    element!,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    (node) =>
      node instanceof Element
        ? node.matches('app-icon[name="info"]')
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP
        : NodeFilter.FILTER_ACCEPT,
  );
  while (walker.nextNode()) {
    const node = walker.currentNode;
    parts.push(node instanceof Element ? 'ⓘ' : node.textContent!.trim());
  }
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ');
}

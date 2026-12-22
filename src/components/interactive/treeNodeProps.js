/** What makes an SVG group of a tree view a person you can press or tab to. */
export function treeNodeProps({ id, person, node, label, selected, press, onFocus, menu }) {
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    'aria-pressed': selected,
    className: 'cursor-pointer outline-none [&:focus-visible>[data-ring]]:stroke-[hsl(var(--ring))]',
    onClick: (event) => press(id, event),
    onKeyDown: (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (event.key === 'Enter' && selected) onFocus?.(id);
      else press(id);
    },
    ...(menu?.handlersFor?.({ person, node }) || {}),
  };
}

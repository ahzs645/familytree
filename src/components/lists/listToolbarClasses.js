// Buttons and selects are filled; only text fields carry an outline, held to
// WCAG 1.4.11's 3:1 through `border-input`. See ui/Button.jsx.
const listToolbarControlClass =
  'h-8 rounded-md border border-transparent bg-secondary text-sm text-foreground outline-none focus:border-primary disabled:opacity-60';

export const listToolbarSelectTriggerClass =
  `${listToolbarControlClass} ps-2.5 pe-8 py-0`;

export const listToolbarButtonClass =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-secondary px-2.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50';

export const listToolbarIconButtonClass =
  'inline-flex h-8 w-8 items-center justify-center rounded-md bg-secondary p-0 text-xs text-foreground hover:bg-accent disabled:opacity-50';

export const listToolbarInputBaseClass =
  'h-8 max-w-full rounded-md border border-input bg-card px-2.5 text-sm text-foreground outline-none focus:border-primary';

export const listToolbarInputClass =
  `${listToolbarInputBaseClass} w-64`;

export const listToolbarCountClass =
  'inline-flex h-8 items-center text-xs text-muted-foreground whitespace-nowrap';

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

/** A card that opens on demand; its content is not mounted until then. */
export function Disclosure({ title, children }) {
  const [opened, setOpened] = useState(false);
  return (
    <details className="group rounded-xl bg-card" onToggle={(event) => { if (event.currentTarget.open) setOpened(true); }}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-base font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      {opened ? <div className="px-4 pb-4">{children}</div> : null}
    </details>
  );
}

export default Disclosure;

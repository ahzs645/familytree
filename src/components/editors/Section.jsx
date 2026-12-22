/**
 * A titled card in an edit form, with an optional control at the end of its
 * header (usually "Add…").
 *
 * `collapsible` lets it fold away; `persistKey` remembers whether it was.
 * `sectionKey` names what the section is ('sourceCitations'), never translated:
 * the stored state is filed under it, so it holds in every language.
 */
import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { useEditorSection } from './EditorSectionNav.jsx';

const SECTION_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** FNV-1a, so a non-Latin title still maps to a short stable ASCII token. */
function stableHash(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * The identity a section's collapse state is filed under. Prefers the explicit
 * `sectionKey`; falls back to the title only for call sites that predate it.
 */
export function sectionIdentity(sectionKey, title) {
  const key = String(sectionKey || '').trim();
  if (SECTION_KEY_PATTERN.test(key)) return key;
  const text = String(title || '').trim();
  // Latin titles keep their historic slug so existing stored state survives.
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (slug) return slug;
  // Arabic (and any other non-Latin script) slugs to '' — which is exactly how
  // every section ended up sharing one storage key. Hash the raw title so each
  // distinct header still gets a distinct bucket.
  return text ? `h${stableHash(text)}` : 'untitled';
}

export function sectionStorageKey(persistKey, sectionKey, title) {
  if (!persistKey) return null;
  return `editor.section.${persistKey}.${sectionIdentity(sectionKey, title)}`;
}

export function Section({
  title,
  sectionKey,
  controls,
  children,
  collapsible = false,
  defaultCollapsed = false,
  persistKey,
  domId,
  forceExpand = false,
}) {
  const storageKey = sectionStorageKey(persistKey, sectionKey, title);
  // Register with the in-page section nav when an editor provides one.
  const { id: sectionId, ref: sectionRef } = useEditorSection(typeof title === 'string' ? title : '');

  const [collapsed, setCollapsed] = useState(() => {
    if (!collapsible) return false;
    // Deep links (e.g. /person/:id?section=influential) request a specific
    // section be opened on arrival. Honour that over the stored/default state;
    // the user can still collapse it afterwards.
    if (forceExpand) return false;
    if (storageKey && typeof window !== 'undefined') {
      try {
        const stored = window.localStorage.getItem(storageKey);
        if (stored != null) return stored === '1';
      } catch {
        /* localStorage can be unavailable in private mode */
      }
    }
    return defaultCollapsed;
  });

  useEffect(() => {
    if (!collapsible || !storageKey || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, collapsed ? '1' : '0');
    } catch {
      /* ignore quota / disabled storage */
    }
  }, [collapsible, storageKey, collapsed]);

  // The header doubles as the collapse toggle when collapsible. Wrapping the
  // header in a <button> would also stretch the controls slot weirdly, so we
  // keep a div and add the right ARIA attributes by hand.
  const onHeaderClick = collapsible ? () => setCollapsed((v) => !v) : undefined;
  const onHeaderKeyDown = collapsible
    ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setCollapsed((v) => !v);
        }
      }
    : undefined;

  return (
    <div ref={sectionRef} id={domId || sectionId} className="mb-3 scroll-mt-24 rounded-xl bg-card">
      <div
        className={cn(
          'flex min-h-12 flex-wrap items-center gap-2.5 rounded-xl px-4 py-2',
          collapsible && 'cursor-pointer select-none hover:bg-muted'
        )}
        onClick={onHeaderClick}
        onKeyDown={onHeaderKeyDown}
        role={collapsible ? 'button' : undefined}
        tabIndex={collapsible ? 0 : undefined}
        aria-expanded={collapsible ? !collapsed : undefined}
      >
        <h3 className="min-w-0 flex-1 text-base font-semibold">{title}</h3>
        {controls && (
          // Stop clicks inside the controls slot from toggling the section —
          // a button inside the header (e.g. TypePicker) should fire its own
          // action, not collapse the panel underneath it.
          <div className="ms-auto" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
            {controls}
          </div>
        )}
        {collapsible && (
          <ChevronDown
            size={18}
            className={cn('shrink-0 text-muted-foreground transition-transform', !collapsed && 'rotate-180')}
            aria-hidden="true"
          />
        )}
      </div>
      {!collapsed && <div className="px-4 pb-4 pt-1">{children}</div>}
    </div>
  );
}

export default Section;

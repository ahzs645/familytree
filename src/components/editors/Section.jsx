/**
 * Card-style section used by every editor. Header has a MacFamilyTree-style
 * content icon when one is known, then the title and an optional right-side
 * control (usually a TypePicker dropdown).
 *
 * Pass `collapsible` to let users fold the section away (header turns into a
 * button with a chevron). `defaultCollapsed` sets the initial state for
 * rarely-touched sections so the editor scans short on first open. When
 * `persistKey` is provided, the per-section open/closed state is stored in
 * localStorage so the user's choices stick across reloads.
 *
 * `sectionKey` is the section's identity: a short ASCII name for *what the
 * section is* ('nameGender', 'sourceCitations'), chosen at the call site and
 * never run through `t()`. It selects the header icon and namespaces the
 * stored collapse state. Both used to be derived from `title` — the human,
 * translated header text — which meant the whole feature quietly evaporated
 * outside English:
 *
 *   • the icon table matched English regexes (/^Parents$/, /^Name & Gender$/),
 *     so under Arabic not one section matched and every header in every editor
 *     fell back to the accent dot;
 *   • the storage slug was `title.replace(/[^a-z0-9]+/g, '-')`, and an Arabic
 *     title contains no [a-z0-9] at all, so every section slugged to the empty
 *     string, landed on the shared 'untitled' bucket, and collapsing any one
 *     section collapsed all of them on the next visit.
 *
 * Anything display-derived is now a fallback for call sites that have not
 * passed a `sectionKey` yet (see LEGACY_ENGLISH_TITLE_ICONS below).
 */
import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Users,
  Heart,
  Mars,
  Venus,
  Baby,
  User,
  UserPlus,
  Calendar,
  FileText,
  Image,
  StickyNote,
  Quote,
  Link2,
  Star,
  Tag,
  Hash,
  Bookmark,
  Lock,
  Clock,
  MapPin,
  Map,
  Crosshair,
  BookOpen,
  AlignLeft,
  ListTodo,
  History,
  ShieldCheck,
  Landmark,
  Milk,
  HeartPulse,
  Globe,
  Network,
  Settings2,
} from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { useEditorSection } from './EditorSectionNav.jsx';

/**
 * Semantic section identity → header icon.
 *
 * Section headers used to load MacFamilyTree-style PNG glyphs from
 * /ctw-icons/. Those broke under subpath deploys (absolute /ctw-icons/ 404s)
 * and needed inverting to stay visible. Lucide vectors theme automatically and
 * ship no extra assets, so we map identities to icon components instead.
 *
 * Keys are stable and language-independent. Add the key here when you add a
 * section, so the header never falls through to the accent dot.
 */
export const SECTION_ICONS = {
  // Person editor
  parentsRelatives: Users,
  oldestAncestors: History,
  evidenceSummary: ShieldCheck,
  nameGender: User,
  additionalNames: UserPlus,
  events: Calendar,
  media: Image,
  facts: FileText,
  tribalAffiliations: Network,
  milkKinship: Milk,
  grave: Landmark,
  notes: StickyNote,
  sourceCitations: Quote,
  todosStoriesGroups: ListTodo,
  influentialPersons: Star,
  labels: Tag,
  referenceNumbers: Hash,
  bookmarks: Bookmark,
  private: Lock,
  vitalStatus: HeartPulse,
  familyScope: Globe,
  lastEdited: Clock,
  partners: Heart,
  // Family editor
  man: Mars,
  woman: Venus,
  children: Baby,
  familyEvents: Calendar,
  // Place editor
  placeName: MapPin,
  placeDetails: Map,
  coordinate: Crosshair,
  map: Map,
  mapPreferences: Settings2,
  // Source editor
  sourceInformation: BookOpen,
  templateFields: BookOpen,
  sourceText: AlignLeft,
  referencedEntries: Link2,
};

/**
 * DEPRECATED — only consulted when a call site passes neither `icon` nor
 * `sectionKey`. It matches the *English* header text, so it is worthless in
 * any other locale; it survives solely so the editors that still hard-code
 * English titles (Places, Sources, the chart side panels) keep their icons
 * while they migrate. Migrating is one prop: add `sectionKey="placeName"` and
 * delete nothing else. Once every caller passes one, delete this table.
 */
const LEGACY_ENGLISH_TITLE_ICONS = [
  [/^Parents$/, SECTION_ICONS.parentsRelatives],
  [/^Partners$/, SECTION_ICONS.partners],
  [/^Man$/, SECTION_ICONS.man],
  [/^Woman$/, SECTION_ICONS.woman],
  [/^Children\b/, SECTION_ICONS.children],
  [/^Name & Gender$/, SECTION_ICONS.nameGender],
  [/^Additional Names$/, SECTION_ICONS.additionalNames],
  [/^(Events|Family Events)$/, SECTION_ICONS.events],
  [/^Facts$/, SECTION_ICONS.facts],
  [/^Media$/, SECTION_ICONS.media],
  [/^Notes$/, SECTION_ICONS.notes],
  [/^Source Citations$/, SECTION_ICONS.sourceCitations],
  [/^Referenced Entries$/, SECTION_ICONS.referencedEntries],
  [/^Influential Persons$/, SECTION_ICONS.influentialPersons],
  [/^Labels$/, SECTION_ICONS.labels],
  [/^Reference Numbers$/, SECTION_ICONS.referenceNumbers],
  [/^Bookmarks$/, SECTION_ICONS.bookmarks],
  [/^Private$/, SECTION_ICONS.private],
  [/^Last Edited$/, SECTION_ICONS.lastEdited],
  [/^Place Name$/, SECTION_ICONS.placeName],
  [/^Place Details\b/, SECTION_ICONS.placeDetails],
  [/^Coordinate$/, SECTION_ICONS.coordinate],
  [/^Map$/, SECTION_ICONS.map],
  [/^Map Preferences$/, SECTION_ICONS.mapPreferences],
  [/^Source Information$/, SECTION_ICONS.sourceInformation],
  [/^Template Fields$/, SECTION_ICONS.templateFields],
  [/^Source Text$/, SECTION_ICONS.sourceText],
  [/^ToDos, Stories & Groups$/, SECTION_ICONS.todosStoriesGroups],
];

function legacyIconForEnglishTitle(title) {
  if (typeof title !== 'string') return null;
  const match = LEGACY_ENGLISH_TITLE_ICONS.find(([pattern]) => pattern.test(title));
  return match ? match[1] : null;
}

/** Resolve the header icon. `icon` (explicit) wins, then the semantic key. */
export function sectionIcon({ icon, sectionKey, title }) {
  if (icon) return icon;
  if (sectionKey) return SECTION_ICONS[sectionKey] || null;
  return legacyIconForEnglishTitle(title);
}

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
  accent = 'hsl(var(--primary))',
  icon,
  controls,
  children,
  collapsible = false,
  defaultCollapsed = false,
  persistKey,
  domId,
  forceExpand = false,
}) {
  const IconComponent = sectionIcon({ icon, sectionKey, title });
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
    <div ref={sectionRef} id={domId || sectionId} className="rounded-lg border border-border bg-card mb-4 overflow-hidden scroll-mt-24">
      <div
        className={cn(
          'flex flex-wrap items-center gap-3 px-4 py-3 bg-secondary/40',
          collapsed ? 'border-b border-transparent' : 'border-b border-border',
          collapsible && 'cursor-pointer select-none hover:bg-secondary/60'
        )}
        onClick={onHeaderClick}
        onKeyDown={onHeaderKeyDown}
        role={collapsible ? 'button' : undefined}
        tabIndex={collapsible ? 0 : undefined}
        aria-expanded={collapsible ? !collapsed : undefined}
      >
        {IconComponent ? (
          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md border border-border bg-background/70">
            <IconComponent size={18} className="text-foreground" aria-hidden="true" />
          </span>
        ) : (
          // Deliberate fallback for sections with no semantic identity yet —
          // not the accident it used to be. Every section in the person and
          // family editors passes a `sectionKey`, so this never fires there.
          <span
            className="inline-block w-2.5 h-2.5 rounded-sm flex-shrink-0"
            style={{ background: accent }}
          />
        )}
        <h3 className="text-sm font-semibold text-foreground flex-1">{title}</h3>
        {controls && (
          // Stop clicks inside the controls slot from toggling the section —
          // a button inside the header (e.g. TypePicker) should fire its own
          // action, not collapse the panel underneath it.
          <div className="ms-auto" onClick={(event) => event.stopPropagation()}>
            {controls}
          </div>
        )}
        {collapsible && (
          <ChevronRight
            size={16}
            className={cn(
              'text-muted-foreground flex-shrink-0 transition-transform duration-150',
              !collapsed && 'rotate-90'
            )}
            aria-hidden="true"
          />
        )}
      </div>
      {!collapsed && <div className="p-4">{children}</div>}
    </div>
  );
}

export default Section;

/**
 * Single source of truth for every destination the app advertises.
 *
 * The app used to keep two hand-maintained lists — this one for the sidebar
 * and `APP_FUNCTIONS` in functionCatalog.js for ⌘K and the Settings "start
 * view" picker — and they drifted: 13 sidebar entries were unfindable in the
 * palette, 8 palette entries had no sidebar link, and two routes
 * (`/smart-filters`, `/custom-types`) appeared in neither.
 *
 * Now there is one array, `APP_DESTINATIONS`. Both surfaces are *derived* from
 * it, so a route added here shows up in ⌘K automatically and cannot be added
 * to one surface alone:
 *
 *   sidebar  = entries whose `nav` is 'pinned' or a group id (navigationConfig)
 *   palette  = every entry                                  (functionCatalog)
 *
 * The invariant is therefore `palette ⊇ sidebar`: everything the sidebar shows
 * is searchable, while `nav: null` marks the handful of destinations that are
 * real pages but do not earn a permanent slot in an already-54-item drawer
 * (one-shot wizards, hub pages that only re-list sidebar entries, and the two
 * sibling views the Maps screen switches between in its own tab bar).
 * `src/lib/navigationConfig.test.js` enforces it.
 *
 * Per-entry fields:
 *   to            route path (must resolve against routes/manifest.js)
 *   label         short sidebar name, and the fallback when the route has no
 *                 `nav.*` message; both surfaces prefer routeLabelKey(to)
 *   functionLabel long name used by the palette's search text and by the
 *                 Settings panels (defaults to `label`)
 *   category      palette section / Settings grouping
 *   icon          lucide component (sidebar; harmless on palette-only entries)
 *   nav           'pinned' | <group id> | null (null = palette-only)
 *   end           exact-match highlighting (only `/` needs it)
 *   aliases       extra paths that keep this link highlighted
 *   unavailable   hides the entry from the Settings pickers (see below)
 */
import {
  Home, Users, TreePine, BarChart3, LayoutGrid, MapPin, BookOpen,
  Calendar, Search, Globe2, BarChart2, Star, Map as MapIcon,
  Image as ImageIcon, FileText, Sparkles, BookOpenText, ClipboardList,
  AlertCircle, Dna, Archive, Play, History, Layers, Tag, UserCircle,
  Database, Globe, ListTodo, Bookmark, Copy, ShieldCheck, Microscope,
  FileEdit, UsersRound, Clock, Download, Settings, Wrench, CloudCog,
  HelpCircle, Heart, Presentation, Building2, NotebookPen, Briefcase,
  GitBranch, CalendarHeart, GraduationCap, Upload, Network, Landmark,
  UserPlus, Filter, Hash, Scissors,
} from 'lucide-react';

/** Sidebar accordions, in drawer order. */
export const NAV_GROUP_META = [
  { id: 'people', labelKey: 'nav.groupPeople', fallbackLabel: 'People', icon: UsersRound },
  { id: 'placesEvents', labelKey: 'nav.groupPlacesEvents', fallbackLabel: 'Places & Events', icon: Building2 },
  { id: 'research', labelKey: 'nav.groupResearch', fallbackLabel: 'Sources & Research', icon: BookOpenText },
  { id: 'viewsReports', labelKey: 'nav.groupViewsReports', fallbackLabel: 'Views & Reports', icon: LayoutGrid },
  { id: 'quality', labelKey: 'nav.groupQuality', fallbackLabel: 'Quality', icon: ShieldCheck },
  { id: 'settings', labelKey: 'nav.groupSettings', fallbackLabel: 'Settings & Data', icon: Settings },
];

/**
 * Palette section order. `General` is new — it holds the one destination that
 * belongs to no workflow (Home) — and has no `categories.general` message yet,
 * so `categoryLabelKey` degrades it to the English name.
 */
export const FUNCTION_CATEGORY_ORDER = [
  'General', 'Edit', 'Charts', 'Views', 'Reports', 'Lists', 'Publish', 'Favorites', 'Tools',
];

/**
 * Every destination, in sidebar order: pinned first, then the six groups in
 * drawer order, then the palette-only tail.
 */
export const APP_DESTINATIONS = [
  // ── Pinned ──────────────────────────────────────────────────────────────
  { to: '/', label: 'Home', category: 'General', icon: Home, nav: 'pinned', end: true },
  { to: '/search', label: 'Search', category: 'Edit', icon: Search, nav: 'pinned' },
  { to: '/favorites', label: 'Favorites', category: 'Favorites', icon: Star, nav: 'pinned', aliases: ['/bookmarks'] },

  // ── People ──────────────────────────────────────────────────────────────
  { to: '/persons', label: 'Persons', functionLabel: 'Edit Persons', category: 'Edit', icon: Users, nav: 'people' },
  { to: '/tree', label: 'Tree', functionLabel: 'Interactive Tree', category: 'Edit', icon: TreePine, nav: 'people' },
  { to: '/heritage-tree', label: 'Heritage Tree', category: 'Edit', icon: GitBranch, nav: 'people' },
  { to: '/families', label: 'Families', functionLabel: 'Edit Families', category: 'Edit', icon: Users, nav: 'people' },
  { to: '/groups', label: 'Person groups', functionLabel: 'Edit Person Groups', category: 'Edit', icon: Users, nav: 'people' },
  { to: '/lineages', label: 'Lineages', category: 'Lists', icon: Network, nav: 'people' },
  { to: '/tribal-affiliations', label: 'Tribal affiliations', functionLabel: 'Tribal Affiliations', category: 'Lists', icon: Landmark, nav: 'people' },
  { to: '/distinctive-persons', label: 'Distinctive persons', functionLabel: 'Distinctive Persons', category: 'Lists', icon: Sparkles, nav: 'people' },
  { to: '/dna', label: 'DNA results', functionLabel: 'DNA Results', category: 'Lists', icon: Dna, nav: 'people' },

  // ── Places & Events ─────────────────────────────────────────────────────
  { to: '/places', label: 'Places', functionLabel: 'Edit Places', category: 'Edit', icon: MapPin, nav: 'placesEvents' },
  { to: '/events', label: 'Events', functionLabel: 'Edit Events', category: 'Edit', icon: Calendar, nav: 'placesEvents' },
  { to: '/family-events', label: 'Family events', functionLabel: 'Family Events', category: 'Lists', icon: Calendar, nav: 'placesEvents' },
  { to: '/marriages', label: 'Marriages', functionLabel: 'Marriage List', category: 'Lists', icon: Heart, nav: 'placesEvents' },
  { to: '/anniversaries', label: 'Anniversaries', functionLabel: 'Anniversary List', category: 'Lists', icon: CalendarHeart, nav: 'placesEvents' },
  { to: '/facts', label: 'Facts', functionLabel: 'Facts List', category: 'Lists', icon: ClipboardList, nav: 'placesEvents' },
  { to: '/world-history', label: 'World history', functionLabel: 'World History', category: 'Lists', icon: Clock, nav: 'placesEvents' },

  // ── Sources & Research ──────────────────────────────────────────────────
  { to: '/sources', label: 'Sources', functionLabel: 'Edit Sources', category: 'Edit', icon: BookOpen, nav: 'research' },
  { to: '/repositories', label: 'Repositories', functionLabel: 'Source Repositories', category: 'Edit', icon: Archive, nav: 'research' },
  { to: '/research', label: 'Research', functionLabel: 'Research Assistant', category: 'Edit', icon: NotebookPen, nav: 'research' },
  { to: '/todos', label: 'ToDos', functionLabel: 'Edit ToDo List', category: 'Edit', icon: ListTodo, nav: 'research' },
  { to: '/search-and-replace', label: 'Search and Replace', category: 'Edit', icon: Search, nav: 'research' },
  { to: '/bookmarks', label: 'Bookmarks', category: 'Favorites', icon: Bookmark, nav: 'research' },
  { to: '/stories', label: 'Stories', functionLabel: 'Edit Stories', category: 'Edit', icon: FileEdit, nav: 'research' },
  { to: '/familysearch', label: 'FamilySearch', category: 'Edit', icon: CloudCog, nav: 'research' },
  { to: '/web-search', label: 'Web Search', category: 'Edit', icon: Globe, nav: 'research' },

  // ── Views & Reports ─────────────────────────────────────────────────────
  { to: '/charts', label: 'Charts', category: 'Charts', icon: BarChart3, nav: 'viewsReports' },
  { to: '/saved-charts', label: 'Saved charts', functionLabel: 'Saved Charts', category: 'Charts', icon: Presentation, nav: 'viewsReports' },
  { to: '/reports', label: 'Reports', category: 'Reports', icon: FileText, nav: 'viewsReports' },
  // `/globe` and `/maps-diagram` are palette-only siblings reached from this
  // screen's own switcher, so they keep this link highlighted.
  { to: '/map', label: 'Maps', functionLabel: 'Virtual Map', category: 'Views', icon: MapIcon, nav: 'viewsReports', aliases: ['/globe', '/maps-diagram', '/statistic-maps'] },
  { to: '/media', label: 'Media Gallery', functionLabel: 'Edit Media', category: 'Views', icon: ImageIcon, nav: 'viewsReports' },
  { to: '/slideshow', label: 'Slideshow', category: 'Views', icon: Play, nav: 'viewsReports' },
  { to: '/books', label: 'Books', functionLabel: 'Family Tree Book', category: 'Publish', icon: Briefcase, nav: 'viewsReports' },
  { to: '/websites', label: 'Websites', category: 'Publish', icon: Globe2, nav: 'viewsReports' },
  { to: '/quiz', label: 'Family Quiz', category: 'Views', icon: HelpCircle, nav: 'viewsReports' },
  { to: '/statistics', label: 'Stats', functionLabel: 'Statistics', category: 'Lists', icon: BarChart2, nav: 'viewsReports' },

  // ── Quality ─────────────────────────────────────────────────────────────
  { to: '/duplicates', label: 'Duplicates', category: 'Lists', icon: Copy, nav: 'quality' },
  { to: '/plausibility', label: 'Plausibility', category: 'Lists', icon: ShieldCheck, nav: 'quality' },
  { to: '/plausibility-list', label: 'Plausibility list', functionLabel: 'Plausibility List', category: 'Lists', icon: AlertCircle, nav: 'quality' },
  { to: '/person-analysis', label: 'Person analysis', functionLabel: 'Person Analysis', category: 'Lists', icon: Microscope, nav: 'quality' },
  { to: '/change-log', label: 'Change log', functionLabel: 'Change Log', category: 'Edit', icon: History, nav: 'quality' },

  // ── Settings & Data ─────────────────────────────────────────────────────
  { to: '/settings', label: 'Settings', category: 'Favorites', icon: Settings, nav: 'settings' },
  { to: '/publish', label: 'Publish', category: 'Publish', icon: Upload, nav: 'settings' },
  { to: '/backup', label: 'Backup', functionLabel: 'Backup and Restore', category: 'Publish', icon: Database, nav: 'settings' },
  { to: '/export', label: 'Import & export', functionLabel: 'Import and Export', category: 'Publish', icon: Download, nav: 'settings' },
  { to: '/subtree', label: 'Subtree', category: 'Edit', icon: Layers, nav: 'settings' },
  { to: '/actions', label: 'Actions', category: 'Tools', icon: Wrench, nav: 'settings' },
  { to: '/maintenance', label: 'Maintenance', functionLabel: 'Database Maintenance', category: 'Edit', icon: Wrench, nav: 'settings' },
  { to: '/templates', label: 'Templates', category: 'Tools', icon: Layers, nav: 'settings' },
  { to: '/labels', label: 'Labels', category: 'Favorites', icon: Tag, nav: 'settings' },
  { to: '/author', label: 'Author', functionLabel: 'Author Information', category: 'Edit', icon: UserCircle, nav: 'settings' },
  { to: '/lds-ordinances', label: 'LDS ordinances', functionLabel: 'LDS Ordinances', category: 'Lists', icon: GraduationCap, nav: 'settings' },

  // ── Palette-only ────────────────────────────────────────────────────────
  // Verbs and one-shot wizards: you look them up, you don't navigate to them.
  { to: '/person/new', label: 'New Person', functionLabel: 'Add Person', category: 'Edit', icon: UserPlus, nav: null },
  { to: '/chart-split', label: 'Chart split wizard', functionLabel: 'Split Chart', category: 'Charts', icon: Scissors, nav: null },
  // A hub page whose cards all point at links the sidebar already carries.
  { to: '/lists', label: 'Lists', category: 'Lists', icon: LayoutGrid, nav: null },
  // Configuration tools reached from Maintenance and from Search; previously
  // in neither surface, which made them findable only by deep link.
  { to: '/smart-filters', label: 'Smart filters', functionLabel: 'Smart Filters', category: 'Edit', icon: Filter, nav: null },
  { to: '/custom-types', label: 'Custom types', functionLabel: 'Custom Types', category: 'Edit', icon: Tag, nav: null },
  { to: '/custom-validation', label: 'Custom data rules', functionLabel: 'Custom Validation Schemas', category: 'Edit', icon: ShieldCheck, nav: null },
  { to: '/reference-numbering', label: 'Reference numbering', functionLabel: 'Reference Numbering', category: 'Lists', icon: Hash, nav: null },
  // The two screens the Maps view switches to in its own tab bar. They stay
  // out of the drawer (Maps is the entry point) but are searchable by name.
  { to: '/globe', label: 'Virtual Globe', category: 'Views', icon: Globe2, nav: null },
  { to: '/maps-diagram', label: 'Statistic Maps', category: 'Views', icon: BarChart2, nav: null },
];

const isNavLink = (item) => item.nav != null;

/** Pinned shortcuts at the top of the drawer. */
export const NAV_PINNED = APP_DESTINATIONS.filter((item) => item.nav === 'pinned');

/** The six drawer accordions, each carrying its own links. */
export const NAV_GROUPS = NAV_GROUP_META.map((group) => ({
  ...group,
  links: APP_DESTINATIONS.filter((item) => item.nav === group.id),
}));

/** Every route the sidebar exposes (pinned + grouped), in drawer order. */
export const NAV_ROUTES = APP_DESTINATIONS.filter(isNavLink).map((item) => item.to);

export function findGroupForPath(pathname) {
  for (const group of NAV_GROUPS) {
    if (group.links.some((l) => isLinkActive(l, pathname))) {
      return group.id;
    }
  }
  return null;
}

export function isLinkActive(link, pathname) {
  if (link.end) return pathname === link.to;
  if (pathname === link.to) return true;
  if (pathname.startsWith(`${link.to}/`)) return true;
  if (link.aliases?.some((a) => pathname === a || pathname.startsWith(`${a}/`))) return true;
  return false;
}

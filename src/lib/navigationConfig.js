/**
 * Single source of truth for every destination the app advertises.
 *
 *   sidebar  = entries whose `nav` is 'pinned' or a section id
 *   palette  = every entry (functionCatalog.js)
 *
 * so the palette can never lose something the sidebar shows, and an entry with
 * `nav: null` has to be reachable another way — normally as a tab in TAB_SETS.
 * navigationConfig.test.js enforces both.
 *
 * Per-entry fields:
 *   to            route path (must resolve against routes/manifest.js)
 *   label         short sidebar name, and the fallback when the route has no
 *                 `nav.*` message; both surfaces prefer routeLabelKey(to)
 *   functionLabel long name used by the palette's search text and by the
 *                 Settings panels (defaults to `label`)
 *   category      palette section / Settings grouping
 *   icon          lucide component (sidebar; harmless on palette-only entries)
 *   nav           'pinned' | <section id> | null
 *   end           exact-match highlighting (only `/` needs it)
 *   unavailable   hides the entry from the Settings pickers (see below)
 */
import {
  Home, Users, TreePine, BarChart3, MapPin, BookOpen, Calendar,
  Search, Globe2, BarChart2, Star, Map as MapIcon, Image as ImageIcon,
  FileText, Sparkles, ClipboardList, AlertCircle, Dna, Archive, Play, History,
  Layers, Tag, UserCircle, Database, Globe, ListTodo, Bookmark, Copy,
  ShieldCheck, Microscope, FileEdit, Clock, Download, Settings, Wrench,
  CloudCog, HelpCircle, Heart, Presentation, NotebookPen, Briefcase, GitBranch,
  CalendarHeart, GraduationCap, Network, Landmark, UserPlus, Filter,
  Hash, Scissors,
} from 'lucide-react';

/** Sidebar sections, in order. All links in them are always visible. */
export const NAV_GROUP_META = [
  { id: 'family', labelKey: 'nav.groupFamily', fallbackLabel: 'Family' },
  { id: 'explore', labelKey: 'nav.groupExplore', fallbackLabel: 'Explore' },
  { id: 'research', labelKey: 'nav.groupResearch', fallbackLabel: 'Research' },
  { id: 'manage', labelKey: 'nav.groupManage', fallbackLabel: 'Manage' },
];

/** Palette section order. */
export const FUNCTION_CATEGORY_ORDER = [
  'General', 'Edit', 'Charts', 'Views', 'Reports', 'Lists', 'Publish', 'Favorites', 'Tools',
];

/** Every destination: the sidebar's links in drawer order, then the rest. */
export const APP_DESTINATIONS = [
  // Pinned
  { to: '/', label: 'Home', category: 'General', icon: Home, nav: 'pinned', end: true },
  { to: '/persons', label: 'Persons', functionLabel: 'Edit Persons', category: 'Edit', icon: Users, nav: 'pinned' },
  { to: '/tree', label: 'Tree', functionLabel: 'Interactive Tree', category: 'Edit', icon: TreePine, nav: 'pinned' },
  { to: '/charts', label: 'Charts', category: 'Charts', icon: BarChart3, nav: 'pinned' },
  { to: '/search', label: 'Search', category: 'Edit', icon: Search, nav: 'pinned' },
  // Family
  { to: '/families', label: 'Families', functionLabel: 'Edit Families', category: 'Edit', icon: Users, nav: 'family' },
  { to: '/events', label: 'Events', functionLabel: 'Edit Events', category: 'Edit', icon: Calendar, nav: 'family' },
  { to: '/places', label: 'Places', functionLabel: 'Edit Places', category: 'Edit', icon: MapPin, nav: 'family' },
  { to: '/groups', label: 'Person groups', functionLabel: 'Edit Person Groups', category: 'Edit', icon: Users, nav: 'family' },
  { to: '/stories', label: 'Stories', functionLabel: 'Edit Stories', category: 'Edit', icon: FileEdit, nav: 'family' },
  { to: '/dna', label: 'DNA results', functionLabel: 'DNA Results', category: 'Lists', icon: Dna, nav: 'family' },
  // Explore
  { to: '/map', label: 'Maps', functionLabel: 'Virtual Map', category: 'Views', icon: MapIcon, nav: 'explore' },
  { to: '/statistics', label: 'Stats', functionLabel: 'Statistics', category: 'Lists', icon: BarChart2, nav: 'explore' },
  { to: '/reports', label: 'Reports', category: 'Reports', icon: FileText, nav: 'explore' },
  { to: '/media', label: 'Media Gallery', functionLabel: 'Edit Media', category: 'Views', icon: ImageIcon, nav: 'explore' },
  { to: '/world-history', label: 'World history', functionLabel: 'World History', category: 'Lists', icon: Clock, nav: 'explore' },
  { to: '/quiz', label: 'Family Quiz', category: 'Views', icon: HelpCircle, nav: 'explore' },
  // Research
  { to: '/research', label: 'Research', functionLabel: 'Research Assistant', category: 'Edit', icon: NotebookPen, nav: 'research' },
  { to: '/sources', label: 'Sources', functionLabel: 'Edit Sources', category: 'Edit', icon: BookOpen, nav: 'research' },
  { to: '/familysearch', label: 'FamilySearch', category: 'Edit', icon: CloudCog, nav: 'research' },
  { to: '/bookmarks', label: 'Bookmarks', category: 'Favorites', icon: Bookmark, nav: 'research' },
  // Manage
  { to: '/plausibility', label: 'Plausibility', category: 'Lists', icon: ShieldCheck, nav: 'manage' },
  { to: '/export', label: 'Import & export', functionLabel: 'Import and Export', category: 'Publish', icon: Download, nav: 'manage' },
  { to: '/labels', label: 'Labels', category: 'Favorites', icon: Tag, nav: 'manage' },
  { to: '/settings', label: 'Settings', category: 'Favorites', icon: Settings, nav: 'manage' },
  // Reached from a tab row (TAB_SETS), from the page they belong to, or from
  // the palette.
  { to: '/favorites', label: 'Favorites', category: 'Favorites', icon: Star, nav: null },
  { to: '/heritage-tree', label: 'Heritage Tree', category: 'Edit', icon: GitBranch, nav: null },
  { to: '/lineages', label: 'Lineages', category: 'Lists', icon: Network, nav: null },
  { to: '/tribal-affiliations', label: 'Tribal affiliations', functionLabel: 'Tribal Affiliations', category: 'Lists', icon: Landmark, nav: null },
  { to: '/distinctive-persons', label: 'Distinctive persons', functionLabel: 'Distinctive Persons', category: 'Lists', icon: Sparkles, nav: null },
  { to: '/family-events', label: 'Family events', functionLabel: 'Family Events', category: 'Lists', icon: Calendar, nav: null },
  { to: '/marriages', label: 'Marriages', functionLabel: 'Marriage List', category: 'Lists', icon: Heart, nav: null },
  { to: '/anniversaries', label: 'Anniversaries', functionLabel: 'Anniversary List', category: 'Lists', icon: CalendarHeart, nav: null },
  { to: '/facts', label: 'Facts', functionLabel: 'Facts List', category: 'Lists', icon: ClipboardList, nav: null },
  { to: '/repositories', label: 'Repositories', functionLabel: 'Source Repositories', category: 'Edit', icon: Archive, nav: null },
  { to: '/todos', label: 'ToDos', functionLabel: 'Edit ToDo List', category: 'Edit', icon: ListTodo, nav: null },
  { to: '/search-and-replace', label: 'Search and Replace', category: 'Edit', icon: Search, nav: null },
  { to: '/web-search', label: 'Web Search', category: 'Edit', icon: Globe, nav: null },
  { to: '/saved-charts', label: 'Saved charts', functionLabel: 'Saved Charts', category: 'Charts', icon: Presentation, nav: null },
  { to: '/slideshow', label: 'Slideshow', category: 'Views', icon: Play, nav: null },
  { to: '/books', label: 'Books', functionLabel: 'Family Tree Book', category: 'Publish', icon: Briefcase, nav: null },
  { to: '/websites', label: 'Websites', category: 'Publish', icon: Globe2, nav: null },
  { to: '/duplicates', label: 'Duplicates', category: 'Lists', icon: Copy, nav: null },
  { to: '/plausibility-list', label: 'Plausibility list', functionLabel: 'Plausibility List', category: 'Lists', icon: AlertCircle, nav: null },
  { to: '/person-analysis', label: 'Person analysis', functionLabel: 'Person Analysis', category: 'Lists', icon: Microscope, nav: null },
  { to: '/change-log', label: 'Change log', functionLabel: 'Change Log', category: 'Edit', icon: History, nav: null },
  { to: '/backup', label: 'Backup', functionLabel: 'Backup and Restore', category: 'Publish', icon: Database, nav: null },
  { to: '/subtree', label: 'Subtree', category: 'Edit', icon: Layers, nav: null },
  { to: '/maintenance', label: 'Maintenance', functionLabel: 'Database Maintenance', category: 'Edit', icon: Wrench, nav: null },
  { to: '/templates', label: 'Templates', category: 'Tools', icon: Layers, nav: null },
  { to: '/author', label: 'Author', functionLabel: 'Author Information', category: 'Edit', icon: UserCircle, nav: null },
  { to: '/lds-ordinances', label: 'LDS ordinances', functionLabel: 'LDS Ordinances', category: 'Lists', icon: GraduationCap, nav: null },
  { to: '/person/new', label: 'New Person', functionLabel: 'Add Person', category: 'Edit', icon: UserPlus, nav: null },
  { to: '/chart-split', label: 'Chart split wizard', functionLabel: 'Split Chart', category: 'Charts', icon: Scissors, nav: null },
  { to: '/smart-filters', label: 'Smart filters', functionLabel: 'Smart Filters', category: 'Edit', icon: Filter, nav: null },
  { to: '/custom-types', label: 'Custom types', functionLabel: 'Custom Types', category: 'Edit', icon: Tag, nav: null },
  { to: '/custom-validation', label: 'Custom data rules', functionLabel: 'Custom Validation Schemas', category: 'Edit', icon: ShieldCheck, nav: null },
  { to: '/reference-numbering', label: 'Reference numbering', functionLabel: 'Reference Numbering', category: 'Lists', icon: Hash, nav: null },
  { to: '/globe', label: 'Virtual Globe', category: 'Views', icon: Globe2, nav: null },
  { to: '/maps-diagram', label: 'Statistic Maps', category: 'Views', icon: BarChart2, nav: null },
];

/**
 * Screens that answer one question from different angles share one sidebar
 * link and switch between each other in a tab row the shell draws
 * (components/RouteTabs.jsx). Every tab keeps its own URL. The first route is
 * the one the sidebar opens.
 */
export const TAB_SETS = [
  { id: 'families', routes: ['/families', '/marriages'] },
  { id: 'events', routes: ['/events', '/family-events', '/facts', '/anniversaries'] },
  { id: 'groups', labelKey: 'nav.setGroups', routes: ['/groups', '/lineages', '/tribal-affiliations', '/distinctive-persons'] },
  { id: 'tree', routes: ['/tree', '/heritage-tree'] },
  { id: 'charts', routes: ['/charts', '/saved-charts', '/chart-split'] },
  { id: 'maps', labelKey: 'nav.setMaps', routes: ['/map', '/globe', '/maps-diagram'] },
  { id: 'media', routes: ['/media', '/slideshow'] },
  { id: 'research', routes: ['/research', '/todos'] },
  { id: 'sources', routes: ['/sources', '/repositories'] },
  { id: 'online', labelKey: 'nav.setOnline', routes: ['/familysearch', '/web-search'] },
  { id: 'saved', routes: ['/bookmarks', '/favorites'] },
  { id: 'find', routes: ['/search', '/search-and-replace', '/smart-filters'] },
  { id: 'health', labelKey: 'nav.setHealth', routes: ['/plausibility', '/plausibility-list', '/duplicates', '/person-analysis', '/maintenance', '/change-log'] },
  { id: 'share', labelKey: 'nav.setShare', routes: ['/export', '/backup', '/subtree', '/books', '/websites'] },
  { id: 'customise', labelKey: 'nav.setCustomise', routes: ['/labels', '/templates', '/custom-types', '/custom-validation', '/reference-numbering', '/author', '/lds-ordinances'] },
];

/** The tab set `pathname` belongs to, or null. */
export function tabSetForPath(pathname) {
  const path = String(pathname || '').replace(/\/+$/, '') || '/';
  return TAB_SETS.find((set) => set.routes.includes(path)) || null;
}

const isNavLink = (item) => item.nav != null;

/** Sidebar shortcuts above the sections. */
export const NAV_PINNED = APP_DESTINATIONS.filter((item) => item.nav === 'pinned');

/** The sidebar's sections, each carrying its own links. */
export const NAV_GROUPS = NAV_GROUP_META.map((group) => ({
  ...group,
  links: APP_DESTINATIONS.filter((item) => item.nav === group.id),
}));

/** Every route with a sidebar link of its own, in drawer order. */
export const NAV_ROUTES = APP_DESTINATIONS.filter(isNavLink).map((item) => item.to);

/**
 * `links` as the sidebar should draw them once `hiddenRoutes` (Settings) are
 * taken out: a link that stands for a tab set opens the first tab still shown,
 * and disappears only when all of its tabs are hidden.
 */
export function visibleNavLinks(links, hiddenRoutes) {
  return links.flatMap((link) => {
    const set = tabSetForPath(link.to);
    const target = (set ? set.routes : [link.to]).find((route) => route === '/' || !hiddenRoutes.has(route));
    return target ? [{ ...link, target, labelKey: set?.labelKey }] : [];
  });
}

export function isLinkActive(link, pathname) {
  if (link.end) return pathname === link.to;
  const routes = tabSetForPath(link.to)?.routes || [link.to];
  // A record editor belongs to the list it was opened from.
  if (link.to === '/persons' && /^\/person(\/|$)/.test(pathname)) return true;
  if (link.to === '/families' && /^\/family(\/|$)/.test(pathname)) return true;
  return routes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

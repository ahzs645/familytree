/**
 * What the meta store holds beside the records: the app's own settings, facts
 * about the dataset, and the work kept with a tree (books, saved reports and
 * charts, smart filters, the research journal…).
 */
import { DATASET_SCHEMA_VERSION_META_KEY } from './datasetSchemaVersion.js';

/**
 * Settings of the app rather than of one tree. importDataset() empties the
 * store, so they are carried across by hand.
 */
export const APP_META_KEYS = [
  'appPreferences',
  'backupSettings',
  'familySearchApiConfig',
  'familySearchPolicyAcceptances',
  'mapPreferences',
];

/** Written by importDataset() from the dataset itself. */
const DATASET_META_KEYS = [DATASET_SCHEMA_VERSION_META_KEY, 'importInfo', 'zones'];

/** Kept with the tree on this device, but not put in a file: accounts, histories and undo steps. */
const DEVICE_META_KEYS = [
  'backupHistory',
  'familySearchFurtherInformationQueue',
  'familySearchTasks',
  'lastSearchReplaceUndo',
  'mergeImportHistory',
  'webSearchHistory',
  'websitePublishHistory',
  'websitePublishTarget',
];

const without = (all, ...lists) => Object.fromEntries(Object.entries(all || {}).filter(([key]) => !lists.some((keys) => keys.includes(key))));

/** Everything that belongs to the open tree on this device. */
export const treeMetaOf = (all) => without(all, APP_META_KEYS, DATASET_META_KEYS);

/** The part of it that travels in a backup file. Also what is taken from one: a file cannot set the rest. */
export const portableTreeMeta = (all) => without(all, APP_META_KEYS, DATASET_META_KEYS, DEVICE_META_KEYS);

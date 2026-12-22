/** Record envelopes, exactly as the web app stores them. */
export interface FieldEnvelope {
  value: unknown;
  type?: string;
}

export interface TreeRecord {
  recordName: string;
  recordType: string;
  fields: Record<string, FieldEnvelope | undefined>;
  modified?: { timestamp: number };
  [key: string]: unknown;
}

export interface TreeAsset {
  assetId: string;
  ownerRecordName?: string;
  sourceIdentifier?: string;
  filename?: string;
  mimeType?: string;
  dataBase64?: string;
  [key: string]: unknown;
}

export interface TreeDataset {
  records: Record<string, TreeRecord>;
  assets?: TreeAsset[];
  meta?: unknown;
  zones?: unknown;
  /** Books, saved reports and other work a backup carries beside its records. */
  treeMeta?: Record<string, unknown>;
  datasetSchemaVersion?: number;
  treeName?: string;
}

export interface QueryOptions {
  filterBy?: { fieldName: string; fieldValue: unknown; comparator?: string }[];
  searchText?: string;
  sortBy?: { fieldName: string; ascending?: boolean }[];
  referenceField?: string;
  referenceValue?: string;
  limit?: number;
}

export interface RecordMutation {
  saveRecords?: (TreeRecord | null | undefined)[];
  deleteRecordNames?: (string | null | undefined)[];
  saveAssets?: TreeAsset[];
  deleteAssetIds?: string[];
}

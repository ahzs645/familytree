/**
 * Places — list + editor. Place Template picker drives the dynamic
 * component inputs (Place / County / State / Country, etc.). DMS coordinate
 * display. Map widget for click-to-set coords. Place Details sub-list.
 */
import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { Bookmark, Copy, FolderInput, Hash, Images, Lock, MapPin, Plus, Search, X } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { generateId } from '../lib/ids.js';
import { Button } from '../components/ui/Button.jsx';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { createWithChangeLog, deleteWithChangeLog } from '../lib/recordWrite.js';
import { refToRecordName, refValue } from '../lib/recordRef.js';
import { placeTemplateName } from '../lib/placeTemplateNames.js';
import { placeSummary } from '../models/index.js';
import {
  PLACE_TEMPLATE_FIELDS,
  DEFAULT_PLACE_FIELDS,
  LABELS,
  REFERENCE_NUMBER_FIELDS,
} from '../lib/catalogs.js';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, RecordPane, paneSwitchClass } from '../components/editors/RecordPane.jsx';
import { LabelsCard, RecordDates, duplicatesHref } from '../components/editors/RecordExtras.jsx';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { ColumnField, SortField } from '../components/lists/listFilterFields.jsx';
import { Input } from '../components/ui/Input.jsx';
import { Switch } from '../components/ui/Switch.jsx';
import { compareStrings } from '../lib/i18n.js';
import { compareListValues } from '../lib/listGrouping.js';
import { fieldName } from '../lib/recordText.js';
import { MediaRelationsEditor, NotesEditor, SourceCitationsEditor } from '../components/editors/RelatedRecordEditors.jsx';
import { Map as MapView } from '../components/map/Map.jsx';
import { BatchPlaceLookupSheet } from '../components/BatchPlaceLookupSheet.jsx';
import { PlaceLookupCandidateSheet } from '../components/PlaceLookupCandidateSheet.jsx';
import { FreeformPlaceLookupSheet } from '../components/FreeformPlaceLookupSheet.jsx';
import { PlaceConvertToDetailSheet } from '../components/PlaceConvertToDetailSheet.jsx';
import {
  MAP_PREFERENCES_EVENT,
  batchLookupMissingGeoNames,
  getMapPreferences,
  lookupGeoNameId,
  lookupPlaceCandidates,
  placeDetailsFromComponents,
} from '../lib/placeGeocoding.js';
import {
  coordinateRecordFor,
  coordinateRefField,
  formatDms,
  loadPlaceCoordinate,
  readCoordinateValues,
} from '../components/places/placeCoordinates.js';
import { useModal } from '../contexts/ModalContext.jsx';
import { isRecordLocked } from '../lib/recordLock.js';
import { useListSelection } from '../components/lists/useListSelection.js';
import { RecordBulkBar } from '../components/lists/RecordBulkBar.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { useRecords } from '../lib/data/useRecords.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useColumnVisibility } from '../components/lists/useColumnVisibility.js';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { GroupBySelect } from '../components/lists/GroupBySelect.jsx';
import { useGroupProfile } from '../components/lists/useGroupProfile.js';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { Select } from '../components/ui/Select.jsx';

const REF_NUMBER_FIELDS = REFERENCE_NUMBER_FIELDS.filter((f) => f.id !== 'familySearchID');
const NAME_TYPES = ['', 'official', 'historical', 'native', 'abbreviation', 'alternate'];

const placeLabel = (record) => placeSummary(record)?.displayName || placeSummary(record)?.name || '';
const placeRegion = (record) => ['adminLevel1', 'state', 'province', 'county'].map((name) => record.fields?.[name]?.value).find(Boolean) || '';
const placeLocality = (record) => record.fields?.locality?.value || record.fields?.place?.value || '';
const placeGeoName = (record) => record.fields?.geonameID?.value || record.fields?.geoNameID?.value || '';

function templateFieldsFor(templateId, templates) {
  if (!templateId) return DEFAULT_PLACE_FIELDS;
  // Try the legacy slug form first, then the actual template name from the
  // record so real data ("placetemplate-12" → "United States of America")
  // resolves to the correct field set.
  const slug = templateId.replace(/^PlaceTemplate_/, '');
  if (PLACE_TEMPLATE_FIELDS[slug]) return PLACE_TEMPLATE_FIELDS[slug];
  const record = templates?.find((t) => t.recordName === templateId);
  if (record && PLACE_TEMPLATE_FIELDS[record.name]) return PLACE_TEMPLATE_FIELDS[record.name];
  return DEFAULT_PLACE_FIELDS;
}

function sortPlaces(a, b) {
  return compareListValues(placeLabel(a), placeLabel(b), 'asc', compareStrings);
}

/**
 * Reconcile the side records owned by the editor — the Coordinate record
 * (created/updated/deleted per `coordPlan` planned in applyValues), the
 * PlaceDetail rows, and the LabelRelation rows. Runs alongside the
 * main-record save; every write goes through the change-logged helpers.
 */
async function reconcilePlaceSideRecords(placeId, vals, coordPlan, setCoordinate) {
  const data = getAppDataClient();

  if (coordPlan?.save) {
    const { existing, recordName, latitude, longitude } = coordPlan.save;
    // Both representations, always: the decimal pair the app reads and the DMS
    // columns MacFamilyTree's ZCOORDINATE stores. See
    // components/places/placeCoordinates.js for why writing only the decimals
    // is lossy on the way back out to .mftpkg.
    const next = coordinateRecordFor({
      placeId,
      latitude,
      longitude,
      existing: existing || { recordName, recordType: 'Coordinate', fields: {} },
    });
    if (existing) await saveWithChangeLog(next);
    else await createWithChangeLog(next);
    setCoordinate(next);
  } else if (coordPlan?.remove) {
    await deleteWithChangeLog(coordPlan.remove, 'Coordinate');
    setCoordinate(null);
  }

  const existing = (await data.records.query('PlaceDetail', { referenceField: 'place', referenceValue: placeId, limit: 500 })).records;
  const keep = new Set();
  for (const d of vals.details) {
    if (!d.name) continue;
    if (d.recordName) {
      keep.add(d.recordName);
      const prev = existing.find((r) => r.recordName === d.recordName);
      if (prev) {
        await saveWithChangeLog({ ...prev, fields: { ...prev.fields, name: { value: d.name, type: 'STRING' } } });
      }
    } else {
      const rec = {
        recordName: generateId('pd'),
        recordType: 'PlaceDetail',
        fields: {
          place: { value: refValue(placeId, 'Place'), type: 'REFERENCE' },
          name: { value: d.name, type: 'STRING' },
        },
      };
      await createWithChangeLog(rec);
      keep.add(rec.recordName);
    }
  }
  for (const prev of existing) {
    if (!keep.has(prev.recordName)) await deleteWithChangeLog(prev.recordName, 'PlaceDetail');
  }

  const existingLbl = (await data.records.query('LabelRelation', { referenceField: 'targetPlace', referenceValue: placeId, limit: 500 })).records;
  const existingByLabel = new Map(existingLbl.map((r) => [refToRecordName(r.fields?.label?.value), r]));
  for (const def of LABELS) {
    const want = !!vals.labels[def.id];
    const existing2 = existingByLabel.get(def.id);
    if (want && !existing2) {
      await createWithChangeLog({
        recordName: generateId('lbr'),
        recordType: 'LabelRelation',
        fields: {
          label: { value: refValue(def.id, 'Label'), type: 'REFERENCE' },
          targetPlace: { value: refValue(placeId, 'Place'), type: 'REFERENCE' },
        },
      });
    } else if (!want && existing2) {
      await deleteWithChangeLog(existing2.recordName, 'LabelRelation');
    }
  }
}

export default function Places() {
  const { t, localization } = useTranslation();
  const navigate = useNavigate();
  const modal = useModal();
  const [searchParams] = useSearchParams();
  const queryPlaceId = searchParams.get('placeId');
  // Coordinate record lives separate from Place, linked by Place.coordinate or Coordinate.place.
  const [coordinate, setCoordinate] = useState(null);
  const [mapPrefs, setMapPrefs] = useState({ defaultZoom: 9, batchLimit: 10 });
  const [placeQueryMessage, setPlaceQueryMessage] = useState(null);
  const [showBatchSheet, setShowBatchSheet] = useState(false);
  const [showConvertSheet, setShowConvertSheet] = useState(false);
  const [showNewPlaceSheet, setShowNewPlaceSheet] = useState(false);
  const [candidateLookup, setCandidateLookup] = useState(null);
  const [batchStatus, setBatchStatus] = useState('');
  const [openRequest, setOpenRequest] = useState(queryPlaceId);
  const sideSave = useRef(Promise.resolve());
  const statusRef = useRef(null);

  const focus = searchParams.get('focus');

  const { records: templateRecords } = useRecords('PlaceTemplate');
  const templates = useMemo(
    () => templateRecords
      .map((record) => ({
        recordName: record.recordName,
        name: record.fields?.name?.value || record.fields?.title?.value || record.recordName,
        label: placeTemplateName(record, { t, language: localization.locale }),
      }))
      .sort((a, b) => compareStrings(a.label, b.label)),
    [templateRecords, t, localization],
  );

  const toValues = useCallback((record) => {
    // Real mftpkg uses `template`, my editor writes `placeTemplate` — accept either.
    const tplRef =
      refToRecordName(record.fields?.template?.value) ||
      refToRecordName(record.fields?.placeTemplate?.value) ||
      '';
    const fields = templateFieldsFor(tplRef, templates);
    const comps = {};
    // Real data stores component values directly as lowercase fields (place, county, state,
    // province, country…). Fall back to `placeComponent_<slot>` for records we created.
    for (const fname of fields) {
      const slot = fname.toLowerCase();
      comps[slot] = record.fields?.[slot]?.value || record.fields?.[`placeComponent_${slot}`]?.value || '';
    }
    if (!Object.values(comps).some((v) => v)) {
      const first = fields[0]?.toLowerCase();
      if (first) comps[first] = record.fields?.placeName?.value || '';
    }
    const refs = {};
    for (const fd of REFERENCE_NUMBER_FIELDS) refs[fd.id] = record.fields?.[fd.id]?.value ?? '';
    refs.geonameID = record.fields?.geonameID?.value || record.fields?.geoNameID?.value || '';
    refs.lookupProviderId = record.fields?.lookupProviderId?.value || '';
    return {
      templateId: tplRef,
      components: comps,
      bookmarked: !!record.fields?.isBookmarked?.value,
      isPrivate: !!record.fields?.isPrivate?.value,
      nameType: record.fields?.nameType?.value || record.fields?.placeNameType?.value || '',
      refNumbers: refs,
      // Hydrated asynchronously from PlaceDetail / LabelRelation / Coordinate rows.
      details: [],
      labels: {},
      latitude: '',
      longitude: '',
    };
  }, [templates]);

  const applyValues = useCallback((record, vals) => {
    const nextFields = { ...record.fields };

    if (vals.templateId) {
      nextFields.template = { value: refValue(vals.templateId, 'PlaceTemplate'), type: 'REFERENCE' };
      delete nextFields.placeTemplate;
    } else {
      delete nextFields.template;
      delete nextFields.placeTemplate;
    }

    const fields = templateFieldsFor(vals.templateId, templates);
    for (const fname of fields) {
      const slot = fname.toLowerCase();
      const v = vals.components[slot];
      // Real data uses lowercase fields directly (place, county, state…); drop legacy
      // placeComponent_ keys.
      delete nextFields[`placeComponent_${slot}`];
      if (v == null || v === '') delete nextFields[slot];
      else nextFields[slot] = { value: v, type: 'STRING' };
    }
    const parts = fields.map((fname) => vals.components[fname.toLowerCase()]).filter(Boolean);
    const display = parts.join(', ');
    if (parts[0]) nextFields.placeName = { value: display || parts[0], type: 'STRING' };
    if (display) {
      nextFields.cached_shortLocationString = { value: display, type: 'STRING' };
      nextFields.cached_standardizedLocationString = { value: parts.join(','), type: 'STRING' };
    }

    nextFields.isBookmarked = { value: !!vals.bookmarked, type: 'BOOLEAN' };
    nextFields.isPrivate = { value: !!vals.isPrivate, type: 'BOOLEAN' };
    if (vals.nameType) nextFields.nameType = { value: vals.nameType, type: 'STRING' };
    else delete nextFields.nameType;
    for (const f of REF_NUMBER_FIELDS) {
      const v = vals.refNumbers[f.id];
      if (v == null || v === '') delete nextFields[f.id];
      else nextFields[f.id] = { value: v, type: 'STRING' };
    }
    if (vals.refNumbers.geonameID) {
      nextFields.geonameID = { value: vals.refNumbers.geonameID, type: 'STRING' };
      nextFields.geoNameID = { value: vals.refNumbers.geonameID, type: 'STRING' };
    }
    if (vals.refNumbers.lookupProviderId) nextFields.lookupProviderId = { value: vals.refNumbers.lookupProviderId, type: 'STRING' };

    // Coordinate — separate Coordinate record. Plan the write here so a new
    // record's name can be referenced from the Place fields synchronously;
    // create if missing, delete if both inputs are blank.
    const latNum = parseFloat(vals.latitude);
    const lonNum = parseFloat(vals.longitude);
    const hasCoord = Number.isFinite(latNum) && Number.isFinite(lonNum);
    let coordPlan = null;
    if (hasCoord) {
      const recordName = coordinate?.recordName || generateId('coord');
      if (!coordinate) nextFields.coordinate = coordinateRefField(recordName);
      coordPlan = { save: { existing: coordinate, recordName, latitude: latNum, longitude: lonNum } };
    } else if (coordinate) {
      delete nextFields.coordinate;
      coordPlan = { remove: coordinate.recordName };
    }

    // Side records save on the same chain the hydration effect awaits, so a
    // reload never reads them mid-reconcile.
    sideSave.current = sideSave.current
      .then(() => reconcilePlaceSideRecords(record.recordName, vals, coordPlan, setCoordinate))
      .catch(() => statusRef.current?.(t('editor.detailsNotSaved')));
    return { ...record, fields: nextFields };
  }, [templates, coordinate, t]);

  const {
    rows: places, active, activeId, setActiveId, values, setValues, hydrate,
    dirty, saving, status, setStatus, loadSeq, loading, onSave, onDelete, onToggleLock,
  } = useRecordEditor({
    recordType: 'Place',
    idPrefix: 'place',
    labelOf: placeLabel,
    sortRows: sortPlaces,
    toValues,
    applyValues,
  });
  statusRef.current = setStatus;
  const onCreatePlace = useCallback(async (payload) => {
    setShowNewPlaceSheet(false);
    const record = {
      recordName: generateId('place'),
      recordType: 'Place',
      fields: {
        placeName: { value: payload.name || payload.displayName || t('placesPage.newName'), type: 'STRING' },
        cached_normallocationString: { value: payload.displayName || payload.name || t('placesPage.newName'), type: 'STRING' },
      },
    };
    for (const [key, field] of [['locality', 'locality'], ['adminLevel1', 'adminLevel1'], ['country', 'country'], ['postalCode', 'postalCode'], ['notes', 'note']]) {
      if (payload[key]) record.fields[field] = { value: String(payload[key]), type: 'STRING' };
    }
    const coord = coordinateRecordFor({
      placeId: record.recordName,
      latitude: payload.latitude,
      longitude: payload.longitude,
    });
    if (coord) {
      await createWithChangeLog(coord);
      record.fields.coordinate = coordinateRefField(coord.recordName);
    }
    await createWithChangeLog(record);
    setActiveId(record.recordName);
    setOpenRequest(record.recordName);
  }, [setActiveId, t]);

  useEffect(() => {
    getMapPreferences().then(setMapPrefs);
  }, []);

  const listColumns = useMemo(() => [
    { key: 'name', label: t('lists.columnLabels.placeName'), alwaysVisible: true, exportValue: placeLabel },
    { key: 'country', label: t('lists.columnLabels.country'), defaultVisible: false, exportValue: (record) => record.fields?.country?.value || '' },
    { key: 'adminLevel', label: t('lists.columnLabels.adminLevel'), defaultVisible: false, exportValue: placeRegion },
    { key: 'locality', label: t('lists.columnLabels.locality'), defaultVisible: false, exportValue: placeLocality },
    { key: 'geonameId', label: t('lists.columnLabels.geonameId'), defaultVisible: false, exportValue: placeGeoName },
    { key: 'nameType', label: t('lists.columnLabels.nameType'), defaultVisible: false, exportValue: (record) => (record.fields?.nameType?.value ? t(`placesPage.nameType.${record.fields.nameType.value}`, { defaultValue: record.fields.nameType.value }) : '') },
    { key: 'bookmarked', label: t('lists.columnLabels.bookmarked'), defaultVisible: false, exportValue: (record) => !!record.fields?.isBookmarked?.value },
    { key: 'private', label: t('lists.columnLabels.private'), defaultVisible: false, exportValue: (record) => !!record.fields?.isPrivate?.value },
    { key: 'recordId', label: t('lists.columnLabels.recordId'), defaultVisible: false, exportValue: (record) => record.recordName },
  ], [t]);
  const columnVisibility = useColumnVisibility('places', listColumns);
  const scoped = useScopedRows(places, { entityType: 'Place', rowIds: (record) => record.recordName });
  const placeSortOptions = useMemo(() => {
    const by = (read) => (a, b) => compareListValues(read(a), read(b), 'asc', compareStrings) || sortPlaces(a, b);
    return [
      { key: 'name', label: t('lists.columnLabels.placeName'), compare: sortPlaces },
      { key: 'country', label: t('lists.columnLabels.country'), compare: by((record) => record.fields?.country?.value) },
      { key: 'adminLevel', label: t('lists.columnLabels.adminLevel'), compare: by(placeRegion) },
      { key: 'geonameId', label: t('lists.columnLabels.geonameId'), compare: by(placeGeoName) },
    ];
  }, [t]);
  const sortProfile = useSortProfile('places', placeSortOptions, 'name');
  const sortedPlaces = sortProfile.sort(scoped.rows);
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    { key: 'country', label: t('lists.columnLabels.country'), getGroup: (record) => record.fields?.country?.value || t('lists.groups.noCountry') },
    { key: 'adminLevel', label: t('lists.columnLabels.adminLevel'), getGroup: (record) => placeRegion(record) || t('lists.groups.noAdminLevel') },
  ], [t]);
  const groupProfile = useGroupProfile('places', groupOptions);

  const placeIds = useMemo(() => sortedPlaces.map((record) => record.recordName), [sortedPlaces]);
  const selection = useListSelection(placeIds);

  useEffect(() => {
    const onPrefsChanged = (event) => setMapPrefs(event.detail || {});
    window.addEventListener(MAP_PREFERENCES_EVENT, onPrefsChanged);
    return () => window.removeEventListener(MAP_PREFERENCES_EVENT, onPrefsChanged);
  }, []);

  useEffect(() => {
    if (!queryPlaceId) {
      setPlaceQueryMessage(null);
      return;
    }
    if (places.length === 0) return;
    const target = places.find((place) => place.recordName === queryPlaceId);
    if (target) {
      setActiveId(queryPlaceId);
      setPlaceQueryMessage(null);
    } else {
      setPlaceQueryMessage(t('placesPage.linkNotFound'));
    }
  }, [places, queryPlaceId, setActiveId, t]);

  useEffect(() => {
    if (!focus) return;
    if (focus !== 'missing-coordinates') return;

    if (places.length === 0) {
      return;
    }

    setShowBatchSheet(true);
  }, [focus, places.length]);

  // Hydrate the side-record values (place details, labels, coordinate) for
  // the active place. Re-runs on every list refresh (loadSeq), which the
  // write paths trigger automatically.
  useEffect(() => {
    if (!activeId) return undefined;
    let cancelled = false;
    (async () => {
      await sideSave.current;
      const data = getAppDataClient();
      const record = await data.records.get(activeId);
      if (!record || cancelled) return;

      const [pd, lbl] = await Promise.all([
        data.records.query('PlaceDetail', { referenceField: 'place', referenceValue: activeId, limit: 500 }),
        data.records.query('LabelRelation', { referenceField: 'targetPlace', referenceValue: activeId, limit: 500 }),
      ]);
      const details = pd.records.map((r) => ({
        recordName: r.recordName,
        name: r.fields?.name?.value || '',
      }));
      const labelled = new Set(lbl.records.map((r) => refToRecordName(r.fields?.label?.value)));
      const labels = {};
      for (const def of LABELS) labels[def.id] = labelled.has(def.id);

      // Load the Coordinate record: either the direct ref on Place, or a
      // Coordinate whose `place` ref points back here.
      const coord = await loadPlaceCoordinate(activeId, record);
      if (cancelled) return;
      setCoordinate(coord);
      // readCoordinateValues prefers the decimal pair and falls back to the DMS
      // columns, so a record imported without decimals still shows a position.
      const point = readCoordinateValues(coord);
      hydrate({
        details,
        labels,
        latitude: point ? String(point.latitude) : '',
        longitude: point ? String(point.longitude) : '',
      });
    })();
    return () => { cancelled = true; };
  }, [activeId, hydrate, loadSeq]);

  const templateFields = useMemo(() => templateFieldsFor(values.templateId, templates), [values.templateId, templates]);

  const onLookupPlace = useCallback(async () => {
    if (!active) return;
    const query = Object.values(values.components || {}).filter(Boolean).join(', ') || placeSummary(active)?.displayName || placeSummary(active)?.name;
    if (!query) return;
    setCandidateLookup({ query, candidates: [], loading: true, error: '' });
    setStatus(t('placeLookup.status.lookingUp'));
    try {
      const candidates = await lookupPlaceCandidates(query, { limit: 8 });
      setCandidateLookup({ query, candidates, loading: false, error: '' });
      setStatus(candidates.length ? t('placeLookup.status.chooseMatch') : t('placeLookup.status.noMatch'));
    } catch {
      const message = t('placeLookup.status.failed');
      setCandidateLookup({ query, candidates: [], loading: false, error: message });
      setStatus(message);
    }
  }, [active, values.components, setStatus, t]);

  const onApplyLookupCandidate = useCallback(({ candidate, chosenName }) => {
    setValues((current) => {
      const components = { ...(current.components || {}) };
      const slots = Object.keys(components);
      for (const slot of slots) {
        const matched = candidate.components?.[slot];
        if (matched) components[slot] = matched;
      }
      if (slots[0] && chosenName) components[slots[0]] = chosenName;
      return {
        ...current,
        components,
        latitude: Number(candidate.latitude).toFixed(6),
        longitude: Number(candidate.longitude).toFixed(6),
        refNumbers: {
          ...current.refNumbers,
          lookupProviderId: candidate.providerId || '',
          ...(candidate.geoNameID ? { geonameID: candidate.geoNameID, geoNameID: candidate.geoNameID } : {}),
        },
      };
    });
    setCandidateLookup(null);
    setStatus(t('placeLookup.status.matched', { name: chosenName || candidate.name }));
  }, [setStatus, setValues, t]);

  const onLookupGeoName = useCallback(async () => {
    const id = await modal.prompt(t('placesPage.geoNamePrompt'), '', { title: t('placesPage.geoNameLookup'), placeholder: '5128581' });
    if (!id) return;
    setStatus(t('placeLookup.status.lookingUp'));
    try {
      const match = await lookupGeoNameId(id);
      setValues((v) => ({
        ...v,
        latitude: match.latitude.toFixed(6),
        longitude: match.longitude.toFixed(6),
        refNumbers: { ...v.refNumbers, geonameID: id, geoNameID: id },
      }));
      setStatus(t('placeLookup.status.matched', { name: match.name }));
    } catch {
      setStatus(t('placeLookup.status.failed'));
    }
  }, [modal, setValues, setStatus, t]);

  const onBatchGeoName = useCallback(async () => {
    const limit = Number(mapPrefs.batchLimit) || 10;
    if (!(await modal.confirm(t('placesPage.matchGeoNamesConfirm', { count: limit }), { title: t('placesPage.matchGeoNames'), okLabel: t('placesPage.matchGeoNamesOk') }))) return;
    setBatchStatus(t('placeLookup.status.lookingUp'));
    try {
      const changed = await batchLookupMissingGeoNames({ limit });
      setBatchStatus(t('placesPage.matchedGeoNames', { count: changed.length }));
    } catch {
      setBatchStatus(t('placeLookup.status.failed'));
    }
  }, [mapPrefs.batchLimit, modal, t]);

  const onConvertToDetails = useCallback(() => {
    const generated = placeDetailsFromComponents(values.components || {});
    if (!generated.length) return;
    setValues((v) => ({ ...v, details: [...(v.details || []), ...generated] }));
    setStatus(t('placesPage.detailsAdded', { count: generated.length }));
  }, [values.components, setValues, setStatus, t]);

  const details = values.details || [];
  const lat = parseFloat(values.latitude);
  const lng = parseFloat(values.longitude);
  const hasPoint = Number.isFinite(lat) && Number.isFinite(lng);

  const locked = isRecordLocked(active);
  const set = (patch) => setValues((current) => ({ ...current, ...patch }));
  const setDetails = (update) => setValues((current) => ({ ...current, details: update(current.details || []) }));
  const setReference = (id, value) => setValues((current) => ({ ...current, refNumbers: { ...current.refNumbers, [id]: value } }));

  const shows = columnVisibility.isVisible;
  const renderRow = (record) => (
    <ListRowText
      title={placeLabel(record) || t('placePicker.untitled')}
      meta={[
        ...listColumns.filter((column) => !['name', 'geonameId', 'bookmarked', 'private'].includes(column.key) && shows(column.key)).map((column) => column.exportValue(record)),
        shows('geonameId') && placeGeoName(record) ? t('lists.geonameValue', { id: placeGeoName(record) }) : '',
      ]}
      trailing={(
        <>
          {shows('bookmarked') && record.fields?.isBookmarked?.value ? <Bookmark size={14} className="shrink-0 text-muted-foreground" aria-label={t('lists.columnLabels.bookmarked')} /> : null}
          {shows('private') && record.fields?.isPrivate?.value ? <Lock size={14} className="shrink-0 text-muted-foreground" aria-label={t('lists.columnLabels.private')} /> : null}
        </>
      )}
    />
  );
  const searchText = useCallback((record) => (
    ['placeName', 'cached_normallocationString', 'cached_shortLocationString', 'place', 'locality', 'county', 'state', 'province', 'region', 'country', 'geonameID']
      .map((name) => record.fields?.[name]?.value).filter(Boolean).join(' ')
  ), []);

  const newPlace = { label: t('placePicker.newPlace'), icon: Plus, onClick: () => { setShowNewPlaceSheet(true); return false; } };
  const duplicates = active ? duplicatesHref('Place', active.recordName) : null;

  const detail = active ? (
    <RecordPane
      title={placeLabel(active) || t('placePicker.untitled')}
      record={active}
      status={status}
      dirty={dirty}
      saving={saving}
      onSave={onSave}
      onDelete={onDelete}
      onToggleLock={onToggleLock}
      menuItems={[
        { label: t('eventEditor.relatedMedia'), icon: Images, onClick: () => navigate(`/views/media-gallery?targetId=${encodeURIComponent(activeId)}&targetType=Place`) },
        duplicates && { label: t('contextActions.action.duplicates'), icon: Copy, onClick: async () => { if (dirty) await onSave(); navigate(duplicates); } },
        { label: t('placesPage.moveIntoPlace'), icon: FolderInput, onClick: () => setShowConvertSheet(true), disabled: locked },
      ].filter(Boolean)}
    >
      {placeQueryMessage ? <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive-text">{placeQueryMessage}</p> : null}
      <fieldset disabled={locked} className="contents">
        <PaneCard>
          <PaneGrid>
            {templateFields.map((fname) => {
              const slot = fname.toLowerCase();
              return (
                <PaneField key={fname} label={fieldName(t, slot)}>
                  <Input
                    dir="auto"
                    value={values.components?.[slot] || ''}
                    onChange={(e) => setValues((v) => ({ ...v, components: { ...v.components, [slot]: e.target.value } }))}
                  />
                </PaneField>
              );
            })}
            <PaneField label={t('placesPage.template')} hint={t('placesPage.templateHint')}>
              <Select
                value={values.templateId || ''}
                onChange={(templateId) => set({ templateId })}
                ariaLabel={t('placesPage.template')}
                options={[{ value: '', label: t('placesPage.noTemplate') }, ...templates.map((template) => ({ value: template.recordName, label: template.label }))]}
              />
            </PaneField>
            <PaneField label={t('lists.columnLabels.nameType')}>
              <Select
                value={values.nameType || ''}
                onChange={(nameType) => set({ nameType })}
                ariaLabel={t('lists.columnLabels.nameType')}
                options={NAME_TYPES.map((value) => ({ value, label: t(`placesPage.nameType.${value || 'standard'}`) }))}
              />
            </PaneField>
          </PaneGrid>
        </PaneCard>

        <PaneCard
          title={t('placeSelector.positionHeading')}
          // Say plainly whether this place is on the map at all: two empty
          // number fields only read as "nothing here yet" if you already know
          // what they are for.
          hint={hasPoint
            ? t('placeSelector.coordinatesSet', { coordinates: `${formatDms(lat, 'N', 'S')} ${formatDms(lng, 'E', 'W')}` })
            : t('placeSelector.coordinatesMissing')}
        >
          <div className="h-72 overflow-hidden rounded-lg">
            <MapView
              center={hasPoint ? [lng, lat] : [0, 20]}
              zoom={hasPoint ? Number(mapPrefs.defaultZoom || 9) : 1.5}
              markers={hasPoint ? [{
                id: 'self',
                lat,
                lng,
                draggable: !locked,
                onDragEnd: (point) => set({ latitude: point.lat.toFixed(6), longitude: point.lng.toFixed(6) }),
              }] : []}
              onClick={locked ? undefined : (point) => set({ latitude: point.lat.toFixed(6), longitude: point.lng.toFixed(6) })}
              showControls={false}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="md" onClick={onLookupPlace}><Search size={16} aria-hidden="true" />{t('placeLookup.actions.lookupPlace')}</Button>
            <Button size="md" onClick={onLookupGeoName}>{t('placesPage.geoNameLookup')}</Button>
          </div>
          <PaneGrid>
            <PaneField label={t('placeSelector.latitude')}>
              <Input dir="ltr" inputMode="decimal" value={values.latitude || ''} onChange={(e) => set({ latitude: e.target.value })} />
            </PaneField>
            <PaneField label={t('placeSelector.longitude')}>
              <Input dir="ltr" inputMode="decimal" value={values.longitude || ''} onChange={(e) => set({ longitude: e.target.value })} />
            </PaneField>
          </PaneGrid>
        </PaneCard>

        <PaneCard title={t('placesPage.details')} hint={t('placesPage.detailsHint')}>
          {details.map((item, index) => (
            <div key={item.recordName || index} className="flex items-center gap-2">
              <Input
                dir="auto"
                value={item.name}
                placeholder={t('placesPage.detailName')}
                aria-label={t('placesPage.detailName')}
                onChange={(e) => setDetails((rows) => rows.map((row, i) => (i === index ? { ...row, name: e.target.value } : row)))}
              />
              <Button size="icon" className="h-10 w-10 shrink-0" aria-label={t('common.remove')} title={t('common.remove')} onClick={() => setDetails((rows) => rows.filter((_, i) => i !== index))}>
                <X size={16} aria-hidden="true" />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button size="md" onClick={() => setDetails((rows) => [...rows, { name: '' }])}><Plus size={16} aria-hidden="true" />{t('placesPage.addDetail')}</Button>
            <Button size="md" variant="ghost" onClick={onConvertToDetails}>{t('placesPage.detailsFromName')}</Button>
          </div>
        </PaneCard>

        <PaneCard title={t('editor.person.media')}>
          <MediaRelationsEditor ownerRecordName={activeId} ownerRecordType="Place" />
        </PaneCard>
        <PaneCard title={t('editor.person.notes')}>
          <NotesEditor ownerRecordName={activeId} ownerRecordType="Place" />
        </PaneCard>
        <PaneCard title={t('editor.person.sourceCitations')}>
          <SourceCitationsEditor ownerRecordName={activeId} ownerRecordType="Place" ownerRole="target" />
        </PaneCard>
        <LabelsCard values={values.labels} onChange={(id, checked) => setValues((v) => ({ ...v, labels: { ...v.labels, [id]: checked } }))} />
        <PaneCard>
          <Switch className={paneSwitchClass} label={t('editor.person.bookmarked')} checked={!!values.bookmarked} onChange={(bookmarked) => set({ bookmarked })} disabled={locked} />
          <Switch className={paneSwitchClass} label={t('eventEditor.private')} checked={!!values.isPrivate} onChange={(isPrivate) => set({ isPrivate })} disabled={locked} />
        </PaneCard>
        <PaneCard title={t('editor.person.referenceNumbers')}>
          <PaneGrid>
            {REF_NUMBER_FIELDS.map((field) => (
              <PaneField key={field.id} label={t(`editor.person.refField.${field.id}`)}>
                <Input value={values.refNumbers?.[field.id] ?? ''} onChange={(e) => setReference(field.id, e.target.value)} />
              </PaneField>
            ))}
            <PaneField label={t('lists.columnLabels.geonameId')}>
              <Input value={values.refNumbers?.geonameID ?? ''} onChange={(e) => setReference('geonameID', e.target.value)} />
            </PaneField>
          </PaneGrid>
        </PaneCard>
      </fieldset>
      <RecordDates record={active} />
    </RecordPane>
  ) : placeQueryMessage ? <p role="alert" className="p-4 text-sm text-destructive-text">{placeQueryMessage}</p> : null;

  if (loading && !places.length) return <p className="p-10 text-sm text-muted-foreground">{t('common.loading')}</p>;

  return (
    <>
      <MasterDetailList
        title={t('placesPage.title')}
        total={places.length}
        items={sortedPlaces}
        activeId={activeId}
        onPick={setActiveId}
        openRequest={openRequest}
        renderRow={renderRow}
        searchText={searchText}
        placeholder={t('placePicker.searchLabel')}
        notice={batchStatus}
        filters={(
          <>
            <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} />
            <SortField value={sortProfile.sortKey} onChange={sortProfile.setSortKey} options={placeSortOptions.map((option) => ({ value: option.key, label: option.label }))} />
            <GroupBySelect value={groupProfile.groupKey} onChange={groupProfile.setGroupKey} options={groupOptions} />
            <ColumnField columns={listColumns} isVisible={columnVisibility.isVisible} onToggle={columnVisibility.toggle} onReset={columnVisibility.resetToDefaults} label={t('lists.rowDetails')} />
          </>
        )}
        filterCount={scoped.scopeId ? 1 : 0}
        onResetFilters={() => scoped.setScopeId('')}
        menuItems={[
          { key: 'coordinates', label: t('placeLookup.batch.open'), icon: MapPin, onSelect: () => setShowBatchSheet(true) },
          { key: 'geonames', label: t('placesPage.matchGeoNames'), icon: Hash, onSelect: onBatchGeoName },
        ]}
        exportColumns={listColumns}
        exportName="places"
        primaryAction={newPlace}
        emptyIcon={MapPin}
        emptyTitle={t('placesPage.emptyTitle')}
        emptyHint={t('placesPage.emptyHint')}
        emptyAction={newPlace}
        detail={detail}
        groupBy={groupProfile.activeGroup?.key === 'none' ? null : groupProfile.activeGroup}
        selection={selection}
        bulkBar={(
          <RecordBulkBar
            selection={selection}
            recordType="Place"
            exportRows={sortedPlaces}
            exportColumns={listColumns}
            exportFilename="places-selected"
            onDeleted={(ids) => {
              if (ids.includes(activeId)) setActiveId(null);
            }}
          />
        )}
      />
      {showBatchSheet && <BatchPlaceLookupSheet onClose={() => setShowBatchSheet(false)} />}
      {candidateLookup && (
        <PlaceLookupCandidateSheet
          query={candidateLookup.query}
          candidates={candidateLookup.candidates}
          loading={candidateLookup.loading}
          error={candidateLookup.error}
          onApply={onApplyLookupCandidate}
          onCancel={() => {
            setCandidateLookup(null);
            setStatus(null);
          }}
        />
      )}
      {showConvertSheet && activeId && (
        <PlaceConvertToDetailSheet
          placeRecordName={activeId}
          onClose={() => setShowConvertSheet(false)}
          onConverted={() => {
            setShowConvertSheet(false);
            setActiveId(null);
          }}
        />
      )}
      {showNewPlaceSheet && (
        <FreeformPlaceLookupSheet
          title={t('placePicker.newPlace')}
          onApply={onCreatePlace}
          onCancel={() => setShowNewPlaceSheet(false)}
        />
      )}
    </>
  );
}

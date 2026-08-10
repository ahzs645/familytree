/**
 * Database Maintenance — read-only audits + targeted batch fixes.
 * Each tool runs as a dry-run first, then offers an Apply button.
 */
import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { buttonClasses } from '../components/ui/Button.jsx';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import {
  auditUnreadableDates,
  reformatAllDates,
  auditEmptyEntries,
  removeEmptyEntries,
  auditFamilyGenderMismatch,
  reformatNames,
  mediaSizeReport,
  optimizeMedia,
} from '../lib/maintenance.js';
import { useModal } from '../contexts/ModalContext.jsx';
import { scanPlaceCoordinateCoverage } from '../lib/placeCoordinateCoverage.js';
import { BatchPlaceLookupSheet } from '../components/BatchPlaceLookupSheet.jsx';

function Card({ title, description, children }) {
  return (
    <div className="rounded-lg border border-border bg-card p-5 mb-4">
      <h2 className="text-sm font-semibold mb-1">{title}</h2>
      <p className="text-xs text-muted-foreground mb-4">{description}</p>
      {children}
    </div>
  );
}

function ResultList({ items, columns }) {
  if (!items) return null;
  if (items.length === 0) return <div className="text-sm text-muted-foreground italic">No issues found.</div>;
  return (
    <div className="mt-3">
      <div className="text-xs text-muted-foreground mb-1">{items.length} matches</div>
      <div className="border border-border rounded-md max-h-72 overflow-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-secondary/60 backdrop-blur">
            <tr>{columns.map((c) => <th key={c.key} className="text-start px-2.5 py-1.5 font-semibold">{c.label}</th>)}</tr>
          </thead>
          <tbody>
            {items.slice(0, 200).map((it, i) => (
              <tr key={i} className="border-t border-border/40">
                {columns.map((c) => <td key={c.key} className="px-2.5 py-1.5 break-words">{c.render ? c.render(it) : it[c.key]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {items.length > 200 && <div className="text-2xs text-muted-foreground p-2 text-center">… +{items.length - 200} more</div>}
      </div>
    </div>
  );
}

const btnPrimary = buttonClasses({ variant: 'primary', size: 'sm' });
const btnSecondary = 'bg-secondary border border-border text-foreground rounded-md px-3 py-1.5 text-xs hover:bg-accent disabled:opacity-60';
const inputClass = 'bg-background text-foreground border border-border rounded-md px-2 py-1 text-xs';

export default function Maintenance() {
  const navigate = useNavigate();
  const modal = useModal();
  const { refresh } = useDatabaseStatus();
  const [unreadable, setUnreadable] = useState(null);
  const [dateChanges, setDateChanges] = useState(null);
  const [dateFormat, setDateFormat] = useState('YYYY-MM-DD');
  const [empty, setEmpty] = useState(null);
  const [genderMismatch, setGenderMismatch] = useState(null);
  const [nameChanges, setNameChanges] = useState(null);
  const [nameField, setNameField] = useState('lastName');
  const [nameMode, setNameMode] = useState('TITLE');
  const [media, setMedia] = useState(null);
  const [optimize, setOptimize] = useState(null);
  const [coordinateCoverage, setCoordinateCoverage] = useState(null);
  const [showBatchPlaceLookup, setShowBatchPlaceLookup] = useState(false);
  const [busy, setBusy] = useState(false);

  const wrap = (fn) => async () => {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };

  return (
    <div className="h-full overflow-auto bg-background">
      <div className="max-w-3xl mx-auto p-5">
        <h2 className="text-xl font-bold mb-1">Database Maintenance</h2>
        <p className="text-sm text-muted-foreground mb-5">Audit and clean up your tree. Each tool previews changes first.</p>

        <div className="rounded-lg border border-border bg-card p-4 mb-4">
          <h2 className="text-sm font-semibold mb-2">Related tools</h2>
          <p className="text-xs text-muted-foreground mb-3">Hub links to maintenance workflows that live elsewhere in the app.</p>
          <div className="grid grid-cols-2 wide:grid-cols-4 gap-2 text-sm">
            <Link to="/duplicates" className="rounded-md border border-border bg-secondary px-3 py-2 hover:bg-accent">Duplicates</Link>
            <Link to="/search-and-replace" className="rounded-md border border-border bg-secondary px-3 py-2 hover:bg-accent">Search &amp; Replace</Link>
            <Link to="/export" className="rounded-md border border-border bg-secondary px-3 py-2 hover:bg-accent">Merge / Import</Link>
            <Link to="/backup" className="rounded-md border border-border bg-secondary px-3 py-2 hover:bg-accent">Backup / Restore</Link>
            <Link to="/places" className="rounded-md border border-border bg-secondary px-3 py-2 hover:bg-accent">Places &amp; Geocoding</Link>
            <Link to="/change-log" className="rounded-md border border-border bg-secondary px-3 py-2 hover:bg-accent">Change Log / Purge</Link>
            <Link to="/plausibility" className="rounded-md border border-border bg-secondary px-3 py-2 hover:bg-accent">Plausibility Checks</Link>
            <Link to="/labels" className="rounded-md border border-border bg-secondary px-3 py-2 hover:bg-accent">Labels</Link>
            <Link to="/smart-filters" className="rounded-md border border-border bg-secondary px-3 py-2 hover:bg-accent">Smart Filters</Link>
            <Link to="/custom-types" className="rounded-md border border-border bg-secondary px-3 py-2 hover:bg-accent">Custom Types</Link>
          </div>
        </div>

        <Card title="Find Unreadable Dates" description="Lists event dates that don't parse as a valid date.">
          <button className={btnSecondary} disabled={busy} onClick={wrap(async () => setUnreadable(await auditUnreadableDates()))}>Scan</button>
          <ResultList items={unreadable} columns={[
            { key: 'recordType', label: 'Type' },
            { key: 'value', label: 'Value' },
            { key: 'open', label: '', render: (it) => <button onClick={() => navigate(`/events`)} className="text-interactive hover:underline">open</button> },
          ]} />
        </Card>

        <Card title="Reformat All Dates" description="Converts every parseable event date to a single chosen format.">
          <div className="flex items-center gap-2 mb-2">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Format</span>
            <select value={dateFormat} onChange={(e) => setDateFormat(e.target.value)} className={inputClass}>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              <option value="DD MM YYYY">DD MM YYYY</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
            </select>
          </label>
            <button className={btnSecondary} disabled={busy}
              onClick={wrap(async () => setDateChanges(await reformatAllDates(dateFormat, { dryRun: true })))}>
              Preview
            </button>
            <button className={btnPrimary} disabled={busy || !dateChanges?.length}
              onClick={wrap(async () => {
                if (!(await modal.confirm(`Apply to ${dateChanges.length} records?`, { title: 'Apply date reformat', okLabel: 'Apply' }))) return;
                await reformatAllDates(dateFormat, { dryRun: false });
                setDateChanges(null);
                await refresh();
              })}>Apply</button>
          </div>
          <ResultList items={dateChanges} columns={[
            { key: 'recordType', label: 'Type' },
            { key: 'before', label: 'Before' },
            { key: 'after', label: 'After' },
          ]} />
        </Card>

        <Card title="Reformat Names" description="Apply a casing rule to a name field across all persons.">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Field</span>
            <select value={nameField} onChange={(e) => setNameField(e.target.value)} className={inputClass}>
              <option value="firstName">First name</option>
              <option value="lastName">Last name</option>
              <option value="nameMiddle">Middle name</option>
            </select>
          </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Mode</span>
            <select value={nameMode} onChange={(e) => setNameMode(e.target.value)} className={inputClass}>
              <option value="TITLE">Title Case</option>
              <option value="UPPER">UPPERCASE</option>
              <option value="LOWER">lowercase</option>
              <option value="TRIM">Trim whitespace</option>
            </select>
          </label>
            <button className={btnSecondary} disabled={busy}
              onClick={wrap(async () => setNameChanges(await reformatNames({ field: nameField, mode: nameMode, dryRun: true })))}>
              Preview
            </button>
            <button className={btnPrimary} disabled={busy || !nameChanges?.length}
              onClick={wrap(async () => {
                if (!(await modal.confirm(`Rewrite ${nameChanges.length} names?`, { title: 'Rewrite names', okLabel: 'Apply' }))) return;
                await reformatNames({ field: nameField, mode: nameMode, dryRun: false });
                setNameChanges(null);
                await refresh();
              })}>Apply</button>
          </div>
          <ResultList items={nameChanges} columns={[
            { key: 'recordName', label: 'Person' },
            { key: 'before', label: 'Before' },
            { key: 'after', label: 'After' },
          ]} />
        </Card>

        <Card title="Remove Empty Entries" description="Persons / families with no name or partner data.">
          <div className="flex items-center gap-2">
            <button className={btnSecondary} disabled={busy} onClick={wrap(async () => setEmpty(await auditEmptyEntries()))}>Scan</button>
            <button className={btnPrimary} disabled={busy || !empty?.length}
              onClick={wrap(async () => {
                if (!(await modal.confirm(`Delete ${empty.length} empty records?`, { title: 'Delete empty records', okLabel: 'Delete', destructive: true }))) return;
                await removeEmptyEntries({ dryRun: false });
                setEmpty(null);
                await refresh();
              })}>Delete all</button>
          </div>
          <ResultList items={empty} columns={[{ key: 'recordType', label: 'Type' }, { key: 'recordName', label: 'Record' }]} />
        </Card>

        <Card title="Family Gender Mismatch" description="Families where the man/woman slot holds a person of the opposite gender.">
          <button className={btnSecondary} disabled={busy} onClick={wrap(async () => setGenderMismatch(await auditFamilyGenderMismatch()))}>Scan</button>
          <ResultList items={genderMismatch} columns={[
            { key: 'familyRecordName', label: 'Family' },
            { key: 'issue', label: 'Issue' },
            { key: 'open', label: '', render: (it) => <button onClick={() => navigate(`/family/${it.familyRecordName}`)} className="text-interactive hover:underline">open</button> },
          ]} />
        </Card>

        {/* The maps can only draw a place that has usable coordinates, and the
            audit that says which ones do not belongs beside the other audits.
            The fix itself is the same reviewed batch lookup the map routes
            open, not a blind write. */}
        <Card
          title="Find Missing Coordinates"
          description="Lists places with no usable latitude/longitude. The lookup that fills them in calls OpenStreetMap's Nominatim service at about one place per second and shows every match for review before it is saved."
        >
          <div className="flex flex-wrap items-center gap-2">
            <button className={btnSecondary} disabled={busy}
              onClick={wrap(async () => setCoordinateCoverage(await scanPlaceCoordinateCoverage()))}>Scan</button>
            <button className={btnPrimary} disabled={busy || !coordinateCoverage?.lookupable}
              onClick={() => setShowBatchPlaceLookup(true)}>Review candidates…</button>
          </div>
          {coordinateCoverage && (
            <div className="mt-3 text-sm">
              <div>{coordinateCoverage.plotted.toLocaleString()} of {coordinateCoverage.total.toLocaleString()} places can be plotted</div>
              {coordinateCoverage.missing > coordinateCoverage.lookupable && (
                <div className="text-muted-foreground">
                  {(coordinateCoverage.missing - coordinateCoverage.lookupable).toLocaleString()} of the missing places have no name to search for — name them in Places first.
                </div>
              )}
            </div>
          )}
          <ResultList items={coordinateCoverage?.missingPlaces} columns={[
            { key: 'label', label: 'Place', render: (it) => it.label || '(unnamed place)' },
            { key: 'recordName', label: 'Record' },
            { key: 'open', label: '', render: (it) => <button onClick={() => navigate(`/places?placeId=${encodeURIComponent(it.recordName)}`)} className="text-interactive hover:underline">open</button> },
          ]} />
        </Card>

        <Card title="Media Size" description="Read-only summary of media records and their declared sizes.">
          <button className={btnSecondary} disabled={busy} onClick={wrap(async () => setMedia(await mediaSizeReport()))}>Compute</button>
          {media && (
            <div className="mt-3 text-sm">
              <div>{media.count.toLocaleString()} media records</div>
              <div className="text-muted-foreground">{(media.totalBytes / 1024 / 1024).toFixed(2)} MB total (recorded sizes)</div>
            </div>
          )}
        </Card>

        <Card title="Optimize Media" description="Downscale oversized photos to 2048px and re-encode as JPEG to reclaim storage. Scan estimates the saving; Apply rewrites the stored images.">
          <div className="flex gap-2">
            <button className={btnSecondary} disabled={busy}
              onClick={wrap(async () => setOptimize(await optimizeMedia({ dryRun: true })))}>Scan</button>
            <button className={btnPrimary} disabled={busy || !optimize?.count}
              onClick={wrap(async () => {
                if (!(await modal.confirm(`Optimize ${optimize.count} image${optimize.count === 1 ? '' : 's'}? This rewrites the stored images.`, { title: 'Optimize media', okLabel: 'Apply', destructive: true }))) return;
                const result = await optimizeMedia({ dryRun: false });
                setOptimize(result);
                setMedia(null);
              })}>Apply</button>
          </div>
          {optimize && (
            <div className="mt-3 text-sm">
              <div>{optimize.count.toLocaleString()} image{optimize.count === 1 ? '' : 's'} can be optimized</div>
              <div className="text-muted-foreground">{(optimize.savedBytes / 1024 / 1024).toFixed(2)} MB reclaimable</div>
            </div>
          )}
        </Card>
      </div>
      {showBatchPlaceLookup && (
        <BatchPlaceLookupSheet
          onClose={() => setShowBatchPlaceLookup(false)}
          onDone={async () => {
            setCoordinateCoverage(await scanPlaceCoordinateCoverage());
            await refresh();
          }}
        />
      )}
    </div>
  );
}

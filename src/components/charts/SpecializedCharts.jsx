import React, { useMemo } from 'react';
import { ChartCanvas } from './ChartCanvas.jsx';
import { ChartEmptyState } from './ChartEmptyState.jsx';
import { PersonNode } from './PersonNode.jsx';
import { ChartConnection } from './ChartConnection.jsx';
import { DEFAULT_THEME } from './theme.js';
import { layoutDescendants } from './layouts/descendantLayout.js';
import { localizeNoName, noNameLabel } from '../../lib/personDisplayName.js';
import { Gender, genderLabel } from '../../models/index.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { eventTypeLabel } from '../../lib/catalogs.js';
import { genogramAnnotations } from '../../lib/chartData/genogramBuilder.js';
import { formatInteger, textDirection } from '../../lib/i18n.js';
import { visibleSlots } from './layouts/compactAncestors.js';
import { mirrorLayout } from './layouts/pathUtils.js';
import { formatCenturyOrdinal } from '../../lib/genealogyMetrics.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { gregorianDateText } from '../../lib/genealogyDate.js';

const NODE_PAD_X = 90;
const ROW_HEIGHT = 86;
const RADIAL_DESCENDANT_SIZE = 800;

function parseYear(value) {
  const match = gregorianDateText(value).match(/(\d{4})/);
  return match ? Number.parseInt(match[1], 10) : null;
}

function shortName(person) {
  if (!person) return '';
  return person.firstName || String(person.fullName || '').split(/\s+/)[0] || noNameLabel();
}

function initialName(person) {
  if (!person) return noNameLabel();
  const parts = String(person.fullName || '').split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return shortName(person);
  return parts.map((part, index) => (index === parts.length - 1 ? part : `${part[0]}.`)).join(' ');
}

function collectAncestors(tree, maxGenerations = 6) {
  const nodes = [];
  const links = [];
  function visit(node, generation, slot, key, parentKey) {
    if (generation >= maxGenerations) return;
    const person = node?.person || null;
    nodes.push({ key, person, generation, slot, placeholder: !person });
    if (parentKey) links.push({ from: parentKey, to: key });
    visit(node?.father || null, generation + 1, slot * 2, `${key}F`, key);
    visit(node?.mother || null, generation + 1, slot * 2 + 1, `${key}M`, key);
  }
  visit(tree, 0, 0, 'root', null);
  return { nodes, links };
}

function collectDescendantPersons(tree, out = [], seen = new Set()) {
  if (!tree?.person || seen.has(tree.person.recordName)) return out;
  seen.add(tree.person.recordName);
  out.push({ ...tree.person, generation: tree.generation || 0 });
  for (const union of tree.unions || []) {
    if (union.partner && !seen.has(union.partner.recordName)) {
      seen.add(union.partner.recordName);
      out.push({ ...union.partner, generation: tree.generation || 0, partner: true });
    }
    for (const child of union.children || []) collectDescendantPersons(child, out, seen);
  }
  return out;
}

function collectDescendantRows(tree) {
  const rows = [];
  const links = [];
  const seen = new Set();

  function addPerson(person, generation, role = 'descendant') {
    if (!person?.recordName) return null;
    if (seen.has(person.recordName)) return rows.find((row) => row.id === person.recordName);
    const row = {
      id: person.recordName,
      person,
      name: person.fullName ? localizeNoName(person.fullName) : noNameLabel(),
      birthYear: parseYear(person.birthDate),
      deathYear: parseYear(person.deathDate),
      generation,
      role,
      unions: [],
    };
    seen.add(person.recordName);
    rows.push(row);
    return row;
  }

  function visit(node, generation = 0) {
    const parent = addPerson(node?.person, generation, generation === 0 ? 'root' : 'descendant');
    if (!parent) return;
    for (const union of node.unions || []) {
      const partner = addPerson(union.partner, generation, 'spouse');
      parent.unions.push({
        familyRecordName: union.familyRecordName,
        partnerId: partner?.id || null,
        marriageYear: parseYear(union.marriageDate || union.family?.marriageDate),
      });
      for (const child of union.children || []) {
        const childRow = addPerson(child.person, generation + 1, 'descendant');
        if (childRow) {
          links.push({
            id: `${union.familyRecordName || parent.id}-${childRow.id}`,
            parentId: parent.id,
            partnerId: partner?.id || null,
            childId: childRow.id,
            childYear: childRow.birthYear,
          });
        }
        visit(child, generation + 1);
      }
    }
  }

  if (tree) visit(tree);
  rows.sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.generation - b.generation || a.name.localeCompare(b.name));
  return { rows, links };
}

function polarPoint(cx, cy, radius, angle) {
  return {
    x: cx + Math.cos(angle) * radius,
    y: cy + Math.sin(angle) * radius,
  };
}

function polarPath(source, target, cx, cy) {
  const sr = source.radius || 0;
  const tr = target.radius || 0;
  const mid = (sr + tr) / 2;
  const s = polarPoint(cx, cy, sr, source.angle);
  const t = polarPoint(cx, cy, tr, target.angle);
  const c1 = polarPoint(cx, cy, mid, source.angle);
  const c2 = polarPoint(cx, cy, mid, target.angle);
  return `M ${s.x} ${s.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${t.x} ${t.y}`;
}

function buildRadialDescendantLayout(tree) {
  const cx = RADIAL_DESCENDANT_SIZE / 2;
  const cy = RADIAL_DESCENDANT_SIZE / 2;
  const nodes = [];
  const links = [];
  const unionCandidates = (tree?.unions || []).filter((union) => Array.isArray(union.children) && union.children.length);
  const selectedUnions = unionCandidates.length
    ? unionCandidates
    : (tree?.unions || []);
  const partners = selectedUnions.map((union) => union.partner).filter(Boolean);
  const rootNames = [tree?.person, ...partners]
    .map((person) => person?.fullName)
    .filter(Boolean);
  const rootChildren = selectedUnions.flatMap((union) => union.children || []);
  const rootYears = [tree?.person, ...partners]
    .map((person) => parseYear(person?.birthDate))
    .filter(Number.isFinite);
  const childPeople = rootChildren.flatMap((child) => collectDescendantPersons(child));
  const years = childPeople
    .map((person) => parseYear(person.birthDate))
    .filter(Number.isFinite);
  const minYear = rootYears.length
    ? Math.min(...rootYears)
    : years.length
      ? Math.min(...years)
      : 1900;
  const maxYear = years.length ? Math.max(...years) : minYear + 10;
  const yearScale = Math.min(4.2, 330 / Math.max(1, maxYear - minYear));
  let leafIndex = 0;

  function childNodes(node) {
    return (node?.unions || []).flatMap((union) => union.children || []);
  }

  function measure(node, depth = 1, parentId = 'couple-root') {
    if (!node?.person) return null;
    const children = childNodes(node).map((child) => measure(child, depth + 1, node)).filter(Boolean);
    const birthYear = parseYear(node.person.birthDate);
    const leafCount = children.length ? children.reduce((sum, child) => sum + child.leafCount, 0) : 1;
    const angleSlot = children.length
      ? children.reduce((sum, child) => sum + child.angleSlot * child.leafCount, 0) / leafCount
      : leafIndex++;
    const item = {
      id: node.person.recordName,
      person: node.person,
      depth,
      parentId: typeof parentId === 'string' ? parentId : parentId?.person?.recordName || 'couple-root',
      birthYear,
      radius: birthYear != null
        ? Math.max(28, (birthYear - minYear) * yearScale)
        : depth * 72,
      angleSlot,
      leafCount,
      children,
    };
    nodes.push(item);
    return item;
  }

  const root = {
    id: 'couple-root',
    depth: 0,
    radius: 0,
    angleSlot: 0,
    leafCount: 1,
    x: cx,
    y: cy,
  };
  rootChildren.forEach((child) => measure(child, 1, root.id));
  const slots = Math.max(1, leafIndex);
  for (const node of nodes) {
    node.angle = -Math.PI / 2 + (node.angleSlot / slots) * Math.PI * 2;
    const point = polarPoint(cx, cy, node.radius, node.angle);
    node.x = point.x;
    node.y = point.y;
  }
  root.angle = nodes.length
    ? nodes.reduce((sum, node) => sum + node.angle, 0) / nodes.length
    : -Math.PI / 2;
  const byId = new Map([[root.id, root], ...nodes.map((node) => [node.id, node])]);
  for (const node of nodes) {
    if (!node.parentId) continue;
    const parent = byId.get(node.parentId);
    if (parent) links.push({ source: parent, target: node, d: polarPath(parent, node, cx, cy) });
  }
  const decades = [];
  const firstDecade = Math.ceil((minYear + 1) / 10) * 10;
  const lastDecade = Math.ceil(maxYear / 10) * 10;
  for (let year = firstDecade; year <= lastDecade; year += 10) {
    decades.push({ year, radius: Math.max(0, (year - minYear) * yearScale) });
  }
  return { nodes, links, decades, cx, cy, minYear, root, rootNames };
}

export function RadialDescendantTimelineChart({ tree, onPersonClick, theme = DEFAULT_THEME, page, overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const { t } = useTranslation();
  const layout = useMemo(() => buildRadialDescendantLayout(tree), [tree]);
  const rootLabel = layout.rootNames.length > 2
    ? t('chartText.andFamily', { name: layout.rootNames[0] })
    : layout.rootNames.join(' · ') || noNameLabel();

  if (!tree) return <ChartEmptyState theme={theme} />;

  return (
    <ChartCanvas ref={chartCanvasRef} theme={theme} page={page} overlays={overlays} onOverlaysChange={onOverlaysChange} {...overlayProps}>
      <g transform="translate(20,20)">
        {layout.decades.map((decade) => (
          <g key={decade.year}>
            <circle cx={layout.cx} cy={layout.cy} r={decade.radius} fill="none" stroke={theme.connector} strokeOpacity={0.45} strokeWidth={0.6} />
            <text x={layout.cx - 10} y={layout.cy - decade.radius + 3} textAnchor="end" fill={theme.textMuted} fontSize={9} fontFamily={theme.fontFamily}>{decade.year}</text>
          </g>
        ))}
        {layout.links.map((link) => (
          <ChartConnection key={`${link.source.id}-${link.target.id}`} id={`radial-${link.source.id}-${link.target.id}`} d={link.d} theme={theme} color={theme.connector} width={1.5} />
        ))}
        <text x={layout.cx} y={layout.cy + 4} textAnchor="middle" fill={theme.text} fontSize={13} fontWeight={600} fontFamily={theme.fontFamily}>
          {rootLabel}
        </text>
        {layout.nodes.map((node) => {
          const override = colorForPerson?.(node.person);
          const degrees = (node.angle * 180) / Math.PI;
          const labelFlip = Math.cos(node.angle) < 0;
          return (
            <g key={node.person.recordName} transform={`translate(${node.x},${node.y})`} onClick={() => onPersonClick?.(node.person)} style={{ cursor: 'pointer' }}>
              <circle r={4.5} fill={override?.fill || (theme.gender[node.person?.gender ?? 2] || theme.gender[2]).fill} stroke={override?.stroke || (theme.gender[node.person?.gender ?? 2] || theme.gender[2]).stroke} strokeWidth={1.5} />
              {node.depth > 0 && (
                <g transform={`rotate(${degrees}) translate(8,0) ${labelFlip ? 'rotate(180)' : ''}`}>
                  <text fill={theme.text} fontSize={11} fontFamily={theme.fontFamily} direction="ltr" dominantBaseline="middle" textAnchor={labelFlip ? 'end' : 'start'}>
                  {shortName(node.person)}
                  </text>
                </g>
              )}
              <title>{[localizeNoName(node.person.fullName), node.birthYear].filter(Boolean).join(' · ')}</title>
            </g>
          );
        })}
      </g>
    </ChartCanvas>
  );
}

export function LifespanDescendantChart({ tree, onPersonClick, theme = DEFAULT_THEME, page, overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const { t } = useTranslation();
  const layout = useMemo(() => {
    const { rows, links } = collectDescendantRows(tree);
    const currentYear = new Date().getFullYear();
    const years = rows.flatMap((row) => [row.birthYear, row.deathYear, ...row.unions.map((union) => union.marriageYear)]).filter(Number.isFinite);
    const minYear = years.length ? Math.floor(Math.min(...years) / 10) * 10 : currentYear - 100;
    const maxYear = years.length ? Math.ceil(Math.max(...years, currentYear) / 10) * 10 : currentYear;
    const rowIndex = new Map(rows.map((row, index) => [row.id, index]));
    return { rows, links, rowIndex, currentYear, minYear, maxYear };
  }, [tree]);

  if (!tree) return <ChartEmptyState theme={theme} />;

  const x0 = 55;
  const width = 1400;
  const rowGap = 18;
  const top = 178;
  const scale = (year) => x0 + ((year - layout.minYear) / Math.max(1, layout.maxYear - layout.minYear)) * width;
  const rowY = (index) => top + index * rowGap;
  const decades = [];
  for (let year = Math.ceil(layout.minYear / 10) * 10; year <= layout.maxYear; year += 10) decades.push(year);
  const title = t('chartText.descendantsOf', { name: localizeNoName(tree.person?.fullName) });
  const chartHeight = top + layout.rows.length * rowGap + 82;

  return (
    <ChartCanvas ref={chartCanvasRef} theme={theme} page={page} overlays={overlays} onOverlaysChange={onOverlaysChange} {...overlayProps}>
      <g transform="translate(34,18)">
        <text x={x0 + width / 2} y={72} textAnchor="middle" fill={theme.text} fontSize={30} fontFamily={theme.fontFamily} fontWeight={600}>{title}</text>
        <text x={x0 + width / 2} y={116} textAnchor="middle" fill={theme.textMuted} fontSize={16} fontFamily={theme.fontFamily}>{t('chartText.lifespanNote')}</text>
        {layout.rows.flatMap((row) => row.unions.map((union) => {
          const partnerIndex = layout.rowIndex.get(union.partnerId);
          const rowIndex = layout.rowIndex.get(row.id);
          if (partnerIndex == null || rowIndex == null) return null;
          const partner = layout.rows[partnerIndex];
          const y1 = rowY(rowIndex);
          const y2 = rowY(partnerIndex);
          const start = union.marriageYear || Math.max(row.birthYear || layout.minYear, partner.birthYear || layout.minYear);
          const end = Math.min(row.deathYear || layout.maxYear, partner.deathYear || layout.maxYear, layout.maxYear);
          return (
            <rect
              key={`${row.id}-${union.partnerId}-${union.familyRecordName}`}
              x={scale(start)}
              y={Math.min(y1, y2) - 6}
              width={Math.max(4, scale(end) - scale(start))}
              height={Math.abs(y2 - y1) + 12}
              fill={theme.connector}
              opacity={0.28}
            />
          );
        }))}
        {decades.map((year) => (
          <g key={year}>
            <line x1={scale(year)} y1={top - 22} x2={scale(year)} y2={chartHeight - 48} stroke={theme.connector} strokeWidth={1} opacity={0.3} />
            <text x={scale(year)} y={chartHeight - 12} textAnchor="middle" fill={theme.textMuted} fontSize={16} fontFamily={theme.fontFamily}>{year}</text>
          </g>
        ))}
        {layout.links.map((link) => {
          const parentIndex = layout.rowIndex.get(link.parentId);
          const partnerIndex = layout.rowIndex.get(link.partnerId);
          const childIndex = layout.rowIndex.get(link.childId);
          if (parentIndex == null || childIndex == null || link.childYear == null) return null;
          const parent = layout.rows[parentIndex];
          const partner = layout.rows[partnerIndex];
          const motherIndex = parent?.person?.gender === 1
            ? parentIndex
            : partner?.person?.gender === 1
              ? partnerIndex
              : parentIndex;
          const birthX = scale(link.childYear);
          return (
            <path
              key={link.id}
              d={`M ${birthX} ${rowY(motherIndex)} V ${rowY(childIndex)}`}
              fill="none"
              stroke={theme.connector}
              strokeWidth={1}
              opacity={0.75}
            />
          );
        })}
        {layout.rows.map((row, index) => {
          const y = rowY(index);
          const start = row.birthYear;
          const end = row.deathYear || Math.min(layout.maxYear, layout.currentYear);
          const colors = theme.gender[row.person?.gender ?? 2] || theme.gender[2];
          const override = colorForPerson?.(row.person);
          return (
            <g key={row.id} onClick={() => onPersonClick?.(row.person)} style={{ cursor: row.person ? 'pointer' : 'default' }}>
              {start != null && (
                <line
                  x1={scale(start)}
                  y1={y}
                  x2={scale(end)}
                  y2={y}
                  stroke={override?.fill || colors.fill}
                  strokeWidth={14}
                  strokeLinecap="butt"
                />
              )}
              <text x={start != null ? scale(start) + 3 : x0} y={y + 4} fill={theme.text} fontSize={11} direction="ltr" fontFamily={theme.fontFamily}>{initialName(row.person)}</text>
            </g>
          );
        })}
      </g>
    </ChartCanvas>
  );
}

export function CircularAncestorChart({ tree, generations = 5, onPersonClick, theme = DEFAULT_THEME, compact = false, mirrored = false, page, overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const layout = useMemo(() => {
    const lattice = collectAncestors(tree, generations);
    const nodes = compact ? visibleSlots(lattice.nodes.map((node) => ({ ...node, gen: node.generation }))) : lattice.nodes;
    const { links } = lattice;
    const cx = 720;
    const cy = 480;
    // Size the rings so the outermost generation's nodes don't touch each other.
    const outerSlots = Math.pow(2, Math.max(1, generations - 1));
    const requiredOuter = (theme.nodeWidth + 20) / (2 * Math.sin(Math.PI / outerSlots));
    const radiusStep = Math.max(140, requiredOuter / Math.max(1, generations - 1));
    const positioned = new Map();
    for (const node of nodes) {
      if (node.generation === 0) {
        positioned.set(node.key, {
          ...node,
          x: cx - theme.nodeWidth / 2,
          y: cy - theme.nodeHeight / 2,
          angle: 0,
          radius: 0,
        });
        continue;
      }
      // Full 360° split so father's line fills the top half and mother's fills
      // the bottom half: slot 0 at 12 o'clock, slots advance clockwise.
      const slots = 2 ** node.generation;
      const sliceArc = (Math.PI * 2) / slots;
      const slot = mirrored ? slots / 2 - 1 - node.slot : node.slot;
      const angle = -Math.PI + (slot + 0.5) * sliceArc;
      const radius = node.generation * radiusStep;
      positioned.set(node.key, {
        ...node,
        angle,
        radius,
        x: cx + Math.cos(angle) * radius - theme.nodeWidth / 2,
        y: cy + Math.sin(angle) * radius - theme.nodeHeight / 2,
      });
    }
    const positionedLinks = links
      .map((link) => ({ from: positioned.get(link.from), to: positioned.get(link.to) }))
      .filter((link) => link.from && link.to);
    return { nodes: [...positioned.values()], links: positionedLinks, cx, cy };
  }, [tree, generations, theme, compact, mirrored]);

  if (!tree) return <ChartEmptyState theme={theme} />;
  return (
    <ChartCanvas
      ref={chartCanvasRef}
      theme={theme}
      page={page}
      overlays={overlays}
      onOverlaysChange={onOverlaysChange}
      {...overlayProps}
    >
      {layout.links.map((link, i) => (
        <ChartConnection
          key={i}
          id={`circular-${i}`}
          d={`M ${link.from.x + theme.nodeWidth / 2} ${link.from.y + theme.nodeHeight / 2} L ${link.to.x + theme.nodeWidth / 2} ${link.to.y + theme.nodeHeight / 2}`}
          theme={theme}
        />
      ))}
      {layout.nodes.map((node) => (
        <PersonNode key={node.key} x={node.x} y={node.y} person={node.person} placeholder={node.placeholder} theme={theme} onClick={onPersonClick} colorOverride={colorForPerson?.(node.person)} />
      ))}
    </ChartCanvas>
  );
}

function genderBucketLabel(value) {
  const gender = { Male: Gender.Male, Female: Gender.Female, Intersex: Gender.Intersex }[value];
  return genderLabel(gender ?? Gender.UnknownGender);
}

export function DistributionChart({ distributionData, distributionType, theme = DEFAULT_THEME, page, overlays, onOverlaysChange, chartCanvasRef, ...overlayProps }) {
  // Single source of truth: the active distribution type is chosen in the chart
  // options panel and threaded through `distributionType` / the builder's
  // `distributionData.config`. The legacy 6-item sidebar has been removed so it
  // can no longer fight the selector. We render a count-based bar/line graph
  // (driven by `config.graphType`), optionally as relative percentages
  // (`config.relativeValues`).
  const config = distributionData?.config || {};
  const activeType = config.distributionType || distributionType || 'gender';
  const relative = Boolean(config.relativeValues);
  const graphType = config.graphType === 'line' ? 'line' : 'bar';
  const { t, localization } = useTranslation();
  const title = t(`chartOptions.distribution.${activeType}`);
  // The builder names its buckets in English.
  const nameOf = (value) => {
    if (activeType === 'gender') return genderBucketLabel(value);
    if (value === 'Unknown') return t('chartText.unknownGroup');
    const century = /Century$/.test(activeType) && Number.parseInt(value, 10);
    return century ? t('statistics.centuryLabel', { century: formatCenturyOrdinal(century, localization) }) : value;
  };

  const items = useMemo(() => {
    const source = Array.isArray(distributionData?.items) ? distributionData.items : [];
    return source
      .map((item) => ({
        value: item.label,
        count: item.count,
        fraction: item.fraction,
      }))
      .sort((a, b) => b.count - a.count || String(a.value).localeCompare(String(b.value)))
      .slice(0, 16);
  }, [distributionData]);

  const total = distributionData?.total || items.reduce((sum, item) => sum + item.count, 0) || 1;
  const valueFor = (item) => (relative ? (item.fraction ?? item.count / total) : item.count);
  const maxValue = items.length ? Math.max(...items.map(valueFor)) : 1;

  // Narrower on a phone, where the full width would shrink the text to
  // nothing. Drawings placed on the chart keep the width they were placed on.
  const narrow = useIsMobile() && !overlays?.length;
  const chartWidth = narrow ? Math.max(320, items.length * 44) : 1040;
  const chartHeight = narrow ? 320 : 520;
  const axisX = 70;
  const plotTop = 120;
  const plotBottom = plotTop + chartHeight;
  const plotLeft = axisX + 30;
  const plotRight = chartWidth + 40;
  const plotWidth = plotRight - plotLeft;
  const valueToY = (value) => plotBottom - (value / Math.max(maxValue, relative ? 0.0001 : 1)) * (plotBottom - plotTop);
  const slot = items.length ? plotWidth / items.length : 0;
  const barWidth = Math.min(48, Math.max(10, slot * 0.6));

  const ticks = [];
  const tickCount = 5;
  for (let i = 0; i <= tickCount; i += 1) ticks.push((maxValue * i) / tickCount);
  const formatValue = (value) => (relative ? `${Math.round(value * 100)}%` : formatInteger(Math.round(value), localization));

  const linePoints = items
    .map((item, i) => `${plotLeft + slot * (i + 0.5)},${valueToY(valueFor(item))}`)
    .join(' ');

  return (
    <ChartCanvas
      ref={chartCanvasRef}
      theme={theme}
      page={page}
      overlays={overlays}
      onOverlaysChange={onOverlaysChange}
      {...overlayProps}
    >
      <g>
        <text x={plotLeft + plotWidth / 2} y={56} textAnchor="middle" fill={theme.text} fontSize={24} fontWeight={700} fontFamily={theme.fontFamily}>{title}</text>
        <text x={plotLeft + plotWidth / 2} y={80} textAnchor="middle" fill={theme.textMuted} fontSize={12} fontFamily={theme.fontFamily}>
          {t('chartText.people', { count: total, formatted: formatInteger(total, localization) })}
          {config.fromYear != null || config.toYear != null ? ` · ${config.fromYear ?? '…'}–${config.toYear ?? '…'}` : ''}
        </text>

        {ticks.map((tick, i) => (
          <g key={i}>
            <line x1={plotLeft} y1={valueToY(tick)} x2={plotRight} y2={valueToY(tick)} stroke={theme.connector} strokeWidth={0.5} opacity={0.4} />
            <text x={axisX} y={valueToY(tick) + 4} textAnchor="end" fill={theme.textMuted} fontSize={11} fontFamily={theme.fontFamily}>{formatValue(tick)}</text>
          </g>
        ))}

        {graphType === 'bar' && items.map((item, i) => {
          const cx = plotLeft + slot * (i + 0.5);
          const yTop = valueToY(valueFor(item));
          return (
            <g key={item.value}>
              <rect
                x={cx - barWidth / 2}
                y={yTop}
                width={barWidth}
                height={Math.max(2, plotBottom - yTop)}
                rx={3}
                fill={theme.gender[Gender.Male].stroke}
                opacity={0.9}
              />
              {config.showValueLabels !== false && (
                <text x={cx} y={yTop - 4} textAnchor="middle" fill={theme.text} fontSize={10} fontFamily={theme.fontFamily}>{formatValue(valueFor(item))}</text>
              )}
            </g>
          );
        })}

        {graphType === 'line' && items.length > 0 && (
          <>
            <polyline points={linePoints} fill="none" stroke={theme.gender[Gender.Male].stroke} strokeWidth={2.4} />
            {items.map((item, i) => {
              const cx = plotLeft + slot * (i + 0.5);
              const cy = valueToY(valueFor(item));
              return (
                <g key={item.value}>
                  <circle cx={cx} cy={cy} r={4} fill={theme.gender[Gender.Male].stroke} />
                  {config.showValueLabels !== false && (
                    <text x={cx} y={cy - 8} textAnchor="middle" fill={theme.text} fontSize={10} fontFamily={theme.fontFamily}>{formatValue(valueFor(item))}</text>
                  )}
                </g>
              );
            })}
          </>
        )}

        {items.map((item, i) => {
          const cx = plotLeft + slot * (i + 0.5);
          return (
            <text
              key={`label-${item.value}`}
              x={cx}
              y={plotBottom + 18}
              textAnchor="middle"
              fill={theme.text}
              fontSize={11}
              fontFamily={theme.fontFamily}
              transform={`rotate(-35 ${cx} ${plotBottom + 18})`}
            >
              {nameOf(item.value)}
            </text>
          );
        })}

        {items.length === 0 && (
          <text x={plotLeft + plotWidth / 2} y={plotTop + chartHeight / 2} textAnchor="middle" fill={theme.textMuted} fontSize={14} fontFamily={theme.fontFamily}>
            {t('chartText.noData')}
          </text>
        )}
      </g>
    </ChartCanvas>
  );
}

export function TimelineChart({ ancestorTree, descendantTree, timelineData, theme = DEFAULT_THEME, page, overlays, onOverlaysChange, chartCanvasRef, ...overlayProps }) {
  const { t } = useTranslation();
  // When the caller supplies `timelineData` (from `buildTimelineData` in
  // src/lib/chartData/timelineBuilder.js) we render the full record-backed
  // timeline including per-row PersonEvent/FamilyEvent markers, honoring the
  // builder's grouping mode and marker mode. Otherwise we fall back to the
  // legacy tree-scan path that derives rows from birth/death years only.
  const hasBuilderRows = Array.isArray(timelineData?.rows) && timelineData.rows.length > 0;
  const config = timelineData?.config || {};
  const grouping = config.grouping && config.grouping !== 'none' ? config.grouping : null;
  // marker mode: 'event' draws each event as a vertical tick (line); otherwise
  // events render as dots. The lifespan bar is always drawn.
  const markerStyle = config.markerMode === 'event' ? 'line' : 'dot';

  const rows = useMemo(() => {
    if (hasBuilderRows) {
      return timelineData.rows
        .map((row) => ({
          key: row.id,
          name: row.name,
          birth: row.birthYear ?? null,
          death: row.deathYear ?? null,
          events: Array.isArray(row.events) ? row.events : [],
          group: row.group ?? 'all',
          gender: null,
        }))
        .filter((row) => row.birth != null || row.death != null || row.events.length > 0)
        .sort((a, b) => (a.birth ?? 9999) - (b.birth ?? 9999))
        .slice(0, 120);
    }
    const map = new Map();
    for (const node of collectAncestors(ancestorTree, 6).nodes) if (node.person) map.set(node.person.recordName, node.person);
    for (const person of collectDescendantPersons(descendantTree)) map.set(person.recordName, person);
    return [...map.values()]
      .map((person) => ({
        key: person.recordName,
        name: person.fullName,
        birth: parseYear(person.birthDate),
        death: parseYear(person.deathDate),
        events: [],
        group: 'all',
        gender: person.gender ?? 0,
      }))
      .filter((row) => row.birth || row.death)
      .sort((a, b) => (a.birth || 9999) - (b.birth || 9999))
      .slice(0, 80);
  }, [ancestorTree, descendantTree, timelineData, hasBuilderRows]);

  // Build a flat render list. When grouping is active we interleave a header
  // entry before each group's rows so the timeline visibly clusters by the
  // selected grouping mode (last name / gender / birth place / etc.).
  const renderItems = useMemo(() => {
    if (!grouping) return rows.map((row) => ({ type: 'row', row }));
    const byGroup = new Map();
    for (const row of rows) {
      const key = row.group && row.group !== 'Unknown' ? row.group : t('chartText.unknownGroup');
      if (!byGroup.has(key)) byGroup.set(key, []);
      byGroup.get(key).push(row);
    }
    const items = [];
    for (const [key, groupRows] of [...byGroup.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])))) {
      items.push({ type: 'header', label: key });
      for (const row of groupRows) items.push({ type: 'row', row });
    }
    return items;
  }, [rows, grouping, t]);

  const currentYear = new Date().getFullYear();
  const allYears = rows.flatMap((row) => [row.birth, row.death, ...row.events.map((e) => e.year)]).filter((y) => Number.isFinite(y));
  const min = allYears.length ? Math.min(...allYears) : currentYear;
  const max = allYears.length ? Math.max(...allYears) : min + 1;
  const scale = (year) => 220 + ((year - min) / Math.max(1, max - min)) * 760;
  return (
    <ChartCanvas
      ref={chartCanvasRef}
      theme={theme}
      page={page}
      overlays={overlays}
      onOverlaysChange={onOverlaysChange}
      {...overlayProps}
    >
      <g transform="translate(30,90)">
        <text x={190} y={-28} fill={theme.textMuted} fontSize={12} fontFamily={theme.fontFamily}>{min} – {max}{grouping ? ` · ${t(`chartOptions.timelineGrouping.${grouping}`)}` : ''}</text>
        {renderItems.map((item, index) => {
          const y = index * 30;
          if (item.type === 'header') {
            return (
              <g key={`header-${item.label}-${index}`} transform={`translate(0,${y})`}>
                <line x1={0} y1={6} x2={980} y2={6} stroke={theme.connector} strokeWidth={0.5} opacity={0.5} />
                <text x={0} y={20} fill={theme.text} fontSize={12} fontWeight={700} fontFamily={theme.fontFamily}>{item.label}</text>
              </g>
            );
          }
          const row = item.row;
          const start = row.birth || row.death;
          const end = row.death || Math.min(max, currentYear);
          const strokeColor = row.gender != null ? (theme.gender[row.gender]?.stroke || theme.connector) : theme.connector;
          return (
            <g key={row.key} transform={`translate(0,${y})`}>
              <text x={grouping ? 14 : 0} y={17} fill={theme.text} fontSize={12} fontFamily={theme.fontFamily}>{row.name}</text>
              {start != null && (
                <>
                  <line x1={scale(start)} y1={12} x2={scale(end)} y2={12} stroke={strokeColor} strokeWidth={8} strokeLinecap="round" />
                  <text x={scale(end) + 8} y={16} fill={theme.textMuted} fontSize={11} fontFamily={theme.fontFamily}>{start}{row.death ? ` – ${row.death}` : ''}</text>
                </>
              )}
              {row.events.map((event) => {
                if (event.year == null) return null;
                const x = scale(event.year);
                if (markerStyle === 'line') {
                  return (
                    <line key={event.id} x1={x} y1={3} x2={x} y2={21} stroke={theme.text} strokeWidth={2}>
                      <title>{[eventTypeLabel(event.type), event.year, event.placeName].filter(Boolean).join(' · ')}</title>
                    </line>
                  );
                }
                return (
                  <circle key={event.id} cx={x} cy={12} r={4} fill={theme.connector} stroke={theme.background || '#fff'} strokeWidth={1.5}>
                    <title>{[eventTypeLabel(event.type), event.year, event.placeName].filter(Boolean).join(' · ')}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}
      </g>
    </ChartCanvas>
  );
}

// Role → ring distance multiplier. The root sits at the centre; immediate
// family forms an inner ring and associates push out to an outer ring so the
// social neighbourhood reads at a glance.
const SOCIOGRAM_ROLE_RING = {
  root: 0,
  partner: 1,
  parent: 1,
  child: 1,
  grandparent: 1.9,
  associate: 2,
};

/** Associates are not family; their lines and marks are set apart. */
const ASSOCIATE_COLOR = '#d08c60';

export function SociogramChart({ sociogramData, onPersonClick, theme = DEFAULT_THEME, page, overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const { t } = useTranslation();
  const spacing = Number.isFinite(sociogramData?.config?.associatedPersonsSpacing)
    ? sociogramData.config.associatedPersonsSpacing
    : 80;

  const layout = useMemo(() => {
    const nodes = Array.isArray(sociogramData?.nodes) ? sociogramData.nodes : [];
    const edges = Array.isArray(sociogramData?.edges) ? sociogramData.edges : [];
    const cx = 520;
    const cy = 420;
    const ringStep = Math.max(110, spacing * 1.6);
    const byRing = new Map();
    for (const node of nodes) {
      const ring = SOCIOGRAM_ROLE_RING[node.role] ?? 1.5;
      if (!byRing.has(ring)) byRing.set(ring, []);
      byRing.get(ring).push(node);
    }
    const positioned = new Map();
    for (const [ring, ringNodes] of byRing.entries()) {
      if (ring === 0) {
        for (const node of ringNodes) positioned.set(node.id, { ...node, x: cx, y: cy });
        continue;
      }
      const radius = ring * ringStep;
      ringNodes.forEach((node, index) => {
        const angle = -Math.PI / 2 + (index / ringNodes.length) * Math.PI * 2;
        positioned.set(node.id, {
          ...node,
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
        });
      });
    }
    const positionedEdges = edges
      .map((edge) => ({ ...edge, from: positioned.get(edge.fromId), to: positioned.get(edge.toId) }))
      .filter((edge) => edge.from && edge.to);
    return { nodes: [...positioned.values()], edges: positionedEdges, cx, cy };
  }, [sociogramData, spacing]);

  if (!sociogramData || layout.nodes.length === 0) {
    return <ChartEmptyState theme={theme}>{t('chartText.noConnections')}</ChartEmptyState>;
  }

  return (
    <ChartCanvas
      ref={chartCanvasRef}
      theme={theme}
      page={page}
      overlays={overlays}
      onOverlaysChange={onOverlaysChange}
      {...overlayProps}
    >
      <g>
        {layout.edges.map((edge, index) => (
          <ChartConnection
            key={`${edge.fromId}-${edge.toId}-${index}`}
            id={`sociogram-${edge.fromId}-${edge.toId}-${index}`}
            d={`M ${edge.from.x} ${edge.from.y} L ${edge.to.x} ${edge.to.y}`}
            theme={theme}
            color={edge.kind === 'associate' ? ASSOCIATE_COLOR : theme.connector}
            width={edge.kind === 'associate' ? 2 : 1.6}
            dashArray={edge.kind === 'associate' ? '6 4' : 'none'}
            opacity={0.8}
          />
        ))}
        {layout.nodes.map((node) => {
          const override = colorForPerson?.({ recordName: node.id, gender: node.gender });
          const fill = override?.fill || (theme.gender[node.gender] || theme.gender[Gender.UnknownGender]).stroke;
          const isRoot = node.role === 'root';
          const r = isRoot ? 16 : 11;
          // Keeps the lines from running through the words.
          const halo = { stroke: theme.background, strokeWidth: 5, strokeLinejoin: 'round', paintOrder: 'stroke' };
          return (
            <g key={node.id} transform={`translate(${node.x},${node.y})`} onClick={() => onPersonClick?.({ recordName: node.id })} style={{ cursor: 'pointer' }}>
              <circle r={r} fill={fill} stroke={theme.background} strokeWidth={2} />
              <text x={0} y={r + 14} textAnchor="middle" {...halo} fill={theme.text} fontSize={11} fontFamily={theme.fontFamily}>{localizeNoName(node.name)}</text>
              <text x={0} y={r + 27} textAnchor="middle" {...halo} fill={theme.textMuted} fontSize={10} fontFamily={theme.fontFamily}>{t(`chartText.role.${node.role}`)}</text>
            </g>
          );
        })}
      </g>
    </ChartCanvas>
  );
}

const ANNOTATION_WIDTH = 124;
const ANNOTATION_HEIGHT = 40;

function shorten(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function GenogramChart({ tree, genogramData, options, onPersonClick, theme = DEFAULT_THEME, roomy = false, mirrored = false, page, sociogram = false, overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const below = options?.eventPosition === 'below';
  const layout = useMemo(() => {
    // `roomy` keeps the notes off the neighbouring box.
    const room = !roomy ? {} : below ? { belowRoom: ANNOTATION_HEIGHT } : { sideRoom: ANNOTATION_WIDTH };
    const plain = layoutDescendants(tree, theme, room);
    return mirrored && plain.nodes.length ? mirrorLayout(plain, theme) : plain;
  }, [tree, theme, roomy, below, mirrored]);
  // Index builder-output nodes by person record name so we can annotate each
  // layout node with its event/fact counts without reshaping the layout.
  const builderByPersonId = useMemo(() => {
    const map = new Map();
    if (Array.isArray(genogramData?.nodes)) {
      for (const node of genogramData.nodes) if (node?.id) map.set(node.id, node);
    }
    return map;
  }, [genogramData]);
  if (!tree) return <ChartEmptyState theme={theme} />;
  return (
    <ChartCanvas
      ref={chartCanvasRef}
      theme={theme}
      page={page}
      overlays={overlays}
      onOverlaysChange={onOverlaysChange}
      {...overlayProps}
    >
      <g transform="translate(40,80)">
        {layout.links.map((link, index) => (
          <ChartConnection key={index} id={`genogram-${index}`} d={link.d} theme={theme} color={sociogram ? ASSOCIATE_COLOR : theme.connector} width={sociogram ? 2.4 : theme.connectorWidth} dashArray={sociogram ? '6 4' : 'none'} />
        ))}
        {layout.nodes.map((node, index) => {
          const builderNode = node.person?.recordName ? builderByPersonId.get(node.person.recordName) : null;
          const annotations = genogramAnnotations(builderNode);
          // Mirrored charts have the notes on the left, so lines end at the box.
          const alignEnd = mirrored;
          const annotationWidth = below ? theme.nodeWidth : ANNOTATION_WIDTH;
          const annotationX = below ? node.x : mirrored ? node.x - ANNOTATION_WIDTH - 4 : node.x + theme.nodeWidth + 4;
          const annotationY = below ? node.y + theme.nodeHeight + 8 : node.y;
          return (
            <g key={`${node.id}-${index}`}>
              <PersonNode x={node.x} y={node.y} person={node.person} placeholder={node.placeholder} theme={theme} onClick={onPersonClick} colorOverride={colorForPerson?.(node.person)} />
              {sociogram && !node.placeholder && (
                <circle cx={node.x + theme.nodeWidth - 14} cy={node.y + 14} r={5} fill={ASSOCIATE_COLOR} />
              )}
              {!node.placeholder && annotations.length > 0 && (
                <g transform={`translate(${annotationX},${annotationY})`}>
                  {roomy && !below ? <rect width={annotationWidth} height={theme.nodeHeight} fill={page?.backgroundColor && !page.backgroundColor.includes('(') ? page.backgroundColor : theme.background} /> : null}
                  {options?.eventBackground === 'filled' && (
                    <rect width={annotationWidth} height={annotations.length * 15 + 8} rx={5} fill={theme.connector} opacity={0.16} />
                  )}
                  {annotations.map((annotation, annotationIndex) => (
                    <text key={`${annotation}-${annotationIndex}`} x={alignEnd ? annotationWidth - 5 : 5} y={14 + annotationIndex * 15} textAnchor={alignEnd === (textDirection(annotation) === 'rtl') ? 'start' : 'end'} direction={textDirection(annotation)} fontSize={11} fontFamily={theme.fontFamily} fill={theme.text}>
                      {shorten(annotation, below ? 32 : 20)}
                    </text>
                  ))}
                </g>
              )}
            </g>
          );
        })}
      </g>
    </ChartCanvas>
  );
}

export function FractalAncestorChart({ tree, generations = 5, onPersonClick, theme = DEFAULT_THEME, page, variant = 'fractal', overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const layout = useMemo(() => {
    return layoutFractalAncestors(tree, generations, theme, variant);
  }, [tree, generations, theme, variant]);
  if (!tree) return <ChartEmptyState theme={theme} />;
  return (
    <ChartCanvas
      ref={chartCanvasRef}
      theme={theme}
      page={page}
      overlays={overlays}
      onOverlaysChange={onOverlaysChange}
      {...overlayProps}
    >
      {layout.links.map((link, index) => (
        <ChartConnection key={index} id={`fractal-${variant}-${index}`} d={link.d} theme={theme} />
      ))}
      {layout.nodes.map((node) => (
        <PersonNode key={node.key} x={node.x} y={node.y} person={node.person} placeholder={node.placeholder} theme={theme} onClick={onPersonClick} colorOverride={colorForPerson?.(node.person)} />
      ))}
    </ChartCanvas>
  );
}

export function layoutFractalAncestors(tree, generations = 5, theme = DEFAULT_THEME, variant = 'fractal') {
  const nodes = [];
  const links = [];
  const nodeGapX = variant === 'square' ? 26 : 34;
  const nodeGapY = variant === 'h-tree' ? 30 : variant === 'square' ? 24 : 36;
  const rowStep = theme.nodeHeight + (variant === 'square' ? 42 : variant === 'h-tree' ? 58 : 76);
  const maxDepth = Math.max(1, generations);

  function visit(node, x, y, spread, depth, key, parentKey = null) {
    if (!node || depth >= maxDepth) return;
    nodes.push({ key, x, y, person: node.person, placeholder: !node.person, depth });
    if (parentKey) links.push({ fromKey: parentKey, toKey: key });

    const nextSpread = Math.max(theme.nodeWidth * 0.55, spread * 0.58);
    if (node.father) {
      const fatherX = variant === 'square' ? x : x - spread;
      visit(node.father, fatherX, y + rowStep, nextSpread, depth + 1, `${key}F`, key);
    }
    if (node.mother) {
      const motherX = variant === 'square' ? x + spread : x + spread;
      visit(node.mother, motherX, y + rowStep, nextSpread, depth + 1, `${key}M`, key);
    }
  }

  visit(tree, 420, 90, 280, 0, 'root');

  const adjustedNodes = avoidNodeOverlaps(nodes, theme, nodeGapX, nodeGapY);
  const byKey = new Map(adjustedNodes.map((node) => [node.key, node]));
  const adjustedLinks = links
    .map((link) => {
      const from = byKey.get(link.fromKey);
      const to = byKey.get(link.toKey);
      if (!from || !to) return null;
      return { ...link, d: fractalLinkPath(from, to, theme, variant, link.toKey, adjustedNodes) };
    })
    .filter(Boolean);

  return { nodes: adjustedNodes, links: adjustedLinks };
}

function avoidNodeOverlaps(nodes, theme, gapX, gapY) {
  const placed = [];
  for (const source of [...nodes].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const node = { ...source };
    let guard = 0;
    while (placed.some((other) => rectanglesOverlap(node, other, theme, gapX, gapY)) && guard < 200) {
      const blockers = placed.filter((other) => rectanglesOverlap(node, other, theme, gapX, gapY));
      node.y = Math.max(...blockers.map((other) => other.y + theme.nodeHeight + gapY));
      guard += 1;
    }
    placed.push(node);
  }
  return placed.sort((a, b) => a.depth - b.depth || a.key.localeCompare(b.key));
}

function rectanglesOverlap(a, b, theme, gapX, gapY) {
  return (
    a.x < b.x + theme.nodeWidth + gapX
    && a.x + theme.nodeWidth + gapX > b.x
    && a.y < b.y + theme.nodeHeight + gapY
    && a.y + theme.nodeHeight + gapY > b.y
  );
}

function fractalLinkPath(from, to, theme, variant, toKey, nodes = []) {
  const fromX = from.x + theme.nodeWidth / 2;
  const fromY = from.y + theme.nodeHeight;
  const toX = to.x + theme.nodeWidth / 2;
  const toY = to.y;
  if (variant === 'square') {
    return squareTreeLinkPath(from, to, theme, toKey, nodes);
  }
  if (variant === 'h-tree') {
    const midY = fromY + Math.max(20, (toY - fromY) / 2);
    return `M ${fromX} ${fromY} V ${midY} H ${toX} V ${toY}`;
  }
  return `M ${fromX} ${fromY} C ${fromX} ${fromY + 42}, ${toX} ${toY - 42}, ${toX} ${toY}`;
}

function squareTreeLinkPath(from, to, theme, toKey, nodes) {
  const fromX = from.x + theme.nodeWidth / 2;
  const fromY = from.y + theme.nodeHeight;
  const toX = to.x + theme.nodeWidth / 2;
  const toY = to.y;
  const stub = 18;
  const leftEdge = Math.min(from.x, to.x);
  const rightEdge = Math.max(from.x + theme.nodeWidth, to.x + theme.nodeWidth);
  const laneStep = theme.nodeWidth + 64;
  const fatherFirst = toKey?.endsWith('F');
  const leftCandidates = [leftEdge - 28, leftEdge - laneStep, leftEdge - laneStep * 2];
  const rightCandidates = [rightEdge + 28, rightEdge + laneStep, rightEdge + laneStep * 2];
  const candidates = fatherFirst
    ? [...leftCandidates, ...rightCandidates]
    : [...rightCandidates, ...leftCandidates];
  const blockedNodes = nodes.filter((node) => node.key !== from.key && node.key !== to.key);
  const railX = candidates.find((candidate) => {
    const segments = squareRouteSegments(fromX, fromY, toX, toY, candidate, stub);
    return !segments.some((segment) => blockedNodes.some((node) => segmentIntersectsNode(segment, node, theme)));
  }) || candidates[0];

  return `M ${fromX} ${fromY} V ${fromY + stub} H ${railX} V ${toY - stub} H ${toX} V ${toY}`;
}

function squareRouteSegments(fromX, fromY, toX, toY, railX, stub) {
  return [
    { x1: fromX, y1: fromY, x2: fromX, y2: fromY + stub },
    { x1: fromX, y1: fromY + stub, x2: railX, y2: fromY + stub },
    { x1: railX, y1: fromY + stub, x2: railX, y2: toY - stub },
    { x1: railX, y1: toY - stub, x2: toX, y2: toY - stub },
    { x1: toX, y1: toY - stub, x2: toX, y2: toY },
  ];
}

function segmentIntersectsNode(segment, node, theme) {
  const left = node.x;
  const right = node.x + theme.nodeWidth;
  const top = node.y;
  const bottom = node.y + theme.nodeHeight;
  const minX = Math.min(segment.x1, segment.x2);
  const maxX = Math.max(segment.x1, segment.x2);
  const minY = Math.min(segment.y1, segment.y2);
  const maxY = Math.max(segment.y1, segment.y2);
  if (segment.x1 === segment.x2) {
    return segment.x1 > left && segment.x1 < right && maxY > top && minY < bottom;
  }
  return segment.y1 > top && segment.y1 < bottom && maxX > left && minX < right;
}

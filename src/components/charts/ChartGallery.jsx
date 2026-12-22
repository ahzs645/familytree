import React from 'react';
import { Link } from 'react-router';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { CHART_GROUPS, CHART_TYPES, readLastChartType } from './chartCatalog.js';
import { ChartThumbnail } from './ChartThumbnail.jsx';

/** Every chart as a small drawing. `hrefFor(type)` is where each one opens. */
export function ChartGallery({ hrefFor }) {
  const { t } = useTranslation();
  const last = readLastChartType();
  const groups = CHART_GROUPS.map((id) => [t(`charts.group.${id}`), CHART_TYPES.filter((type) => type.group === id).map((type) => type.id)]);
  if (last) groups.unshift([t('charts.lastUsed'), [last]]);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-7 px-4 pb-10 pt-3 md:px-6 md:pt-5">
        {groups.map(([title, types]) => (
          <section key={title}>
            <h2 className="mb-2.5 text-base font-semibold">{title}</h2>
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] md:gap-3">
              {types.map((id) => (
                <li key={id}>
                  <Link
                    to={hrefFor(id)}
                    className="flex h-full flex-col rounded-xl bg-card p-3 transition-colors hover:bg-accent"
                  >
                    <ChartThumbnail type={id} className="mx-auto h-20 w-full max-w-40 md:h-24" />
                    <span className="mt-2 text-sm font-medium">{t(`charts.chartType.${id}`)}</span>
                    <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{t(`charts.about.${id}`)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export default ChartGallery;

import { describe, expect, it } from 'vitest';
import { REPORT_BUILDERS } from '../../lib/reports/config.js';
import { MESSAGE_CATALOGS } from '../../lib/translate.js';
import { REPORT_GROUPS, reportCatalogue } from './catalogue.js';

describe('the report catalogue', () => {
  it('lists every report exactly once, with a name and a line about it', () => {
    const ids = reportCatalogue().flatMap((group) => group.builders.map((report) => report.id));
    expect([...ids].sort()).toEqual(REPORT_BUILDERS.map((report) => report.id).sort());
    for (const id of ids) {
      expect(MESSAGE_CATALOGS.en.reports.builders[id], id).toBeTruthy();
      expect(MESSAGE_CATALOGS.en.reports.helpText[id], id).toBeTruthy();
    }
    // "Other" catches reports nobody has put in a group yet.
    expect(reportCatalogue().map((group) => group.id)).toEqual(REPORT_GROUPS.map((group) => group.id));
  });
});

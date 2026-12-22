// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PageSetupSheet } from './PageSetupSheet.jsx';
import { LocalizationProvider } from '../contexts/LocalizationContext.jsx';

afterEach(cleanup);

it('hands back every setting, changed or not', () => {
  const onApply = vi.fn();
  render(
    <LocalizationProvider>
      <PageSetupSheet
        pageSetup={{ paperSize: 'a4', orientation: 'landscape', margins: { top: 1, right: 2, bottom: 3, left: 4 }, printMargins: { top: 5, right: 6, bottom: 7, left: 8 }, overlap: 9, watermark: 'Draft' }}
        exportSettings={{ format: 'jpeg', scale: 2, jpegQuality: 0.5 }}
        onApply={onApply}
        onCancel={() => {}}
      />
    </LocalizationProvider>,
  );
  fireEvent.change(screen.getAllByLabelText('Left')[0], { target: { value: '40' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Print page numbers' }));
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  expect(onApply).toHaveBeenCalledWith({
    paperSize: 'a4', orientation: 'landscape', margins: { top: 1, right: 2, bottom: 3, left: 40 }, printMargins: { top: 5, right: 6, bottom: 7, left: 8 },
    overlap: 9, spreadPages: false, omitEmptyPages: true, cutMarks: false, printPageNumbers: true, watermark: 'Draft', backgroundColor: '',
  }, { format: 'jpeg', scale: 2, jpegQuality: 0.5, includeBackground: true });
});

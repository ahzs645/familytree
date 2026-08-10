// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PresentationSettingsControls } from './PresentationSettingsControls.jsx';

vi.mock('../../contexts/LocalizationContext.jsx', () => ({
  useTranslation: () => ({
    t: (key, params = {}) => ({
      'presentation.page': 'Page',
      'presentation.breaks': 'Breaks',
      'presentation.pageSize': 'Page size',
      'presentation.letter': 'Letter',
      'presentation.legal': 'Legal',
      'presentation.orientation': 'Orientation',
      'presentation.portrait': 'Portrait',
      'presentation.landscape': 'Landscape',
      'presentation.background': 'Background',
      'presentation.white': 'White',
      'presentation.soft': 'Soft',
      'presentation.sepia': 'Sepia',
      'presentation.margin': 'Margin',
    })[key] || params.defaultValue || key,
  }),
}));

afterEach(cleanup);

describe('PresentationSettingsControls', () => {
  it('names every control and shows the name on screen', () => {
    render(<PresentationSettingsControls value={{}} onChange={() => {}} />);

    for (const name of ['Breaks', 'Page size', 'Orientation', 'Background', 'Margin']) {
      // Named for assistive tech…
      expect(screen.getByLabelText(name)).toBeTruthy();
      // …and captioned on screen, so "White" and "48" are not bare values.
      expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    }
    // The margin number carries its unit.
    expect(screen.getByText('px')).toBeTruthy();
  });

  it('groups the controls under the page caption', () => {
    render(<PresentationSettingsControls value={{}} onChange={() => {}} />);
    expect(screen.getByRole('group', { name: 'Page' })).toBeTruthy();
  });

  it('reports normalized page-style changes', () => {
    const onChange = vi.fn();
    render(<PresentationSettingsControls value={{}} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Background'), { target: { value: 'sepia' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ background: 'sepia' }));

    fireEvent.change(screen.getByLabelText('Margin'), { target: { value: '64' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ margin: 64 }));
  });
});

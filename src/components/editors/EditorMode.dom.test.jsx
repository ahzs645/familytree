// @vitest-environment jsdom
/**
 * Editor mode: what the per-record toolbar offers, and what read mode does to
 * a field that has no value.
 */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, within } from '@testing-library/react';
import { LocalizationProvider } from '../../contexts/LocalizationContext.jsx';
import { EditorModeBoundary, EditorModeControls } from './EditorMode.jsx';
import { FieldRow } from './FieldRow.jsx';

const MODE = {
  editing: false,
  finishing: false,
  alwaysEdit: false,
  setAlwaysEdit: () => {},
  beginEditing: () => {},
  finishEditing: () => {},
};

function renderIn(node) {
  const { container } = render(<LocalizationProvider>{node}</LocalizationProvider>);
  return { view: within(container), container };
}

describe('EditorModeControls', () => {
  afterEach(() => cleanup());

  it('keeps Edit as the only inline action', () => {
    const { container } = renderIn(<EditorModeControls mode={MODE} />);
    const inline = [...container.querySelectorAll('button')].filter((button) => !button.closest('details'));
    expect(inline.map((button) => button.textContent)).toEqual(['Edit']);
  });

  it('demotes the global always-edit preference into the overflow', () => {
    // It is a preference for every editor, not a control for this record, so it
    // must not sit in the toolbar competing with the record's primary action.
    const { container } = renderIn(<EditorModeControls mode={MODE} />);
    const checkbox = container.querySelector('input[type="checkbox"]');
    expect(checkbox).toBeTruthy();
    expect(checkbox.closest('details')).toBeTruthy();
  });
});

describe('read mode empty fields', () => {
  afterEach(() => cleanup());

  it('shows a muted em-dash where an empty control would be blank space', () => {
    const { view, container } = renderIn(
      <EditorModeBoundary editing={false}>
        <FieldRow label="Middle Name" value=""><input readOnly value="" /></FieldRow>
      </EditorModeBoundary>,
    );
    expect(view.getByText('—')).toBeTruthy();
    expect(container.querySelector('input')).toBeNull();
  });

  it('leaves a filled field alone', () => {
    const { view, container } = renderIn(
      <EditorModeBoundary editing={false}>
        <FieldRow label="First Name" value="Layla"><input readOnly value="Layla" /></FieldRow>
      </EditorModeBoundary>,
    );
    expect(view.queryByText('—')).toBeNull();
    expect(container.querySelector('input').value).toBe('Layla');
  });

  it('always renders the control while editing', () => {
    const { view, container } = renderIn(
      <EditorModeBoundary editing>
        <FieldRow label="Middle Name" value=""><input readOnly value="" /></FieldRow>
      </EditorModeBoundary>,
    );
    expect(view.queryByText('—')).toBeNull();
    expect(container.querySelector('input')).toBeTruthy();
  });
});

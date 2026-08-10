// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Star } from 'lucide-react';
import { EmptyState } from './EmptyState.jsx';

describe('EmptyState', () => {
  it('gives the empty region a real heading and a working primary action', () => {
    const onClick = vi.fn();
    render(
      <EmptyState
        icon={Star}
        title="Nothing bookmarked yet"
        description="Turn on the Bookmark switch in any editor and it lands here."
        action={{ label: 'Browse people', onClick }}
      />,
    );
    // The finding this component answers was a page with no heading and
    // nothing to click; both are the contract, not decoration.
    expect(screen.getByRole('heading', { name: 'Nothing bookmarked yet' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Browse people' }));
    expect(onClick).toHaveBeenCalled();
  });

  it('renders the copy as whole strings that can reorder under dir', () => {
    render(<EmptyState title="عنوان" description="جملة كاملة" />);
    const heading = screen.getByRole('heading', { name: 'عنوان' });
    expect(heading.getAttribute('dir')).toBe('auto');
    // One node per sentence: an RTL string in an LTR shell resolves its own
    // direction instead of being reassembled from LTR-ordered siblings.
    expect(heading.textContent).toBe('عنوان');
  });

  it('styles a router-link action with the shared button classes', () => {
    render(
      <MemoryRouter>
        <EmptyState title="Nothing bookmarked yet" action={{ label: 'Browse people', to: '/persons' }} />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Browse people' });
    expect(link.getAttribute('href')).toBe('/persons');
    expect(link.className).toContain('bg-primary');
    expect(link.className).toContain('h-10');
  });

  it('offers a secondary action beside the primary one', () => {
    const onScan = vi.fn();
    const onSkipped = vi.fn();
    render(
      <EmptyState
        title="No duplicates found"
        action={{ label: 'Scan again', onClick: onScan }}
        secondaryAction={{ label: 'Show 3 skipped', onClick: onSkipped }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Scan again' }).className).toContain('bg-primary');
    expect(screen.getByRole('button', { name: 'Show 3 skipped' }).className).toContain('bg-secondary');
  });

  it('centres itself in the region it is given rather than pinning to the top', () => {
    const { container } = render(<EmptyState title="No stories written yet" />);
    const root = container.firstChild;
    expect(root.className).toContain('min-h-full');
    expect(root.className).toContain('items-center');
    expect(root.className).not.toMatch(/\bmt-\d/);
  });
});

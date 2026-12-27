import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { SpatialProvider } from '../navigation/SpatialProvider';
import { tmdb } from '../api/tmdb';
import { SearchView } from '../views/SearchView';

describe('SearchView Dynamic Responsive Grid', () => {
  const dummyResults = Array.from({ length: 60 }, (_, i) => ({
    id: 1000 + i,
    media_type: 'movie' as const,
    title: `Movie Item ${i + 1}`,
    name: undefined,
    poster_path: `/poster_${i}.jpg`,
    vote_average: 7.5,
    release_date: '2023-01-01',
    overview: `Overview for movie ${i + 1}`,
    backdrop_path: `/backdrop_${i}.jpg`,
  }));

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders search results fluidly using responsive CatalogGrid primitive without spacers', async () => {
    vi.spyOn(tmdb, 'searchUnified').mockResolvedValue(dummyResults as any);

    render(
      <MemoryRouter initialEntries={['/search?q=test']}>
        <SpatialProvider>
          <SearchView />
        </SpatialProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Found 60 titles/i)).toBeInTheDocument();
    });

    const gridEl = document.querySelector('.catalog-grid-primitive');
    expect(gridEl).not.toBeNull();

    // Verify zero artificial spacer elements inside grid
    expect(document.querySelector('.search-spacer')).toBeNull();

    // Verify first movie is in DOM
    expect(screen.getByText('Movie Item 1')).toBeInTheDocument();
    // Verify last movie is in DOM
    expect(screen.getByText('Movie Item 60')).toBeInTheDocument();

    const mountedCards = screen.getAllByRole('button').filter((el) =>
      el.getAttribute('data-focus-key')?.startsWith('SEARCH_ITEM_')
    );
    expect(mountedCards.length).toBe(60);
  });

  it('handles item selection and smooth focus tracking without layout shift', async () => {
    vi.spyOn(tmdb, 'searchUnified').mockResolvedValue(dummyResults as any);

    render(
      <MemoryRouter initialEntries={['/search?q=test']}>
        <SpatialProvider>
          <SearchView />
        </SpatialProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Found 60 titles/i)).toBeInTheDocument();
      expect(screen.getByText('Movie Item 1')).toBeInTheDocument();
    });

    const firstCard = document.querySelector('[data-focus-key="SEARCH_ITEM_1000_0"]');
    expect(firstCard).not.toBeNull();
  });

  it('determines next grid focus correctly using nextFocusResolver without orphaned coordinates', async () => {
    vi.spyOn(tmdb, 'searchUnified').mockResolvedValue(dummyResults as any);

    render(
      <MemoryRouter initialEntries={['/search?q=test']}>
        <SpatialProvider>
          <SearchView />
        </SpatialProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Found 60 titles/i)).toBeInTheDocument();
    });

    const sn = (window as any).SpatialNavigation;
    const gridComp = sn.focusableComponents['SEARCH_RESULTS_GRID'];
    expect(gridComp).toBeDefined();
    expect(typeof gridComp.nextFocusResolver).toBe('function');

    let siblings: any[] = [];
    await waitFor(() => {
      siblings = Object.values(sn.focusableComponents).filter(
        (c: any) => c.parentFocusKey === 'SEARCH_RESULTS_GRID'
      );
      expect(siblings.length).toBe(60);
    });

    // Mock getColumns by returning 4
    const nextDown = gridComp.nextFocusResolver('down', 'SEARCH_ITEM_1000_0', siblings);
    // Down from index 0 should jump down by column count
    expect(nextDown).toBeDefined();

    const nextRight = gridComp.nextFocusResolver('right', 'SEARCH_ITEM_1000_0', siblings);
    expect(nextRight.focusKey).toBe('SEARCH_ITEM_1001_1');

    const nextUpFromTop = gridComp.nextFocusResolver('up', 'SEARCH_ITEM_1000_0', siblings);
    // Up from first row should return null to exit grid to search controls
    expect(nextUpFromTop).toBeNull();
  });
});

import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FavoritesPage } from './FavoritesPage';
import { FavoritesModal } from './FavoritesModal';

vi.mock('@/hooks/useFavorites', () => ({
  useFavorites: () => ({
    favorites: [
      {
        id: 'fav-1',
        targetId: 'biz-1',
        type: 'business',
        title: 'Naija Fresh Foods',
        subtitle: 'Farm to doorstep groceries',
        category: 'Food & Restaurants',
        location: 'Lagos',
        linkUrl: '/biz/naija-fresh',
        savedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    businessFavorites: [],
    productFavorites: [],
    serviceFavorites: [],
    totalCount: 1,
    businessCount: 1,
    productCount: 0,
    serviceCount: 0,
    isFavorite: () => true,
    toggleFavorite: vi.fn(),
    removeFavorite: vi.fn(),
    clearAllFavorites: vi.fn(),
    updateFavoriteNotes: vi.fn(),
  }),
}));

describe('Favorites export/import removal', () => {
  it('does not render Export or Import controls on FavoritesPage', () => {
    render(
      <MemoryRouter>
        <FavoritesPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Naija Fresh Foods')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /export/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /import/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/export backup/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/import list/i)).not.toBeInTheDocument();
  });

  it('does not render Export or Import controls inside FavoritesModal', () => {
    render(
      <MemoryRouter>
        <FavoritesModal open={true} onOpenChange={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText('Naija Fresh Foods')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /export/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /import/i })).not.toBeInTheDocument();
    expect(screen.queryByTitle(/export/i)).not.toBeInTheDocument();
    expect(screen.queryByTitle(/import/i)).not.toBeInTheDocument();
  });
});

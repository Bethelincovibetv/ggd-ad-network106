import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BusinessInsideModule } from './BusinessInsideModule';
import { GGD_INDUSTRY_CATEGORIES } from '@/lib/hiddenBusinessData';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

describe('BusinessInsideModule — The Business Inside Your Business', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders title and all 18 searchable GGD Ad Network industry tabs immediately', () => {
    render(<BusinessInsideModule />);

    expect(
      screen.getByRole('heading', { name: /The Business Inside Your Business/i })
    ).toBeTruthy();

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(18);
    for (const categoryName of GGD_INDUSTRY_CATEGORIES) {
      expect(
        tabs.some((tab) => tab.textContent?.includes(categoryName))
      ).toBe(true);
    }
  });

  it('filters industries via search, switches industry to show tailored hidden businesses, and resets search', () => {
    render(<BusinessInsideModule />);

    const searchInput = screen.getByLabelText('Search industries');
    fireEvent.change(searchInput, { target: { value: 'Beauty & Salon' } });

    const filteredTabs = screen.getAllByRole('tab');
    expect(filteredTabs).toHaveLength(1);
    expect(filteredTabs[0].textContent).toContain('Beauty & Salon');

    fireEvent.click(filteredTabs[0]);
    expect(
      screen.getAllByText(/48-Hour Wig Revamp, Tint & Frontal Maintenance Bar/i).length
    ).toBeGreaterThanOrEqual(2);

    const clearBtn = screen.getByLabelText('Clear search');
    fireEvent.click(clearBtn);
    expect(screen.getAllByRole('tab')).toHaveLength(18);
  });

  it('updates Naira monthly profit, gross revenue, and annual upside dynamically when sliders change', () => {
    render(<BusinessInsideModule initialIndustryId="pos-fintech" />);

    const volumeSlider = screen.getByLabelText(/Transactions \/ month/i) as HTMLInputElement;
    const priceSlider = screen.getByLabelText(/Unit Price \(₦\)/i) as HTMLInputElement;
    const marginSlider = screen.getByLabelText(/Estimated Net Margin/i) as HTMLInputElement;

    fireEvent.change(volumeSlider, { target: { value: '100' } });
    fireEvent.change(priceSlider, { target: { value: '1000' } });
    fireEvent.change(marginSlider, { target: { value: '50' } });

    expect(screen.getByTestId('sim-monthly-gross').textContent).toBe('₦100,000');
    expect(screen.getByTestId('sim-monthly-profit').textContent).toBe('₦50,000');
    expect(screen.getByTestId('sim-annual-profit').textContent).toBe('₦600,000');
  });

  it('opens the GGD Syndicate & Banner Ads CTA modal and triggers navigation actions', () => {
    const onNavigate = vi.fn();
    render(<BusinessInsideModule onNavigate={onNavigate} />);

    const ctaButtons = screen.getAllByRole('button', {
      name: /Promote via GGD Syndicate & Banner Ads/i,
    });
    fireEvent.click(ctaButtons[0]);

    expect(screen.getByText(/Select Launch Mix/i)).toBeTruthy();
    expect(screen.getByText(/GGD Syndicate WhatsApp Status Hook/i)).toBeTruthy();
    expect(screen.getByText(/GGD Banner Ad Headline & Offer/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Launch Banner Ad/i }));
    expect(onNavigate).toHaveBeenCalledWith('ads-create');
  });
});

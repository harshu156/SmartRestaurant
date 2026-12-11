import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App.jsx';
import { api } from './services/api.js';

describe('SmartRestaurant Client Routing & Empty/Unconfigured States', () => {
  it('renders unconfigured setup prompt without inventing restaurant data when setup is incomplete', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/setup/status') {
        return { data: { ok: true, data: { ownerExists: false, restaurantConfigured: false, setupCompleted: false } } };
      }
      if (url === '/settings/public') {
        return { data: { ok: true, data: { restaurant: { isConfigured: false }, integrations: {} } } };
      }
      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('System Ready for Setup')).toBeInTheDocument();
    });
    expect(screen.getByText('Start First-Run Owner Setup')).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('rejects /order gracefully when table QR token and signature are missing', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/setup/status') {
        return { data: { ok: true, data: { ownerExists: true, restaurantConfigured: true, setupCompleted: true } } };
      }
      throw new Error(`Unauthorized`);
    });

    render(
      <MemoryRouter initialEntries={['/order']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Table QR Verification Failed')).toBeInTheDocument();
    });
    vi.restoreAllMocks();
  });
});

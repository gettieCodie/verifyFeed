import { DEMO_USERS, DemoClient, MemoryStore } from '@verifyfeed/sdk';
import { TooltipProvider } from '@verifyfeed/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ClientProvider } from '../lib/client';
import { routes } from '../router';
import { useSession } from '../stores/session';
import { analyticsCsv } from './panels';

const NOW = Date.parse('2026-12-02T10:38:00Z');
const admin = DEMO_USERS.find((u) => u.role === 'admin')!;
const reviewer = DEMO_USERS.find((u) => u.role === 'reviewer')!;

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) });
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

function renderAt(path: string) {
  const client = new DemoClient({ store: new MemoryStore(), now: () => NOW, getUserId: () => useSession.getState().demoUserId });
  const spy = vi.spyOn(client, 'adminAnalytics');
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ClientProvider client={client}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </ClientProvider>
    </QueryClientProvider>,
  );
  return { client, router, spy };
}

describe('admin analytics', () => {
  it('shows the overview with KPI cards, alerts and activity to an admin', async () => {
    useSession.setState({ demoUserId: admin.id });
    const { client } = renderAt('/admin?range=30d&start=&end=');
    expect(await screen.findByRole('heading', { name: 'Analytics Overview' }, { timeout: 8000 })).toBeInTheDocument();
    const data = await client.adminAnalytics({ end: '2026-12-02', start: '2026-11-03' });
    const total = await screen.findByTestId('kpi-total-scans');
    expect(total).toHaveTextContent('Total Scans');
    const pending = screen.getByTestId('kpi-pending-reviews');
    expect(within(pending).getByRole('link')).toHaveAttribute('href', '/admin/reviews?status=open');
    expect(pending).toHaveTextContent(`${data.kpis.pending_reviews.overdue} overdue`);
    expect(screen.getByTestId('data-source')).toHaveTextContent(/Demo data/);
    expect(await screen.findByTestId('attention-list')).toBeInTheDocument();
    expect(await screen.findByTestId('activity-table')).toBeInTheDocument();
    expect(screen.getByTestId('type-donut-image')).toHaveAttribute('href', expect.stringContaining('/admin/scans?'));
  });

  it('blocks non-admins', async () => {
    useSession.setState({ demoUserId: reviewer.id });
    renderAt('/admin');
    expect(await screen.findByTestId('admin-forbidden', {}, { timeout: 8000 })).toHaveTextContent('Administrators only');
    await expect(new DemoClient({ store: new MemoryStore(), getUserId: () => reviewer.id }).adminAnalytics()).rejects.toMatchObject({ status: 403 });
  });

  it('passes URL filters to the analytics query', async () => {
    useSession.setState({ demoUserId: admin.id });
    const { spy } = renderAt('/admin/scans?range=7d&type=video&segment=paid&interval=week&compare=none');
    expect(await screen.findByRole('heading', { name: 'Scan Analytics' }, { timeout: 8000 })).toBeInTheDocument();
    await screen.findByText('Type: Video');
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ sourceType: 'video', segment: 'paid', interval: 'week', compare: 'none' }));
    const call = spy.mock.calls.find((c) => c[0]?.sourceType === 'video')![0]!;
    expect((Date.parse(call.end!) - Date.parse(call.start!)) / 86_400_000).toBe(6);
  });

  it('exports a CSV that reconciles with the response', async () => {
    const client = new DemoClient({ store: new MemoryStore(), now: () => NOW, getUserId: () => admin.id });
    const data = await client.adminAnalytics({ start: '2026-11-26', end: '2026-12-02' });
    const csv = analyticsCsv(data);
    expect(csv).toContain(`Total scans,${data.kpis.total_scans.value}`);
    expect(csv).toContain('Demo (synthetic dataset)');
    expect(csv).toContain('categories overlap');
    expect(csv.split('\r\n').filter((l) => /^2026-1[12]-\d\d,/.test(l))).toHaveLength(data.activity.length);
  });
});

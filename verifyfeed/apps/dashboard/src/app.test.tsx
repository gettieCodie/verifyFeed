import { DEMO_USERS, DemoClient, MemoryStore } from '@verifyfeed/sdk';
import { TooltipProvider } from '@verifyfeed/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeAll, describe, expect, it } from 'vitest';
import { ClientProvider } from './lib/client';
import { routes } from './router';
import { useSession } from './stores/session';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
});

function renderAt(path: string, client = new DemoClient({ store: new MemoryStore(), getUserId: () => useSession.getState().demoUserId })) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ClientProvider client={client}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </ClientProvider>
    </QueryClientProvider>,
  );
  return { router, client };
}

describe('dashboard (demo client)', () => {
  it('lists the seeded review queue, high priority first', async () => {
    useSession.setState({ demoUserId: DEMO_USERS[0]!.id });
    renderAt('/queue');
    const rows = await screen.findAllByTestId('case-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('High')).toBeInTheDocument();
  });

  it('validates and resolves a case, then records it in the timeline', async () => {
    useSession.setState({ demoUserId: DEMO_USERS[0]!.id });
    const user = userEvent.setup();
    renderAt('/cases/ca5e0000-0000-4000-8000-000000000001');
    const form = await screen.findByTestId('resolve-form');
    await user.click(within(form).getByRole('button', { name: 'Resolve case' }));
    expect(await within(form).findByText('Choose a resolution.')).toBeInTheDocument();
    expect(within(form).getByText(/at least 10 characters/)).toBeInTheDocument();

    await user.click(within(form).getByRole('radio', { name: /Manipulated media/ }));
    await user.type(within(form).getByLabelText('Public rationale'), 'Generated portrait; the outlet never published it.');
    await user.click(within(form).getByRole('button', { name: 'Resolve case' }));

    const resolution = await screen.findByTestId('resolution');
    expect(resolution).toHaveTextContent('Manipulated media');
    await waitFor(() => expect(screen.getByTestId('audit-timeline')).toHaveTextContent('resolved the case as manipulated media'));
  });

  it('hides the queue from submitters (server rules mirrored in demo)', async () => {
    useSession.setState({ demoUserId: DEMO_USERS[1]!.id });
    renderAt('/');
    expect(await screen.findByText(/Welcome back, Sam/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Fact-Check Queue' })).not.toBeInTheDocument();
    expect(await screen.findByTestId('sidebar-plan')).toHaveTextContent('Free Plan');
  });

  it('upgrades through the demo checkout and shows the new plan and usage', async () => {
    useSession.setState({ demoUserId: DEMO_USERS[1]!.id });
    const user = userEvent.setup();
    renderAt('/subscription');
    expect(await screen.findByTestId('current-plan')).toHaveTextContent('Free Plan');
    expect(screen.getByTestId('demo-billing-note')).toHaveTextContent('No payment details are collected');
    await user.click(screen.getByTestId('choose-pro'));
    expect(await screen.findByTestId('checkout')).toHaveTextContent('Due today');
    expect(screen.queryByLabelText(/card number/i)).not.toBeInTheDocument();
    await user.click(screen.getByTestId('confirm-checkout'));
    expect(await screen.findByTestId('checkout-success')).toHaveTextContent('You’re on Pro');
    await user.click(screen.getByRole('link', { name: 'View subscription' }));
    expect(await screen.findByTestId('current-plan')).toHaveTextContent('Pro Plan');
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('filters scan history by type and search text', async () => {
    useSession.setState({ demoUserId: DEMO_USERS[1]!.id });
    const user = userEvent.setup();
    renderAt('/scans');
    expect(await screen.findAllByTestId('scan-row')).toHaveLength(5);
    await user.click(screen.getByRole('radio', { name: 'Audio' }));
    await waitFor(() => expect(screen.getAllByTestId('scan-row')).toHaveLength(1));
    await user.click(screen.getByRole('radio', { name: 'All' }));
    await user.type(screen.getByTestId('history-search'), 'senator');
    await waitFor(() => expect(screen.getAllByTestId('scan-row')).toHaveLength(1));
  });

  it('marks every demo report as simulated', async () => {
    useSession.setState({ demoUserId: DEMO_USERS[0]!.id });
    renderAt('/scans/5eed0000-0000-4000-8000-000000000001');
    expect(await screen.findByTestId('simulated-alert')).toBeInTheDocument();
    expect(screen.getByText('Signals detected')).toBeInTheDocument();
  });
});

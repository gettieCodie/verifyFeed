import { EmptyState, Skeleton } from '@verifyfeed/ui';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppShell } from './components/AppShell';

// Route-level code splitting keeps the first load small.
export const routes: RouteObject[] = [
  { path: '/login', lazy: async () => ({ Component: (await import('./routes/Login')).LoginPage }) },
  { path: '/demo-feed', lazy: async () => ({ Component: (await import('./routes/DemoFeed')).DemoFeedPage }) },
  {
    path: '/admin',
    lazy: async () => ({ Component: (await import('./admin/AdminShell')).AdminShell }),
    hydrateFallbackElement: <Skeleton className="h-64 rounded-2xl" />,
    children: [
      { index: true, lazy: async () => ({ Component: (await import('./admin/pages')).OverviewPage }) },
      { path: 'scans', lazy: async () => ({ Component: (await import('./admin/pages')).ScanAnalyticsPage }) },
      { path: 'fact-checks', lazy: async () => ({ Component: (await import('./admin/pages')).FactCheckAnalyticsPage }) },
      { path: 'users', lazy: async () => ({ Component: (await import('./admin/pages')).UserAnalyticsPage }) },
      { path: 'subscriptions', lazy: async () => ({ Component: (await import('./admin/pages')).SubscriptionAnalyticsPage }) },
      { path: 'system', lazy: async () => ({ Component: (await import('./admin/pages')).SystemHealthPage }) },
      { path: 'activity', lazy: async () => ({ Component: (await import('./admin/pages')).ActivityPage }) },
      { path: 'settings', lazy: async () => ({ Component: (await import('./admin/pages')).AdminSettingsPage }) },
      { path: 'reviews', lazy: async () => ({ Component: (await import('./routes/Queue')).QueuePage }) },
      {
        path: 'reports',
        lazy: async () => {
          const [{ AdminReportsPage }, { ScansPage }] = await Promise.all([import('./admin/pages'), import('./routes/Scans')]);
          return {
            Component: () => (
              <AdminReportsPage>
                <ScansPage />
              </AdminReportsPage>
            ),
          };
        },
      },
      { path: '*', element: <EmptyState title="Page not found" description="Use the sidebar to choose an analytics page." /> },
    ],
  },
  {
    element: <AppShell />,
    hydrateFallbackElement: <Skeleton className="h-64 rounded-2xl" />,
    children: [
      { index: true, lazy: async () => ({ Component: (await import('./routes/Home')).HomePage }) },
      { path: 'queue', lazy: async () => ({ Component: (await import('./routes/Queue')).QueuePage }) },
      { path: 'cases/:caseId', lazy: async () => ({ Component: (await import('./routes/CaseWorkspace')).CaseWorkspace }) },
      { path: 'scans', lazy: async () => ({ Component: (await import('./routes/Scans')).ScansPage }) },
      { path: 'scans/:scanId', lazy: async () => ({ Component: (await import('./routes/Scans')).ScanPage }) },
      { path: 'subscription', lazy: async () => ({ Component: (await import('./routes/Subscription')).SubscriptionPage }) },
      { path: 'subscription/checkout/:planId', lazy: async () => ({ Component: (await import('./routes/Subscription')).CheckoutPage }) },
      { path: 'settings', lazy: async () => ({ Component: (await import('./routes/Settings')).SettingsPage }) },
      { path: 'audit', lazy: async () => ({ Component: (await import('./routes/Audit')).AuditPage }) },
      { path: '*', element: <EmptyState title="Page not found" description="Check the address, or use the navigation." /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);

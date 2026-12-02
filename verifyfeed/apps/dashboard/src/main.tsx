import { TooltipProvider } from '@verifyfeed/ui';
import { VerifyFeedError } from '@verifyfeed/sdk';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { ClientProvider } from './lib/client';
import { createRouter } from './router';
import '@verifyfeed/design-tokens/fonts';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      // Do not retry client errors (auth, permissions, validation).
      retry: (count, err) => !(err instanceof VerifyFeedError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ClientProvider>
        <TooltipProvider>
          <RouterProvider router={createRouter()} />
        </TooltipProvider>
      </ClientProvider>
    </QueryClientProvider>
  </StrictMode>,
);

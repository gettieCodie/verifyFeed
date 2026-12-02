import type { ActivityParams, AnalyticsParams, JobsParams } from '@verifyfeed/sdk';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useClient } from '../lib/client';
import { useSession } from '../stores/session';

function useIdentity() {
  const token = useSession((s) => s.token);
  const demoUserId = useSession((s) => s.demoUserId);
  return useClient().kind === 'demo' ? demoUserId : (token ?? 'anon');
}

const noRetryOnForbidden = (count: number, error: unknown) => (error as { status?: number })?.status !== 403 && count < 2;

export function useAnalytics(params: AnalyticsParams) {
  const client = useClient();
  const id = useIdentity();
  return useQuery({
    queryKey: ['admin-analytics', id, params],
    queryFn: () => client.adminAnalytics(params),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: noRetryOnForbidden,
  });
}

export function useActivity(params: ActivityParams) {
  const client = useClient();
  const id = useIdentity();
  return useQuery({
    queryKey: ['admin-activity', id, params],
    queryFn: () => client.adminActivity(params),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: noRetryOnForbidden,
  });
}

export function useSystemHealth(enabled = true) {
  const client = useClient();
  const id = useIdentity();
  return useQuery({
    queryKey: ['admin-health', id],
    queryFn: () => client.adminSystemHealth(),
    enabled,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: noRetryOnForbidden,
  });
}

export function useJobs(params: JobsParams) {
  const client = useClient();
  const id = useIdentity();
  return useQuery({
    queryKey: ['admin-jobs', id, params],
    queryFn: () => client.adminJobs(params),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
    retry: noRetryOnForbidden,
  });
}

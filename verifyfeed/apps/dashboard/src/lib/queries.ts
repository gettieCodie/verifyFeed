import type { CaseStatus, ScanDetail } from '@verifyfeed/contracts';
import { isTerminal, type ListScansParams } from '@verifyfeed/sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useClient } from './client';
import { useSession } from '../stores/session';

/** Query keys include the acting identity so demo role switches never show stale data. */
function useIdentity() {
  const token = useSession((s) => s.token);
  const demoUserId = useSession((s) => s.demoUserId);
  return useClient().kind === 'demo' ? demoUserId : (token ?? 'anon');
}

export function useMe() {
  const client = useClient();
  const id = useIdentity();
  return useQuery({ queryKey: ['me', id], queryFn: () => client.me(), retry: false });
}

export function useMeta() {
  const client = useClient();
  return useQuery({ queryKey: ['meta', client.kind], queryFn: () => client.meta(), staleTime: 60_000 });
}

export function useScans(params: ListScansParams) {
  const client = useClient();
  const id = useIdentity();
  return useQuery({
    queryKey: ['scans', id, params],
    queryFn: () => client.listScans(params),
    refetchInterval: (q) => (q.state.data?.items.some((s) => !isTerminal(s.status)) ? 1500 : false),
  });
}

export function useScan(scanId: string | undefined) {
  const client = useClient();
  const id = useIdentity();
  return useQuery({
    queryKey: ['scan', id, scanId],
    queryFn: () => client.getScan(scanId!),
    enabled: Boolean(scanId),
    refetchInterval: (q) => {
      const data = q.state.data as ScanDetail | undefined;
      return data && !isTerminal(data.status) ? 1200 : false;
    },
  });
}

export function useCases(status: CaseStatus | 'all', assignedToMe = false) {
  const client = useClient();
  const id = useIdentity();
  return useQuery({
    queryKey: ['cases', id, status, assignedToMe],
    queryFn: () => client.listCases({ status: status === 'all' ? undefined : status, assignedToMe, limit: 100 }),
    refetchInterval: 15_000,
  });
}

export function useCase(caseId: string | undefined) {
  const client = useClient();
  const id = useIdentity();
  return useQuery({ queryKey: ['case', id, caseId], queryFn: () => client.getCase(caseId!), enabled: Boolean(caseId) });
}

export function useReviewers() {
  const client = useClient();
  const id = useIdentity();
  return useQuery({ queryKey: ['reviewers', id], queryFn: () => client.listReviewers(), staleTime: 60_000 });
}

export function useAudit() {
  const client = useClient();
  const id = useIdentity();
  return useQuery({ queryKey: ['audit', id], queryFn: () => client.auditLog({ limit: 200 }) });
}

/** Invalidate everything that may show scan/case state after a mutation. */
export function useInvalidateAll() {
  const qc = useQueryClient();
  return () => Promise.all(['scans', 'scan', 'cases', 'case', 'audit', 'me', 'subscription'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useCaseMutations(caseId: string) {
  const client = useClient();
  const invalidate = useInvalidateAll();
  const opts = { onSuccess: () => invalidate() };
  return {
    assign: useMutation({ mutationFn: (assigneeId: string | null) => client.assignCase(caseId, assigneeId), ...opts }),
    resolve: useMutation({ mutationFn: (body: Parameters<typeof client.resolveCase>[1]) => client.resolveCase(caseId, body), ...opts }),
    reopen: useMutation({ mutationFn: (reason: string) => client.reopenCase(caseId, reason), ...opts }),
  };
}

export function useSubscription() {
  const client = useClient();
  const id = useIdentity();
  return useQuery({ queryKey: ['subscription', id], queryFn: () => client.subscription() });
}

export function usePlans() {
  const client = useClient();
  return useQuery({ queryKey: ['plans', client.kind], queryFn: () => client.plans(), staleTime: 300_000 });
}

export function useBillingMutations() {
  const client = useClient();
  const invalidate = useInvalidateAll();
  const opts = { onSuccess: () => invalidate() };
  return {
    checkout: useMutation({ mutationFn: (v: { planId: string; interval: 'month' | 'year' }) => client.checkout(v.planId, v.interval), ...opts }),
    cancel: useMutation({ mutationFn: () => client.cancelSubscription(), ...opts }),
    resume: useMutation({ mutationFn: () => client.resumeSubscription(), ...opts }),
  };
}

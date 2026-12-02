import type { CaseStatus } from '@verifyfeed/contracts';
import { create } from 'zustand';

interface QueueFilters {
  status: CaseStatus | 'all';
  mine: boolean;
  setStatus: (s: CaseStatus | 'all') => void;
  setMine: (m: boolean) => void;
}

export const useQueueFilters = create<QueueFilters>((set) => ({
  status: 'open',
  mine: false,
  setStatus: (status) => set({ status }),
  setMine: (mine) => set({ mine }),
}));

interface ScanFilters {
  scope: 'mine' | 'all';
  setScope: (s: 'mine' | 'all') => void;
}

export const useScanFilters = create<ScanFilters>((set) => ({ scope: 'mine', setScope: (scope) => set({ scope }) }));

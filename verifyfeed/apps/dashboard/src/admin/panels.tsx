import type { ActivityItem, ActivityKind, AnalyticsAlert, AnalyticsOut } from '@verifyfeed/contracts';
import {
  absoluteTime,
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  Input,
  Label,
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
  relativeTime,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@verifyfeed/ui';
import {
  AlertOctagonIcon,
  CalendarIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  ClipboardCheckIcon,
  CreditCardIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  HourglassIcon,
  PrinterIcon,
  ScanSearchIcon,
  ServerCogIcon,
  SlidersHorizontalIcon,
  TimerOffIcon,
  UserPlusIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';
import { fmtPct, fmtPeriod, share } from './format';
import { addDays, RANGES, type RangeKey, useAdminPrefs, useAnalyticsParams, utcToday } from './state';

// ── Header controls ───────────────────────────────────────────────────────
export function AnalyticsControls({ data }: { data: AnalyticsOut | undefined }) {
  const { range, params, activeFilters, update } = useAnalyticsParams();
  const prefs = useAdminPrefs();
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden" data-testid="analytics-controls">
      <DateRangeControl range={range} start={params.start!} end={params.end!} onChange={update} />
      <Select value={params.compare} onValueChange={(v) => update({ compare: v === prefs.compare ? null : v })}>
        <SelectTrigger className="h-9 w-auto min-w-44 rounded-xl bg-card text-sm" aria-label="Comparison">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="previous">vs previous period</SelectItem>
          <SelectItem value="none">No comparison</SelectItem>
        </SelectContent>
      </Select>
      <FilterControl activeFilters={activeFilters} />
      <ExportMenu data={data} />
    </div>
  );
}

function DateRangeControl({ range, start, end, onChange }: { range: RangeKey; start: string; end: string; onChange: (p: Record<string, string | null>) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ start, end });
  const today = utcToday();
  const invalid = !draft.start || !draft.end || draft.start > draft.end || draft.end > today || Date.parse(draft.end) - Date.parse(draft.start) > 365 * 86_400_000;
  return (
    <div className="flex items-center gap-2">
      <Select
        value={range}
        onValueChange={(v) => {
          if (v === 'custom') {
            setDraft({ start, end });
            setOpen(true);
          } else onChange({ range: v, start: null, end: null });
        }}
      >
        <SelectTrigger className="h-9 w-auto min-w-40 rounded-xl bg-card text-sm" aria-label="Date range">
          <CalendarIcon className="size-4 text-royal" aria-hidden />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {RANGES.map((r) => (
            <SelectItem key={r.value} value={r.value}>
              {r.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className={cn('h-9 rounded-xl border bg-card px-3 text-xs text-muted-foreground hover:border-sky/50', range !== 'custom' && 'max-md:hidden')} aria-label="Edit custom range">
            {fmtPeriod({ start, end })}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-80">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (invalid) return;
              onChange({ range: 'custom', start: draft.start, end: draft.end });
              setOpen(false);
            }}
          >
            <p className="text-sm font-semibold">Custom range</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="range-start" className="text-xs">
                  From
                </Label>
                <Input id="range-start" type="date" value={draft.start} max={today} onChange={(e) => setDraft((d) => ({ ...d, start: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="range-end" className="text-xs">
                  To
                </Label>
                <Input id="range-end" type="date" value={draft.end} max={today} onChange={(e) => setDraft((d) => ({ ...d, end: e.target.value }))} />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                ['Last 14 days', 14],
                ['Last 180 days', 180],
                ['Last 365 days', 365],
              ].map(([label, n]) => (
                <button key={label} type="button" className="rounded-full border px-2.5 py-1 text-xs hover:border-sky hover:bg-accent/60" onClick={() => setDraft({ start: addDays(today, -((n as number) - 1)), end: today })}>
                  {label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">UTC days, end date included, up to 366 days.</p>
            <div className="flex justify-end gap-2">
              <PopoverClose asChild>
                <Button type="button" variant="ghost" size="sm">
                  Cancel
                </Button>
              </PopoverClose>
              <Button type="submit" size="sm" disabled={invalid}>
                Apply
              </Button>
            </div>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}

const ANY = '__any';
function FilterControl({ activeFilters }: { activeFilters: number }) {
  const { params, update } = useAnalyticsParams();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="h-9 rounded-xl" data-testid="filter-button">
          <SlidersHorizontalIcon /> Filter
          {activeFilters ? <span className="ml-0.5 flex size-5 items-center justify-center rounded-full bg-deep text-[10px] font-semibold text-white">{activeFilters}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-3">
        <p className="text-sm font-semibold">Filters</p>
        {(
          [
            ['type', 'Content type', params.sourceType, [['image', 'Images'], ['video', 'Videos'], ['text', 'Text'], ['audio', 'Audio']]],
            ['status', 'Scan status', params.status, [['completed', 'Completed'], ['failed', 'Failed'], ['processing', 'Processing'], ['queued', 'Queued']]],
            ['segment', 'User segment', params.segment === 'all' ? undefined : params.segment, [['free', 'Free plan'], ['paid', 'Paid plans'], ['staff', 'Staff (reviewers, admins)']]],
          ] as const
        ).map(([key, label, value, options]) => (
          <div key={key} className="space-y-1">
            <Label className="text-xs">{label}</Label>
            <Select value={value ?? ANY} onValueChange={(v) => update({ [key]: v === ANY ? null : v })}>
              <SelectTrigger className="h-9 w-full rounded-xl" aria-label={label}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>All</SelectItem>
                {options.map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
        <p className="text-[11px] leading-snug text-muted-foreground">Filters apply to scan metrics and charts. The failure rate ignores the status filter; segments use each account’s current plan.</p>
        <div className="flex justify-between">
          <Button variant="ghost" size="sm" onClick={() => update({ type: null, status: null, segment: null })} disabled={!activeFilters}>
            Clear filters
          </Button>
          <PopoverClose asChild>
            <Button size="sm">Done</Button>
          </PopoverClose>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Summary CSV built from the same response the page renders, so it always reconciles. */
export function analyticsCsv(a: AnalyticsOut): string {
  const rows: unknown[][] = [];
  const k = a.kpis;
  rows.push(['VerifyFeed analytics summary']);
  rows.push(['Data source', a.data_source === 'demo' ? 'Demo (synthetic dataset)' : 'Live']);
  rows.push(['Period', a.period.start, a.period.end, `${a.period.days} days (UTC)`]);
  rows.push(['Comparison', a.comparison ? `${a.comparison.start} to ${a.comparison.end}` : 'None']);
  rows.push(['Filters', `type=${a.filters.source_type ?? 'all'}`, `status=${a.filters.status ?? 'all'}`, `segment=${a.filters.segment}`]);
  rows.push(['Generated', a.generated_at]);
  rows.push([]);
  rows.push(['Metric', 'Value', 'Previous', 'Change']);
  rows.push(['Total scans', k.total_scans.value, k.total_scans.previous, k.total_scans.change_pct === null ? '' : `${k.total_scans.change_pct}%`]);
  rows.push(['Active users', k.active_users.value, k.active_users.previous, k.active_users.change_pct === null ? '' : `${k.active_users.change_pct}%`]);
  rows.push(['Pending reviews (now)', k.pending_reviews.value, '', '']);
  rows.push([`Overdue reviews (> ${k.pending_reviews.overdue_after_hours} h)`, k.pending_reviews.overdue, '', '']);
  rows.push(['Scan failure rate', fmtPct(k.failure_rate.value, 2), fmtPct(k.failure_rate.previous, 2), k.failure_rate.change_pp === null ? '' : `${k.failure_rate.change_pp} pp`]);
  rows.push([]);
  rows.push([`Scan activity (${a.interval})`, 'Scans', 'Previous period']);
  for (const p of a.activity) rows.push([p.start, p.scans, p.previous]);
  rows.push([]);
  const total = a.by_type.reduce((s, t) => s + t.count, 0);
  rows.push(['Content type', 'Scans', 'Share']);
  for (const t of a.by_type) rows.push([t.source_type, t.count, fmtPct(share(t.count, total))]);
  rows.push([]);
  rows.push(['Detection indicator', 'Scans', `Share of ${a.detection.completed} completed scans (categories overlap)`]);
  for (const c of a.detection.categories) rows.push([c.label, c.count, fmtPct(share(c.count, a.detection.completed))]);
  rows.push([]);
  const q = a.review_queue;
  rows.push(['Review queue', 'Count']);
  rows.push(['Pending (now)', q.pending], ['In review (now)', q.in_review], ['Resolved in period', q.resolved], ['Requested in period', q.requested], ['Median resolution hours', q.median_resolution_hours]);
  rows.push([]);
  rows.push(['Alert', 'Severity', 'Detail']);
  for (const al of a.alerts) rows.push([al.title, al.severity, al.detail]);
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExportMenu({ data }: { data: AnalyticsOut | undefined }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="h-9 rounded-xl" disabled={!data} data-testid="export-button">
          <DownloadIcon /> Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <DropdownMenuLabel>Export this view</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => data && download(`verifyfeed-analytics-${data.period.start}_${data.period.end}.csv`, analyticsCsv(data), 'text/csv;charset=utf-8')} data-testid="export-csv">
          <FileSpreadsheetIcon /> Summary as CSV
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTimeout(() => window.print(), 50)}>
          <PrinterIcon /> Print or save as PDF
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ── Attention required ────────────────────────────────────────────────────
export const ALERT_META: Record<AnalyticsAlert['key'], { icon: typeof AlertOctagonIcon; to: string }> = {
  overdue_reviews: { icon: TimerOffIcon, to: '/admin/reviews?status=open' },
  failed_jobs: { icon: AlertOctagonIcon, to: '/admin/system?jobs=failed#jobs' },
  stale_jobs: { icon: ServerCogIcon, to: '/admin/system?jobs=stale#jobs' },
  processing_backlog: { icon: HourglassIcon, to: '/admin/system?jobs=queued#jobs' },
};
const SEVERITY = {
  critical: 'border-[#DC2626]/20 bg-[#DC2626]/[0.06] [&_.ic]:bg-[#DC2626]/12 [&_.ic]:text-[#DC2626] hover:border-[#DC2626]/35',
  warning: 'border-[#F59E0B]/25 bg-[#F59E0B]/[0.08] [&_.ic]:bg-[#F59E0B]/15 [&_.ic]:text-[#B45309] hover:border-[#F59E0B]/45',
  info: 'border-sky/25 bg-accent/70 [&_.ic]:bg-sky/15 [&_.ic]:text-royal hover:border-sky/45',
};

export function AttentionList({ alerts }: { alerts: AnalyticsAlert[] }) {
  if (!alerts.length) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-[#16A34A]/20 bg-[#16A34A]/[0.06] p-4 text-sm" data-testid="attention-clear">
        <CheckCircle2Icon className="size-5 text-[#16A34A]" aria-hidden />
        <span>
          <span className="font-semibold">Nothing needs attention.</span> No overdue reviews, failed jobs or backlog.
        </span>
      </div>
    );
  }
  return (
    <ul className="space-y-2.5" data-testid="attention-list">
      {alerts.map((al, i) => {
        const meta = ALERT_META[al.key];
        return (
          <motion.li key={al.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.06, duration: 0.4 }}>
            <Link to={meta.to} className={cn('group flex items-center gap-3 rounded-xl border p-3 transition-colors duration-200', SEVERITY[al.severity])} data-testid={`alert-${al.key}`}>
              <span className="ic flex size-9 shrink-0 items-center justify-center rounded-lg">
                <meta.icon className="size-[18px]" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{al.title}</span>
                <span className="block text-xs leading-snug text-muted-foreground">{al.detail}</span>
              </span>
              <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </motion.li>
        );
      })}
    </ul>
  );
}

// ── Activity ──────────────────────────────────────────────────────────────
export const ACTIVITY_KINDS: { value: ActivityKind | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'scans', label: 'Scans' },
  { value: 'reviews', label: 'Reviews' },
  { value: 'subscriptions', label: 'Subscriptions' },
  { value: 'accounts', label: 'Accounts' },
  { value: 'system', label: 'System' },
];
const KIND_META: Record<ActivityKind, { icon: typeof ScanSearchIcon; cls: string }> = {
  scans: { icon: ScanSearchIcon, cls: 'bg-accent text-royal' },
  reviews: { icon: ClipboardCheckIcon, cls: 'bg-[#16A34A]/10 text-[#15803D]' },
  subscriptions: { icon: CreditCardIcon, cls: 'bg-sky/12 text-deep' },
  accounts: { icon: UserPlusIcon, cls: 'bg-secondary text-muted-foreground' },
  system: { icon: ServerCogIcon, cls: 'bg-secondary text-muted-foreground' },
};

export function activityHref(item: ActivityItem): string | null {
  if (item.entity_type === 'case' && item.entity_id) return `/cases/${item.entity_id}`;
  if (item.entity_type === 'scan' && item.entity_id) return `/scans/${item.entity_id}`;
  if (item.entity_type === 'day' && item.entity_id) {
    const base = item.kind === 'reviews' ? '/admin/fact-checks' : item.kind === 'accounts' ? '/admin/users' : '/admin/scans';
    return `${base}?range=custom&start=${item.entity_id}&end=${item.entity_id}`;
  }
  if (item.kind === 'subscriptions') return '/admin/subscriptions';
  return null;
}

export function ActivityTable({ items, compact = false }: { items: ActivityItem[]; compact?: boolean }) {
  if (!items.length) return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No activity for this selection.</p>;
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm" data-testid="activity-table">
        <thead className="sr-only">
          <tr>
            <th>Type</th>
            <th>Activity</th>
            <th>Context</th>
            <th>When</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF3F9] dark:divide-border">
          {items.map((it) => {
            const meta = KIND_META[it.kind];
            const href = activityHref(it);
            return (
              <tr key={it.id} className="group transition-colors duration-150 hover:bg-[#F7FAFF] dark:hover:bg-secondary/50">
                <td className="w-12 py-3 pl-5">
                  <span className={cn('flex size-8 items-center justify-center rounded-lg', meta.cls)}>
                    <meta.icon className="size-4" aria-hidden />
                  </span>
                </td>
                <td className="py-3 pr-3 font-medium">
                  {href ? (
                    <Link to={href} className="hover:text-royal hover:underline">
                      {it.title}
                    </Link>
                  ) : (
                    it.title
                  )}
                </td>
                <td className={cn('py-3 pr-3 text-muted-foreground', compact && 'max-md:hidden')}>{it.context ?? '—'}</td>
                <td className="py-3 pr-5 text-right whitespace-nowrap text-muted-foreground">
                  <time dateTime={it.at} title={absoluteTime(it.at)}>
                    {relativeTime(it.at)}
                  </time>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}


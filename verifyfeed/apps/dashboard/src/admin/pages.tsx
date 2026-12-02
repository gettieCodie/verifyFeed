import type { ActivityKind, AnalyticsOut, ScanStatus } from '@verifyfeed/contracts';
import { Badge, Button, cn, DemoBillingNote, Label, relativeTime, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, sourceTypeMeta } from '@verifyfeed/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import {
  ActivityIcon,
  AlertTriangleIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  CreditCardIcon,
  GaugeIcon,
  HourglassIcon,
  LoaderIcon,
  PercentIcon,
  ScanSearchIcon,
  ServerCogIcon,
  TimerIcon,
  UserPlusIcon,
  UsersIcon,
  XCircleIcon,
  XIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMeta } from '../lib/queries';
import { useUi } from '../stores/session';
import { useScanFilters } from '../stores/filters';
import { DetectionBars, DonutBreakdown, HBarList, ReviewQueueBreakdown, ScanActivityChart, SeriesBars, typeItems } from './charts';
import { fmtDuration, fmtHours, fmtInt, fmtPct, fmtPeriod, share } from './format';
import { ACTIVITY_KINDS, ActivityTable, AnalyticsControls, AttentionList } from './panels';
import { useActivity, useAnalytics, useJobs, useSystemHealth } from './queries';
import { RANGES, useAdminPrefs, useAnalyticsParams } from './state';
import { CHART, ChangePill, CountUp, DataSourceBadge, KpiCard, PageTitle, Panel, PanelEmpty, PanelError, PanelHeader, PanelLoading, reveal, Segmented, ViewAllLink } from './ui';

// ── shared ────────────────────────────────────────────────────────────────
function useView() {
  const view = useAnalyticsParams();
  const query = useAnalytics(view.params);
  return { ...view, query };
}

/** Renders loading / error states once, then the page body with data. */
function WithData({ query, children, skeleton }: { query: UseQueryResult<AnalyticsOut, unknown>; children: (data: AnalyticsOut) => ReactNode; skeleton?: ReactNode }) {
  if (query.isPending) {
    return (
      skeleton ?? (
        <div className="space-y-5" aria-busy="true">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[150px] rounded-2xl" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-5">
            <Skeleton className="h-[380px] rounded-2xl lg:col-span-3" />
            <Skeleton className="h-[380px] rounded-2xl lg:col-span-2" />
          </div>
        </div>
      )
    );
  }
  if (query.isError) return <PanelError error={query.error} onRetry={() => query.refetch()} className="bg-card py-16" />;
  return (
    <div className={cn('transition-opacity duration-200', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isFetching}>
      {children(query.data)}
    </div>
  );
}

function Header({ title, subtitle, data }: { title: string; subtitle: string; data: AnalyticsOut | undefined }) {
  return (
    <div className="space-y-3">
      <PageTitle title={title} subtitle={subtitle}>
        <AnalyticsControls data={data} />
      </PageTitle>
      {data ? (
        <motion.div {...reveal(0, 1)} className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <DataSourceBadge data={data} />
          <span>{fmtPeriod(data.period)}</span>
          {data.comparison ? <span>· compared with {fmtPeriod(data.comparison)}</span> : null}
          <FilterChips />
        </motion.div>
      ) : null}
    </div>
  );
}

function FilterChips() {
  const { params, update } = useAnalyticsParams();
  const chips: [string, string][] = [];
  if (params.sourceType) chips.push(['type', `Type: ${sourceTypeMeta[params.sourceType].label}`]);
  if (params.status) chips.push(['status', `Status: ${params.status}`]);
  if (params.segment && params.segment !== 'all') chips.push(['segment', `Segment: ${params.segment}`]);
  return (
    <>
      {chips.map(([key, label]) => (
        <button key={key} type="button" onClick={() => update({ [key]: null })} className="inline-flex items-center gap-1 rounded-full border border-sky/30 bg-accent px-2 py-0.5 font-medium text-royal hover:border-sky" aria-label={`Remove filter ${label}`}>
          {label} <XIcon className="size-3" />
        </button>
      ))}
    </>
  );
}

function KpiGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
}

function Overdue({ n, hours }: { n: number; hours: number }) {
  return n ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#DC2626]/10 px-2 py-0.5 font-semibold text-[#B91C1C] dark:text-[#F87171]" title={`Waiting longer than ${hours} hours`}>
      <AlertTriangleIcon className="size-3" /> {n} overdue
    </span>
  ) : (
    <span className="text-muted-foreground">None overdue</span>
  );
}

function OverviewKpis({ data, linkTo }: { data: AnalyticsOut; linkTo: ReturnType<typeof useAnalyticsParams>['linkTo'] }) {
  const k = data.kpis;
  return (
    <KpiGrid>
      <KpiCard
        testId="kpi-total-scans"
        featured
        index={0}
        title="Total Scans"
        icon={ScanSearchIcon}
        value={<CountUp value={k.total_scans.value} format={fmtInt} />}
        footer={
          <>
            <ChangePill value={k.total_scans.change_pct} onDark />
            {data.comparison ? <span className="text-white/75">vs previous period</span> : null}
          </>
        }
        spark={k.total_scans.series}
        sparkColor="#FFFFFF"
        to={linkTo('/admin/scans', {}, ['range', 'start', 'end', 'compare', 'type', 'status', 'segment'])}
        info={data.definitions.total_scans}
      />
      <KpiCard
        testId="kpi-active-users"
        index={1}
        title="Active Users"
        icon={UsersIcon}
        value={<CountUp value={k.active_users.value} format={fmtInt} />}
        footer={
          <>
            <ChangePill value={k.active_users.change_pct} />
            {data.comparison ? <span className="text-muted-foreground">vs previous</span> : null}
          </>
        }
        spark={k.active_users.series}
        sparkColor={CHART.sky}
        to={linkTo('/admin/users')}
        info={data.definitions.active_users}
      />
      <KpiCard
        testId="kpi-pending-reviews"
        index={2}
        title="Pending Reviews"
        icon={ClipboardCheckIcon}
        value={<CountUp value={k.pending_reviews.value} format={fmtInt} />}
        footer={<Overdue n={k.pending_reviews.overdue} hours={k.pending_reviews.overdue_after_hours} />}
        spark={k.pending_reviews.series}
        sparkColor={CHART.amber}
        to="/admin/reviews?status=open"
        info={`${data.definitions.pending_reviews} Sparkline: new requests per day.`}
      />
      <KpiCard
        testId="kpi-failure-rate"
        index={3}
        title="Scan Failure Rate"
        icon={ServerCogIcon}
        value={k.failure_rate.value === null ? '—' : <CountUp value={k.failure_rate.value * 100} format={(n) => `${n.toFixed(1)}%`} />}
        footer={
          <>
            <ChangePill value={k.failure_rate.change_pp} unit="pp" good="down" />
            <span className="text-muted-foreground">
              {fmtInt(k.failure_rate.failed)} of {fmtInt(k.failure_rate.finished)}
            </span>
          </>
        }
        spark={k.failure_rate.series}
        sparkColor={CHART.sky}
        to="/admin/system"
        info={data.definitions.failure_rate}
      />
    </KpiGrid>
  );
}

function ActivityPanel({ data, onInterval, className, step = 2 }: { data: AnalyticsOut; onInterval: (i: AnalyticsOut['interval']) => void; className?: string; step?: number }) {
  return (
    <motion.div {...reveal(step)} className={className}>
      <Panel className="h-full">
        <PanelHeader title="Scan Activity" info={data.definitions.total_scans} />
        <ScanActivityChart data={data} onInterval={onInterval} />
      </Panel>
    </motion.div>
  );
}

function TypePanel({ data, linkTo, className, step = 2 }: { data: AnalyticsOut; linkTo: ReturnType<typeof useAnalyticsParams>['linkTo']; className?: string; step?: number }) {
  const total = data.by_type.reduce((a, b) => a + b.count, 0);
  return (
    <motion.div {...reveal(step, 1)} className={className}>
      <Panel className="flex h-full flex-col">
        <PanelHeader title="Scans by Content Type" />
        <div className="flex flex-1 items-center">
          {total ? <DonutBreakdown testId="type-donut" items={typeItems(data, (t) => linkTo('/admin/scans', { type: t }))} centerLabel="total scans" size={180} note="Select a type to open Scan Analytics filtered to it." /> : <PanelEmpty className="w-full" />}
        </div>
      </Panel>
    </motion.div>
  );
}

function DetectionPanel({ data, className, step = 3 }: { data: AnalyticsOut; className?: string; step?: number }) {
  return (
    <motion.div {...reveal(step)} className={className}>
      <Panel className="h-full">
        <PanelHeader title="Detection Results" info={data.definitions.detection} />
        <DetectionBars data={data} />
        <p className="mt-3 text-[11px] leading-snug text-muted-foreground">
          % of {fmtInt(data.detection.completed)} completed scans. Categories overlap, so they need not add up to 100%. Detector signals, not verified findings.
        </p>
      </Panel>
    </motion.div>
  );
}

function ReviewPanel({ data, className, step = 3 }: { data: AnalyticsOut; className?: string; step?: number }) {
  return (
    <motion.div {...reveal(step, 1)} className={className}>
      <Panel className="h-full">
        <PanelHeader title="Review Queue" info={`${data.definitions.review_queue} ${data.definitions.median_resolution}`} action={<ViewAllLink to="/admin/reviews">Manage</ViewAllLink>} />
        <ReviewQueueBreakdown data={data} linkFor={(s) => `/admin/reviews?status=${s}`} />
      </Panel>
    </motion.div>
  );
}

function AttentionPanel({ data, className, step = 3 }: { data: AnalyticsOut; className?: string; step?: number }) {
  return (
    <motion.div {...reveal(step, 2)} className={className}>
      <Panel className="h-full">
        <PanelHeader title="Attention Required" />
        <AttentionList alerts={data.alerts} />
      </Panel>
    </motion.div>
  );
}

function RecentActivityPanel({ step = 4 }: { step?: number }) {
  const [kind, setKind] = useState<ActivityKind | 'all'>('all');
  const activity = useActivity({ limit: 6, kind: kind === 'all' ? undefined : kind });
  return (
    <motion.div {...reveal(step)}>
      <Panel>
        <PanelHeader
          title="Recent Platform Activity"
          action={
            <div className="flex items-center gap-3">
              <Select value={kind} onValueChange={(v) => setKind(v as ActivityKind | 'all')}>
                <SelectTrigger className="h-8 w-36 rounded-lg text-xs" aria-label="Activity type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACTIVITY_KINDS.map((k) => (
                    <SelectItem key={k.value} value={k.value}>
                      {k.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ViewAllLink to={`/admin/activity${kind === 'all' ? '' : `?kind=${kind}`}`}>View All Activity</ViewAllLink>
            </div>
          }
        />
        {activity.isPending ? <PanelLoading /> : activity.isError ? <PanelError error={activity.error} onRetry={() => activity.refetch()} /> : <ActivityTable items={activity.data.items} compact />}
      </Panel>
    </motion.div>
  );
}

// ── Overview ──────────────────────────────────────────────────────────────
export function OverviewPage() {
  const { query, linkTo, update } = useView();
  return (
    <div className="space-y-5" data-testid="admin-overview">
      <Header title="Analytics Overview" subtitle="Platform performance, verification activity, and review status at a glance." data={query.data} />
      <WithData query={query}>
        {(data) => (
          <div className="space-y-5">
            <OverviewKpis data={data} linkTo={linkTo} />
            <div className="grid gap-5 lg:grid-cols-5">
              <ActivityPanel data={data} onInterval={(i) => update({ interval: i })} className="lg:col-span-3" />
              <TypePanel data={data} linkTo={linkTo} className="lg:col-span-2" />
            </div>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              <DetectionPanel data={data} />
              <ReviewPanel data={data} />
              <AttentionPanel data={data} className="md:col-span-2 xl:col-span-1" />
            </div>
            <RecentActivityPanel />
          </div>
        )}
      </WithData>
    </div>
  );
}

// ── Scan analytics ────────────────────────────────────────────────────────
const STATUS_COLOR: Record<ScanStatus, string> = { completed: CHART.green, failed: CHART.red, processing: CHART.royal, queued: CHART.amber };
const ASSESSMENT_LABEL: Record<string, string> = { signals_detected: 'Signals detected', inconclusive: 'Inconclusive', no_signals_found: 'No signals found', insufficient_evidence: 'Insufficient evidence' };
const ASSESSMENT_COLOR: Record<string, string> = { signals_detected: CHART.deep, inconclusive: CHART.gray, no_signals_found: CHART.sky, insufficient_evidence: '#CBD5E1' };

export function ScanAnalyticsPage() {
  const { query, linkTo, update } = useView();
  return (
    <div className="space-y-5" data-testid="admin-scans">
      <Header title="Scan Analytics" subtitle="Volume, content types, processing outcomes and detector signals." data={query.data} />
      <WithData query={query}>
        {(data) => {
          const k = data.kpis;
          const completed = data.by_status.find((s) => s.status === 'completed')?.count ?? 0;
          return (
            <div className="space-y-5">
              <KpiGrid>
                <KpiCard featured index={0} title="Total Scans" icon={ScanSearchIcon} value={<CountUp value={k.total_scans.value} format={fmtInt} />} footer={<ChangePill value={k.total_scans.change_pct} onDark />} spark={k.total_scans.series} sparkColor="#fff" />
                <KpiCard index={1} title="Completed" icon={CheckCircle2Icon} value={<CountUp value={completed} format={fmtInt} />} footer={<span className="text-muted-foreground">{fmtPct(share(completed, k.total_scans.value))} of submitted</span>} />
                <KpiCard index={2} title="Failed" icon={XCircleIcon} value={<CountUp value={k.failure_rate.failed} format={fmtInt} />} footer={<span className="text-muted-foreground">{fmtPct(k.failure_rate.value, 2)} failure rate</span>} spark={k.failure_rate.series} sparkColor={CHART.sky} to="/admin/system?jobs=failed#jobs" />
                <KpiCard index={3} title="Active Users" icon={UsersIcon} value={<CountUp value={k.active_users.value} format={fmtInt} />} footer={<ChangePill value={k.active_users.change_pct} />} spark={k.active_users.series} sparkColor={CHART.sky} />
              </KpiGrid>
              <div className="grid gap-5 lg:grid-cols-5">
                <ActivityPanel data={data} onInterval={(i) => update({ interval: i })} className="lg:col-span-3" />
                <TypePanel data={data} linkTo={linkTo} className="lg:col-span-2" />
              </div>
              <div className="grid gap-5 lg:grid-cols-3">
                <DetectionPanel data={data} />
                <motion.div {...reveal(3, 1)}>
                  <Panel className="h-full">
                    <PanelHeader title="Outcomes" info="Assessments of completed scans. These summarise detector signals; they are not verdicts about the content." />
                    <HBarList testId="assessments" items={data.by_assessment.map((a) => ({ key: a.assessment, label: ASSESSMENT_LABEL[a.assessment] ?? a.assessment, count: a.count, color: ASSESSMENT_COLOR[a.assessment] ?? CHART.gray }))} />
                  </Panel>
                </motion.div>
                <motion.div {...reveal(3, 2)}>
                  <Panel className="h-full">
                    <PanelHeader title="Processing Status" info="All scans submitted in the period, by current status. Ignores the status filter." />
                    <HBarList
                      testId="statuses"
                      items={data.by_status.map((s) => ({ key: s.status, label: s.status[0]!.toUpperCase() + s.status.slice(1), count: s.count, color: STATUS_COLOR[s.status], to: linkTo('/admin/scans', { status: s.status }) }))}
                    />
                  </Panel>
                </motion.div>
              </div>
            </div>
          );
        }}
      </WithData>
    </div>
  );
}

// ── Fact-check analytics ──────────────────────────────────────────────────
const RESOLUTION_LABEL: Record<string, string> = { accurate: 'Accurate', missing_context: 'Missing context', misleading: 'Misleading', false: 'False', manipulated_media: 'Manipulated media', unverifiable: 'Unverifiable' };

export function FactCheckAnalyticsPage() {
  const { query } = useView();
  return (
    <div className="space-y-5" data-testid="admin-fact-checks">
      <Header title="Fact-Check Analytics" subtitle="Review backlog, throughput and outcomes of human fact-checking." data={query.data} />
      <WithData query={query}>
        {(data) => {
          const q = data.review_queue;
          const pk = data.kpis.pending_reviews;
          const resolvedChange = q.previous_resolved ? ((q.resolved - q.previous_resolved) / q.previous_resolved) * 100 : null;
          const medianChange = q.median_resolution_hours !== null && q.previous_median_resolution_hours ? ((q.median_resolution_hours - q.previous_median_resolution_hours) / q.previous_median_resolution_hours) * 100 : null;
          return (
            <div className="space-y-5">
              <KpiGrid>
                <KpiCard featured index={0} title="Pending Reviews" icon={ClipboardCheckIcon} value={<CountUp value={q.pending} format={fmtInt} />} footer={<span className="text-white/80">{pk.overdue} overdue · waiting now</span>} to="/admin/reviews?status=open" />
                <KpiCard index={1} title="In Review" icon={LoaderIcon} value={<CountUp value={q.in_review} format={fmtInt} />} footer={<span className="text-muted-foreground">Assigned to a reviewer now</span>} to="/admin/reviews?status=in_review" />
                <KpiCard index={2} title="Resolved" icon={CheckCircle2Icon} value={<CountUp value={q.resolved} format={fmtInt} />} footer={<ChangePill value={data.comparison ? resolvedChange : null} />} to="/admin/reviews?status=resolved" />
                <KpiCard index={3} title="Median Resolution" icon={TimerIcon} value={fmtHours(q.median_resolution_hours)} footer={<ChangePill value={data.comparison ? medianChange : null} good="down" />} info={data.definitions.median_resolution} />
              </KpiGrid>
              <div className="grid gap-5 lg:grid-cols-5">
                <motion.div {...reveal(2)} className="lg:col-span-3">
                  <Panel className="h-full">
                    <PanelHeader title="Fact-Check Requests" action={<span className="text-xs text-muted-foreground">{fmtInt(q.requested)} in period</span>} />
                    <SeriesBars data={data} series={pk.series} label="Requests" color={CHART.amber} height={260} />
                  </Panel>
                </motion.div>
                <ReviewPanel data={data} className="lg:col-span-2" step={2} />
              </div>
              <div className="grid gap-5 lg:grid-cols-2">
                <motion.div {...reveal(3)}>
                  <Panel className="h-full">
                    <PanelHeader title="Resolutions" info="Outcomes recorded by reviewers for cases resolved in the period." />
                    {q.resolutions.length ? (
                      <HBarList items={q.resolutions.map((r, i) => ({ key: r.resolution, label: RESOLUTION_LABEL[r.resolution] ?? r.resolution, count: r.count, color: [CHART.deep, CHART.royal, CHART.sky, CHART.electric, '#7DB8EE', CHART.gray][i % 6]! }))} />
                    ) : (
                      <PanelEmpty title="No cases resolved in this period" />
                    )}
                  </Panel>
                </motion.div>
                <AttentionPanel data={{ ...data, alerts: data.alerts.filter((a) => a.key === 'overdue_reviews') }} />
              </div>
            </div>
          );
        }}
      </WithData>
    </div>
  );
}

// ── User analytics ────────────────────────────────────────────────────────
export function UserAnalyticsPage() {
  const { query, linkTo } = useView();
  return (
    <div className="space-y-5" data-testid="admin-users">
      <Header title="User Analytics" subtitle="Accounts, activity and plan segments. Aggregates only; no individual user data is shown." data={query.data} />
      <WithData query={query}>
        {(data) => {
          const u = data.users;
          const newChange = u.previous_new ? ((u.new - u.previous_new) / u.previous_new) * 100 : null;
          return (
            <div className="space-y-5">
              <KpiGrid>
                <KpiCard featured index={0} title="Total Accounts" icon={UsersIcon} value={<CountUp value={u.total} format={fmtInt} />} footer={<span className="text-white/80">Active accounts on the platform</span>} />
                <KpiCard index={1} title="Active Users" icon={ActivityIcon} value={<CountUp value={u.active} format={fmtInt} />} footer={<ChangePill value={data.kpis.active_users.change_pct} />} spark={data.kpis.active_users.series} sparkColor={CHART.sky} info={data.definitions.active_users} />
                <KpiCard index={2} title="New Accounts" icon={UserPlusIcon} value={<CountUp value={u.new} format={fmtInt} />} footer={<ChangePill value={data.comparison ? newChange : null} />} spark={u.new_series} sparkColor={CHART.royal} />
                <KpiCard index={3} title="On a Paid Plan" icon={PercentIcon} value={fmtPct(share(u.by_segment.paid ?? 0, (u.by_segment.paid ?? 0) + (u.by_segment.free ?? 0)))} footer={<span className="text-muted-foreground">of submitter accounts</span>} to="/admin/subscriptions" />
              </KpiGrid>
              <div className="grid gap-5 lg:grid-cols-5">
                <motion.div {...reveal(2)} className="lg:col-span-3">
                  <Panel className="h-full">
                    <PanelHeader title="New Accounts" />
                    <SeriesBars data={data} series={u.new_series} label="New accounts" height={260} />
                  </Panel>
                </motion.div>
                <motion.div {...reveal(2, 1)} className="lg:col-span-2">
                  <Panel className="h-full">
                    <PanelHeader title="Segments" info={data.definitions.segments} />
                    <DonutBreakdown
                      testId="segments"
                      centerLabel="accounts"
                      items={[
                        { key: 'free', label: 'Free plan', count: u.by_segment.free ?? 0, color: CHART.sky, to: linkTo('/admin/scans', { segment: 'free' }) },
                        { key: 'paid', label: 'Paid plans', count: u.by_segment.paid ?? 0, color: CHART.deep, to: linkTo('/admin/scans', { segment: 'paid' }) },
                        { key: 'staff', label: 'Staff', count: u.by_segment.staff ?? 0, color: CHART.electric, to: linkTo('/admin/scans', { segment: 'staff' }) },
                      ]}
                      note="Select a segment to see its scan activity."
                    />
                  </Panel>
                </motion.div>
              </div>
              <motion.div {...reveal(3)}>
                <Panel>
                  <PanelHeader title="Accounts by Role" info="Roles are enforced by the server. Only administrators can open these analytics." />
                  <HBarList
                    items={[
                      { key: 'submitter', label: 'Submitters', count: u.by_role.submitter ?? 0, color: CHART.sky },
                      { key: 'reviewer', label: 'Fact-check reviewers', count: u.by_role.reviewer ?? 0, color: CHART.royal },
                      { key: 'admin', label: 'Platform administrators', count: u.by_role.admin ?? 0, color: CHART.deep },
                    ]}
                  />
                </Panel>
              </motion.div>
            </div>
          );
        }}
      </WithData>
    </div>
  );
}

// ── Subscription analytics ────────────────────────────────────────────────
export function SubscriptionAnalyticsPage() {
  const { query } = useView();
  return (
    <div className="space-y-5" data-testid="admin-subscriptions">
      <Header title="Subscription Analytics" subtitle="Paid plans, sign-ups and cancellations." data={query.data} />
      <DemoBillingNote />
      <WithData query={query}>
        {(data) => {
          const s = data.subscriptions;
          const pct = (v: number, p: number | null) => (data.comparison && p ? ((v - p) / p) * 100 : null);
          return (
            <div className="space-y-5">
              <KpiGrid>
                <KpiCard featured index={0} title="Active Paid Plans" icon={CreditCardIcon} value={<CountUp value={s.active_paid} format={fmtInt} />} footer={<span className="text-white/80">In force now</span>} />
                <KpiCard index={1} title="New Subscriptions" icon={UserPlusIcon} value={<CountUp value={s.new} format={fmtInt} />} footer={<ChangePill value={pct(s.new, s.previous_new)} />} spark={s.new_series} sparkColor={CHART.royal} />
                <KpiCard index={2} title="Cancellations" icon={XCircleIcon} value={<CountUp value={s.canceled} format={fmtInt} />} footer={<ChangePill value={pct(s.canceled, s.previous_canceled)} good="down" />} />
                <KpiCard index={3} title="Scheduled to End" icon={HourglassIcon} value={<CountUp value={s.canceling} format={fmtInt} />} footer={<span className="text-muted-foreground">Canceled, active until period end</span>} />
              </KpiGrid>
              <div className="grid gap-5 lg:grid-cols-5">
                <motion.div {...reveal(2)} className="lg:col-span-3">
                  <Panel className="h-full">
                    <PanelHeader title="New Subscriptions" />
                    <SeriesBars data={data} series={s.new_series} label="New subscriptions" height={260} />
                  </Panel>
                </motion.div>
                <motion.div {...reveal(2, 1)} className="lg:col-span-2">
                  <Panel className="h-full">
                    <PanelHeader title="Paid Plans" />
                    <DonutBreakdown testId="plans" centerLabel="paid plans" items={s.by_plan.map((p, i) => ({ key: p.plan_id, label: p.name, count: p.count, color: [CHART.deep, CHART.sky, CHART.electric][i % 3]! }))} />
                  </Panel>
                </motion.div>
              </div>
              <p className="text-xs text-muted-foreground">Revenue is not shown: billing is a demonstration, prices are illustrative and no payments are processed.</p>
            </div>
          );
        }}
      </WithData>
    </div>
  );
}

// ── System health ─────────────────────────────────────────────────────────
const COMPONENT_STATUS = {
  ok: { label: 'Operational', cls: 'bg-[#16A34A]/10 text-[#15803D]', dot: 'bg-[#16A34A]' },
  degraded: { label: 'Degraded', cls: 'bg-[#F59E0B]/12 text-[#B45309]', dot: 'bg-[#F59E0B]' },
  down: { label: 'Down', cls: 'bg-[#DC2626]/10 text-[#B91C1C]', dot: 'bg-[#DC2626]' },
  not_monitored: { label: 'Not monitored', cls: 'bg-secondary text-muted-foreground', dot: 'bg-muted-foreground' },
} as const;
type JobFilter = 'all' | 'queued' | 'processing' | 'stale' | 'failed';

export function SystemHealthPage() {
  const health = useSystemHealth();
  const [sp, setSp] = useSearchParams();
  const jobFilter = (['queued', 'processing', 'stale', 'failed'] as const).find((s) => s === sp.get('jobs')) ?? 'all';
  const jobs = useJobs({ status: jobFilter === 'all' ? undefined : jobFilter, limit: 50 });
  return (
    <div className="space-y-5" data-testid="admin-system">
      <PageTitle title="System Health" subtitle="Service checks, processing jobs and failures.">
        {health.data ? (
          <span className="text-xs text-muted-foreground">
            Checked {relativeTime(health.data.checked_at)} · refreshes every 30 s
          </span>
        ) : null}
      </PageTitle>
      {health.isPending ? (
        <PanelLoading />
      ) : health.isError ? (
        <PanelError error={health.error} onRetry={() => health.refetch()} />
      ) : (
        <>
          <motion.div {...reveal(1)}>
            <Panel className={cn('flex flex-wrap items-center gap-4', health.data.status === 'operational' ? 'border-[#16A34A]/25' : 'border-[#F59E0B]/35')}>
              <span className={cn('flex size-11 items-center justify-center rounded-2xl', health.data.status === 'operational' ? 'bg-[#16A34A]/10 text-[#16A34A]' : 'bg-[#F59E0B]/12 text-[#B45309]')}>
                {health.data.status === 'operational' ? <CheckCircle2Icon className="size-6" /> : <AlertTriangleIcon className="size-6" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold">{health.data.status === 'operational' ? 'All Systems Operational' : health.data.status === 'degraded' ? 'Degraded performance' : 'Service disruption'}</p>
                <p className="text-sm text-muted-foreground">
                  {health.data.uptime.percent !== null ? `${health.data.uptime.percent}% uptime over the last ${health.data.uptime.window_days} days. ` : ''}
                  {health.data.uptime.note}
                </p>
              </div>
              {health.data.data_source === 'demo' ? <Badge tone="simulated">Demo data</Badge> : <Badge tone="clear">Live checks</Badge>}
            </Panel>
          </motion.div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {health.data.components.map((c, i) => {
              const st = COMPONENT_STATUS[c.status];
              return (
                <motion.div key={c.key} {...reveal(2, i)}>
                  <Panel className="h-full">
                    <div className="flex items-center gap-2">
                      <span className={cn('size-2 rounded-full', st.dot)} />
                      <p className="text-sm font-semibold">{c.name}</p>
                    </div>
                    <span className={cn('mt-3 inline-block rounded-full px-2 py-0.5 text-xs font-semibold', st.cls)}>{st.label}</span>
                    <p className="mt-2 text-xs text-muted-foreground">{c.detail}</p>
                    {c.latency_ms !== null && c.latency_ms !== undefined ? <p className="mt-1 text-xs text-muted-foreground tabular-nums">{c.latency_ms} ms</p> : null}
                  </Panel>
                </motion.div>
              );
            })}
          </div>
          <KpiGrid>
            <KpiCard index={0} title="Waiting" icon={HourglassIcon} value={fmtInt(health.data.jobs.queued)} footer={<span className="text-muted-foreground">Oldest: {fmtDuration(health.data.jobs.oldest_queued_seconds)}</span>} />
            <KpiCard index={1} title="Running" icon={LoaderIcon} value={fmtInt(health.data.jobs.processing)} footer={<span className="text-muted-foreground">{health.data.jobs.stale} stalled</span>} />
            <KpiCard index={2} title="Failed (24 h)" icon={XCircleIcon} value={fmtInt(health.data.jobs.failed_24h)} footer={<span className="text-muted-foreground">{fmtInt(health.data.jobs.completed_24h)} completed</span>} />
            <KpiCard index={3} title="Avg. Processing" icon={GaugeIcon} value={health.data.jobs.avg_duration_ms_24h === null ? '—' : fmtDuration(health.data.jobs.avg_duration_ms_24h / 1000)} footer={<span className="text-muted-foreground">Completed jobs, last 24 h</span>} />
          </KpiGrid>
        </>
      )}
      <motion.div {...reveal(3)} id="jobs" className="scroll-mt-24">
        <Panel>
          <PanelHeader
            title="Processing Jobs"
            action={
              <Segmented<JobFilter>
                label="Job status"
                size="xs"
                value={jobFilter}
                onChange={(v) => setSp(v === 'all' ? {} : { jobs: v }, { replace: true })}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'queued', label: 'Waiting' },
                  { value: 'processing', label: 'Running' },
                  { value: 'stale', label: 'Stalled' },
                  { value: 'failed', label: 'Failed' },
                ]}
              />
            }
          />
          {jobs.isPending ? (
            <PanelLoading />
          ) : jobs.isError ? (
            <PanelError error={jobs.error} onRetry={() => jobs.refetch()} />
          ) : jobs.data.items.length === 0 ? (
            <PanelEmpty title="No jobs in this state" hint="Queued, running, stalled and recently failed jobs appear here." />
          ) : (
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm" data-testid="jobs-table">
                <thead className="border-y bg-secondary/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2 font-medium">Job</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Attempts</th>
                    <th className="px-3 py-2 font-medium">Error</th>
                    <th className="px-5 py-2 text-right font-medium">Age</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {jobs.data.items.map((j) => (
                    <tr key={j.id} className="hover:bg-[#F7FAFF] dark:hover:bg-secondary/50">
                      <td className="px-5 py-2.5 font-mono text-xs">{j.id.slice(0, 8)}</td>
                      <td className="px-3 py-2.5">{sourceTypeMeta[j.source_type].label}</td>
                      <td className="px-3 py-2.5">
                        <Badge tone={j.status === 'failed' ? 'signal' : j.status === 'stale' ? 'caution' : j.status === 'queued' ? 'neutral' : 'primary'}>{j.status === 'stale' ? 'stalled' : j.status}</Badge>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums">{j.attempts}</td>
                      <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">{j.error_code ?? '—'}</td>
                      <td className="px-5 py-2.5 text-right text-muted-foreground tabular-nums">{fmtDuration(j.age_seconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="px-5 pt-3 text-xs text-muted-foreground">
                Showing {jobs.data.items.length} of {fmtInt(jobs.data.total)}. Job rows carry no user information.
              </p>
            </div>
          )}
        </Panel>
      </motion.div>
    </div>
  );
}

// ── All activity ──────────────────────────────────────────────────────────
const PAGE = 25;
export function ActivityPage() {
  const [sp, setSp] = useSearchParams();
  const kind = (ACTIVITY_KINDS.find((k) => k.value === sp.get('kind'))?.value ?? 'all') as ActivityKind | 'all';
  const order = sp.get('order') === 'asc' ? 'asc' : 'desc';
  const page = Math.max(0, Number(sp.get('page') ?? 0) || 0);
  const activity = useActivity({ kind: kind === 'all' ? undefined : kind, order, limit: PAGE, offset: page * PAGE });
  const set = (patch: Record<string, string | null>) =>
    setSp((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) if (v === null) next.delete(k);
      else next.set(k, v);
      return next;
    });
  const total = activity.data?.total ?? 0;
  return (
    <div className="space-y-5" data-testid="admin-activity">
      <PageTitle title="Platform Activity" subtitle="Daily scan roll-ups, review actions, subscriptions and system events from the last 90 days.">
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <div className="max-w-full overflow-x-auto">
            <Segmented label="Event type" value={kind} options={ACTIVITY_KINDS} onChange={(v) => set({ kind: v === 'all' ? null : v, page: null })} />
          </div>
          <Select value={order} onValueChange={(v) => set({ order: v === 'desc' ? null : v, page: null })}>
            <SelectTrigger className="h-9 w-36 rounded-xl" aria-label="Sort">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="desc">Newest first</SelectItem>
              <SelectItem value="asc">Oldest first</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </PageTitle>
      <motion.div {...reveal(1)}>
        <Panel>
          {activity.isPending ? <PanelLoading /> : activity.isError ? <PanelError error={activity.error} onRetry={() => activity.refetch()} /> : <ActivityTable items={activity.data.items} />}
          <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {total ? `${page * PAGE + 1}–${Math.min(total, (page + 1) * PAGE)} of ${fmtInt(total)}` : ''}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => set({ page: page - 1 ? String(page - 1) : null })}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={(page + 1) * PAGE >= total} onClick={() => set({ page: String(page + 1) })}>
                Next
              </Button>
            </div>
          </div>
        </Panel>
      </motion.div>
    </div>
  );
}

// ── Settings ──────────────────────────────────────────────────────────────
export function AdminSettingsPage() {
  const prefs = useAdminPrefs();
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const meta = useMeta();
  const analytics = useAnalytics({ compare: 'none' });
  const row = (label: string, value: ReactNode) => (
    <div className="flex items-center justify-between gap-4 py-2.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
  return (
    <div className="space-y-5" data-testid="admin-settings">
      <PageTitle title="Settings" subtitle="Your dashboard defaults and the platform configuration." />
      <div className="grid gap-5 lg:grid-cols-2">
        <motion.div {...reveal(1)}>
          <Panel className="h-full space-y-4">
            <PanelHeader title="Dashboard defaults" info="Saved in this browser. Links with explicit filters still open exactly as shared." className="mb-0" />
            {(
              [
                ['Default date range', prefs.range, RANGES.filter((r) => r.value !== 'custom').map((r) => [r.value, r.label]), (v: string) => prefs.set({ range: v as typeof prefs.range })],
                ['Default comparison', prefs.compare, [['previous', 'Previous equivalent period'], ['none', 'No comparison']], (v: string) => prefs.set({ compare: v as typeof prefs.compare })],
                ['Default aggregation', prefs.interval, [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']], (v: string) => prefs.set({ interval: v as typeof prefs.interval })],
                ['Theme', theme, [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], (v: string) => setTheme(v as typeof theme)],
              ] as const
            ).map(([label, value, options, onChange]) => (
              <div key={label} className="grid items-center gap-1.5 sm:grid-cols-[1fr_220px]">
                <Label>{label}</Label>
                <Select value={value} onValueChange={onChange}>
                  <SelectTrigger className="h-9 rounded-xl" aria-label={label}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {options.map(([v, l]) => (
                      <SelectItem key={v} value={v}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </Panel>
        </motion.div>
        <motion.div {...reveal(1, 1)}>
          <Panel className="h-full">
            <PanelHeader title="Platform configuration" info="Read-only. Set through server environment variables." />
            <div className="divide-y">
              {row('Analysis mode', meta.data ? (meta.data.analysis_mode === 'demo' ? 'Demo engine (simulated results)' : 'Real detectors') : '…')}
              {row('Job queue', meta.data?.queue_backend ?? '…')}
              {row('Media storage', meta.data?.storage_backend ?? '…')}
              {row('Scan retention', meta.data ? `${meta.data.retention_days} days (default)` : '…')}
              {row('Review overdue after', analytics.data ? `${analytics.data.definitions.overdue_after_hours} hours` : '…')}
              {row('Self-registration', meta.data ? (meta.data.allow_registration ? 'Allowed' : 'Disabled') : '…')}
            </div>
          </Panel>
        </motion.div>
      </div>
      <motion.div {...reveal(2)}>
        <Panel>
          <PanelHeader title="Access control" />
          <p className="text-sm leading-relaxed text-muted-foreground">
            Platform analytics, subscription metrics and system health require the <span className="font-medium text-foreground">admin</span> role. The API checks the role on every request; hiding navigation is not the security boundary. Fact-check
            reviewers can work the queue; regular users see only their own scans. Admin endpoints return aggregates and never include email addresses.
          </p>
          <Link to="/audit" className="mt-3 inline-block text-sm font-semibold text-royal hover:underline">
            Open the audit log
          </Link>
        </Panel>
      </motion.div>
    </div>
  );
}

// ── Reused workspace pages inside the admin shell ─────────────────────────
export function AdminReportsPage({ children }: { children: ReactNode }) {
  const setScope = useScanFilters((s) => s.setScope);
  useEffect(() => setScope('all'), [setScope]);
  return <>{children}</>;
}

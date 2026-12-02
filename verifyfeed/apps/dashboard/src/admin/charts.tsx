import type {
  AnalyticsInterval,
  AnalyticsOut,
  SourceType,
} from "@verifyfeed/contracts";
import { cn, sourceTypeMeta } from "@verifyfeed/ui";
import { ChevronRightIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  Pie,
  PieChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";
import type {
  NameType,
  ValueType,
} from "recharts/types/component/DefaultTooltipContent";
import { fmtBucket, fmtHours, fmtInt, fmtPct, share } from "./format";
import { CHART, ChangePill, CountUp, Segmented } from "./ui";

/** Animate charts on first appearance only, never on hover or filter changes. */
function useFirstAnimation() {
  const reduced = useReducedMotion();
  const [done, setDone] = useState(false);
  return { active: !reduced && !done, onEnd: () => setDone(true) };
}

function ChartTooltip({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: string; color?: string; dashed?: boolean }[];
}) {
  return (
    <div className="min-w-40 rounded-xl border border-[#E5EDF7] bg-card/95 px-3 py-2.5 text-xs shadow-elevated backdrop-blur dark:border-border">
      <p className="mb-1.5 font-semibold text-navy dark:text-foreground">
        {title}
      </p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 py-0.5">
          {r.color ? (
            <span
              className={cn("h-0.5 w-3 rounded-full", r.dashed && "opacity-60")}
              style={{ background: r.color }}
            />
          ) : null}
          <span className="text-muted-foreground">{r.label}</span>
          <span className="ml-auto pl-3 font-semibold tabular-nums">
            {r.value}
          </span>
        </p>
      ))}
    </div>
  );
}

// ── Scan activity ─────────────────────────────────────────────────────────
export function ScanActivityChart({
  data,
  onInterval,
  height = 280,
}: {
  data: AnalyticsOut;
  onInterval: (i: AnalyticsInterval) => void;
  height?: number;
}) {
  const anim = useFirstAnimation();
  const rows = data.activity.map((p) => ({ ...p }));
  const hasPrev = data.comparison !== null;
  // The last bucket is still filling up when the period ends today; mark it instead of letting the drop mislead.
  const today = new Date().toISOString().slice(0, 10);
  const partial =
    data.period.end >= today && rows.length > 1
      ? rows[rows.length - 1]!.start
      : null;
  const empty = rows.every((r) => r.scans === 0);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-royal" /> Scans
          </span>
          {hasPrev ? (
            <span className="flex items-center gap-1.5">
              <span className="h-0 w-4 border-t-2 border-dashed border-[#94A3B8]" />{" "}
              Previous period
            </span>
          ) : null}
        </div>
        <div className="ml-auto">
          <Segmented
            label="Aggregation"
            value={data.interval}
            onChange={onInterval}
            options={[
              { value: "day", label: "Daily" },
              { value: "week", label: "Weekly" },
              { value: "month", label: "Monthly" },
            ]}
          />
        </div>
      </div>
      {empty ? (
        <div
          className="flex items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground"
          style={{ height }}
        >
          No scans in this period.
        </div>
      ) : (
        <div style={{ height }} data-testid="scan-activity-chart">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={rows}
              margin={{ top: 8, right: 8, bottom: 0, left: -8 }}
            >
              <defs>
                <linearGradient id="vf-activity" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={CHART.royal}
                    stopOpacity={0.24}
                  />
                  <stop
                    offset="100%"
                    stopColor={CHART.royal}
                    stopOpacity={0.01}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis
                dataKey="start"
                tickFormatter={(v: string) => fmtBucket(v, data.interval)}
                tick={{ fontSize: 11, fill: CHART.axis }}
                tickLine={false}
                axisLine={{ stroke: CHART.grid }}
                minTickGap={24}
              />
              <YAxis
                tick={{ fontSize: 11, fill: CHART.axis }}
                tickLine={false}
                axisLine={false}
                width={48}
                tickFormatter={(v: number) =>
                  v >= 1000
                    ? `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)}k`
                    : String(v)
                }
              />
              <Tooltip
                cursor={{
                  stroke: CHART.royal,
                  strokeWidth: 1,
                  strokeOpacity: 0.35,
                }}
                content={(p: TooltipContentProps<ValueType, NameType>) => {
                  const row = p.payload?.[0]?.payload as
                    (typeof rows)[number] | undefined;
                  if (!p.active || !row) return null;
                  return (
                    <ChartTooltip
                      title={`${fmtBucket(row.start, data.interval, true)}${row.start === partial ? " · in progress" : ""}`}
                      rows={[
                        {
                          label: "Scans",
                          value: fmtInt(row.scans),
                          color: CHART.royal,
                        },
                        ...(row.previous !== null && row.previous !== undefined
                          ? [
                              {
                                label: "Previous period",
                                value: fmtInt(row.previous),
                                color: CHART.gray,
                                dashed: true,
                              },
                            ]
                          : []),
                      ]}
                    />
                  );
                }}
              />
              {partial ? (
                <ReferenceArea
                  x1={rows[rows.length - 2]!.start}
                  x2={partial}
                  fill={CHART.grid}
                  fillOpacity={0.7}
                  strokeOpacity={0}
                  label={{
                    value: "In progress",
                    position: "insideTopRight",
                    fontSize: 10,
                    fill: CHART.axis,
                  }}
                />
              ) : null}
              {hasPrev ? (
                <Line
                  type="monotone"
                  dataKey="previous"
                  stroke={CHART.gray}
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={anim.active}
                  animationDuration={900}
                />
              ) : null}
              <Area
                type="monotone"
                dataKey="scans"
                stroke={CHART.royal}
                strokeWidth={2.25}
                fill="url(#vf-activity)"
                dot={false}
                activeDot={{
                  r: 4.5,
                  fill: CHART.royal,
                  stroke: "#fff",
                  strokeWidth: 2,
                }}
                isAnimationActive={anim.active}
                animationDuration={900}
                animationEasing="ease-out"
                onAnimationEnd={anim.onEnd}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

// ── Donut (shared) ────────────────────────────────────────────────────────
export interface DonutItem {
  key: string;
  label: string;
  count: number;
  color: string;
  icon?: typeof ChevronRightIcon;
  to?: string;
}

export function DonutBreakdown({
  items,
  centerLabel,
  size = 168,
  testId,
  note,
}: {
  items: DonutItem[];
  centerLabel: string;
  size?: number;
  testId?: string;
  note?: ReactNode;
}) {
  const anim = useFirstAnimation();
  const [hover, setHover] = useState<string | null>(null);
  const total = items.reduce((a, b) => a + b.count, 0);
  const active = items.find((i) => i.key === hover);
  return (
    <div className="@container w-full">
      <div
        className="flex flex-col items-center gap-5 @[22rem]:flex-row @[22rem]:gap-6"
        data-testid={testId}
      >
        <div
          className="relative shrink-0"
          style={{ width: size, height: size }}
        >
          {total > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={items}
                  dataKey="count"
                  nameKey="label"
                  innerRadius={size * 0.34}
                  outerRadius={size * 0.48}
                  paddingAngle={
                    items.filter((i) => i.count > 0).length > 1 ? 2 : 0
                  }
                  cornerRadius={4}
                  stroke="none"
                  startAngle={90}
                  endAngle={-270}
                  isAnimationActive={anim.active}
                  animationDuration={800}
                  onAnimationEnd={anim.onEnd}
                  onMouseEnter={(_, i) => setHover(items[i]?.key ?? null)}
                  onMouseLeave={() => setHover(null)}
                >
                  {items.map((it) => (
                    <Cell
                      key={it.key}
                      fill={it.color}
                      opacity={hover && hover !== it.key ? 0.35 : 1}
                      style={{
                        transition: "opacity 180ms",
                        cursor: it.to ? "pointer" : "default",
                      }}
                    />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="size-full rounded-full border-[14px] border-muted" />
          )}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-semibold tracking-tight tabular-nums text-navy dark:text-foreground">
              {active ? (
                fmtInt(active.count)
              ) : (
                <CountUp value={total} format={fmtInt} />
              )}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {active
                ? `${fmtPct(share(active.count, total))} · ${active.label}`
                : centerLabel}
            </span>
          </div>
        </div>
        <ul className="w-full min-w-0 flex-1 space-y-1">
          {items.map((it) => {
            const Icon = it.icon;
            const content = (
              <>
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: it.color }}
                />
                {Icon ? (
                  <Icon
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                ) : null}
                <span className="min-w-[4.5rem] flex-1 leading-tight">
                  <span className="block truncate font-medium">{it.label}</span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {fmtInt(it.count)}
                  </span>
                </span>
                <span className="shrink-0 text-right text-sm font-semibold tabular-nums">
                  {fmtPct(share(it.count, total))}
                </span>
                {it.to ? (
                  <ChevronRightIcon
                    className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                ) : null}
              </>
            );
            const cls = cn(
              "group flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm transition-colors duration-200",
              hover === it.key && "bg-accent/70",
              it.to && "hover:bg-accent/70",
            );
            return (
              <li
                key={it.key}
                onMouseEnter={() => setHover(it.key)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(it.key)}
                onBlur={() => setHover(null)}
              >
                {it.to ? (
                  <Link
                    to={it.to}
                    className={cls}
                    data-testid={`${testId}-${it.key}`}
                  >
                    {content}
                  </Link>
                ) : (
                  <div className={cls}>{content}</div>
                )}
              </li>
            );
          })}
          {note ? (
            <li className="px-2 pt-1 text-[11px] leading-snug text-muted-foreground">
              {note}
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}

export const TYPE_COLORS: Record<string, string> = {
  image: CHART.deep,
  video: CHART.royal,
  text: CHART.sky,
  audio: CHART.electric,
  page: CHART.midnight,
};

export function typeItems(
  data: AnalyticsOut,
  linkTo: (type: SourceType) => string,
): DonutItem[] {
  return data.by_type.map((t) => ({
    key: t.source_type,
    label: `${sourceTypeMeta[t.source_type].label}s`
      .replace("Audios", "Audio")
      .replace("Texts", "Text"),
    count: t.count,
    color: TYPE_COLORS[t.source_type] ?? CHART.gray,
    icon: sourceTypeMeta[t.source_type].icon,
    to: linkTo(t.source_type),
  }));
}

// ── Detection results ─────────────────────────────────────────────────────
const BAR_COLORS = [
  CHART.deep,
  CHART.royal,
  "#2081D9",
  CHART.sky,
  CHART.electric,
];

export function DetectionBars({
  data,
  height = 230,
}: {
  data: AnalyticsOut;
  height?: number;
}) {
  const anim = useFirstAnimation();
  const completed = data.detection.completed;
  const rows = data.detection.categories.map((c, i) => ({
    ...c,
    pct: completed ? (c.count / completed) * 100 : 0,
    color: BAR_COLORS[i % BAR_COLORS.length]!,
  }));
  if (!completed)
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground"
        style={{ height }}
      >
        No completed scans in this period.
      </div>
    );
  const max = Math.max(
    10,
    Math.ceil(Math.max(...rows.map((r) => r.pct)) / 10) * 10,
  );
  return (
    <div style={{ height }} data-testid="detection-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          margin={{ top: 8, right: 4, bottom: 0, left: -14 }}
          barCategoryGap="26%"
        >
          <defs>
            {rows.map((r) => (
              <linearGradient
                key={r.key}
                id={`vf-bar-${r.key}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={r.color} />
                <stop offset="100%" stopColor={r.color} stopOpacity={0.55} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis
            dataKey="label"
            tick={<WrappedTick />}
            tickLine={false}
            axisLine={{ stroke: CHART.grid }}
            interval={0}
            height={34}
          />
          <YAxis
            domain={[0, max]}
            tickFormatter={(v: number) => `${v}%`}
            tick={{ fontSize: 11, fill: CHART.axis }}
            tickLine={false}
            axisLine={false}
            width={44}
          />
          <Tooltip
            cursor={{ fill: CHART.grid, fillOpacity: 0.6 }}
            content={(p: TooltipContentProps<ValueType, NameType>) => {
              const row = p.payload?.[0]?.payload as
                (typeof rows)[number] | undefined;
              if (!p.active || !row) return null;
              return (
                <ChartTooltip
                  title={row.label}
                  rows={[
                    {
                      label: "Scans",
                      value: fmtInt(row.count),
                      color: row.color,
                    },
                    { label: "Of completed", value: `${row.pct.toFixed(1)}%` },
                  ]}
                />
              );
            }}
          />
          <Bar
            dataKey="pct"
            radius={[8, 8, 0, 0]}
            maxBarSize={44}
            isAnimationActive={anim.active}
            animationDuration={800}
            onAnimationEnd={anim.onEnd}
          >
            {rows.map((r) => (
              <Cell key={r.key} fill={`url(#vf-bar-${r.key})`} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Review queue ──────────────────────────────────────────────────────────
export function ReviewQueueBreakdown({
  data,
  linkFor,
}: {
  data: AnalyticsOut;
  linkFor: (status: "open" | "in_review" | "resolved") => string;
}) {
  const q = data.review_queue;
  const items: DonutItem[] = [
    {
      key: "resolved",
      label: "Resolved",
      count: q.resolved,
      color: CHART.green,
      to: linkFor("resolved"),
    },
    {
      key: "in_review",
      label: "In Review",
      count: q.in_review,
      color: CHART.royal,
      to: linkFor("in_review"),
    },
    {
      key: "open",
      label: "Pending",
      count: q.pending,
      color: CHART.amber,
      to: linkFor("open"),
    },
  ];
  const medianChange =
    q.median_resolution_hours !== null && q.previous_median_resolution_hours
      ? ((q.median_resolution_hours - q.previous_median_resolution_hours) /
          q.previous_median_resolution_hours) *
        100
      : null;
  return (
    <div className="space-y-4">
      <DonutBreakdown
        items={items}
        centerLabel="cases"
        size={132}
        testId="review-queue"
        note="Pending and In Review are current. Resolved counts cases resolved in this period."
      />
      <div className="flex items-center justify-between rounded-xl bg-secondary/60 px-3.5 py-3">
        <div>
          <p className="text-xs text-muted-foreground">
            Median resolution time
          </p>
          <p className="text-lg font-semibold tracking-tight tabular-nums">
            {fmtHours(q.median_resolution_hours)}
          </p>
        </div>
        <ChangePill value={data.comparison ? medianChange : null} good="down" />
      </div>
    </div>
  );
}

// ── Simple series bars (requests, sign-ups, subscriptions) ────────────────
export function SeriesBars({
  data,
  series,
  label,
  color = CHART.royal,
  height = 220,
}: {
  data: AnalyticsOut;
  series: number[];
  label: string;
  color?: string;
  height?: number;
}) {
  const anim = useFirstAnimation();
  const days: string[] = [];
  for (let i = 0; i < series.length; i++)
    days.push(
      new Date(Date.parse(`${data.period.start}T00:00:00Z`) + i * 86_400_000)
        .toISOString()
        .slice(0, 10),
    );
  const rows = days.map((d, i) => ({ day: d, value: series[i] ?? 0 }));
  if (rows.every((r) => r.value === 0))
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground"
        style={{ height }}
      >
        Nothing in this period.
      </div>
    );
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          margin={{ top: 8, right: 4, bottom: 0, left: -14 }}
        >
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis
            dataKey="day"
            tickFormatter={(v: string) => fmtBucket(v, "day")}
            tick={{ fontSize: 11, fill: CHART.axis }}
            tickLine={false}
            axisLine={{ stroke: CHART.grid }}
            minTickGap={24}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: CHART.axis }}
            tickLine={false}
            axisLine={false}
            width={44}
          />
          <Tooltip
            cursor={{ fill: CHART.grid, fillOpacity: 0.6 }}
            content={(p: TooltipContentProps<ValueType, NameType>) => {
              const row = p.payload?.[0]?.payload as
                (typeof rows)[number] | undefined;
              if (!p.active || !row) return null;
              return (
                <ChartTooltip
                  title={fmtBucket(row.day, "day", true)}
                  rows={[{ label, value: fmtInt(row.value), color }]}
                />
              );
            }}
          />
          <Bar
            dataKey="value"
            fill={color}
            radius={[5, 5, 0, 0]}
            maxBarSize={22}
            isAnimationActive={anim.active}
            animationDuration={700}
            onAnimationEnd={anim.onEnd}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal labelled bars for small categorical breakdowns. */
export function HBarList({
  items,
  total,
  testId,
}: {
  items: {
    key: string;
    label: string;
    count: number;
    color: string;
    to?: string;
  }[];
  total?: number;
  testId?: string;
}) {
  const reduced = useReducedMotion();
  const denom = total ?? items.reduce((a, b) => a + b.count, 0);
  return (
    <ul className="space-y-3" data-testid={testId}>
      {items.map((it, i) => {
        const pct = share(it.count, denom);
        const row = (
          <>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-medium">{it.label}</span>
              <span className="text-xs tabular-nums text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {fmtInt(it.count)}
                </span>{" "}
                · {fmtPct(pct)}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
              <motion.div
                className="h-full rounded-full"
                style={{ background: it.color }}
                initial={reduced ? false : { width: 0 }}
                animate={{
                  width: `${Math.max(pct > 0 ? 1.5 : 0, pct * 100)}%`,
                }}
                transition={{
                  duration: 0.7,
                  delay: 0.15 + i * 0.05,
                  ease: [0.2, 0, 0, 1],
                }}
              />
            </div>
          </>
        );
        return (
          <li key={it.key}>
            {it.to ? (
              <Link
                to={it.to}
                className="block rounded-lg p-1 -m-1 transition-colors hover:bg-accent/60"
              >
                {row}
              </Link>
            ) : (
              row
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Category axis tick that wraps onto two lines instead of overlapping. */
function WrappedTick({
  x = 0,
  y = 0,
  payload,
}: {
  x?: number;
  y?: number;
  payload?: { value: string };
}) {
  const words = String(payload?.value ?? "").split(" ");
  const lines =
    words.length > 1 ? [words[0]!, words.slice(1).join(" ")] : words;
  return (
    <text
      x={x}
      y={y + 12}
      textAnchor="middle"
      fontSize={10.5}
      fill={CHART.axis}
    >
      {lines.map((l, i) => (
        <tspan key={l} x={x} dy={i ? 12 : 0}>
          {l}
        </tspan>
      ))}
    </text>
  );
}

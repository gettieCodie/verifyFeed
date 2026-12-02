import { errorMessage } from '@verifyfeed/sdk';
import { absoluteTime, Badge, EmptyState, Skeleton } from '@verifyfeed/ui';
import { useAudit } from '../lib/queries';

export function AuditPage() {
  const audit = useAudit();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
        <p className="mt-1 text-sm text-muted-foreground">Every scan submission, reviewer action and resolution change. Append-only.</p>
      </div>
      {audit.isPending ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : audit.isError ? (
        <EmptyState title="Audit log unavailable" description={errorMessage(audit.error)} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-secondary/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">When</th>
                <th className="px-4 py-2.5 font-medium">Actor</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
                <th className="px-4 py-2.5 font-medium">Entity</th>
                <th className="px-4 py-2.5 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {audit.data.items.map((e) => (
                <tr key={e.id} className="align-top">
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{absoluteTime(e.created_at)}</td>
                  <td className="px-4 py-2.5">{e.actor?.display_name ?? 'System'}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone="outline" className="font-mono">
                      {e.action}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">
                    {e.entity_type}/{e.entity_id.slice(0, 8)}
                  </td>
                  <td className="max-w-sm px-4 py-2.5 font-mono text-xs break-words text-muted-foreground">{Object.keys(e.data).length ? JSON.stringify(e.data) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

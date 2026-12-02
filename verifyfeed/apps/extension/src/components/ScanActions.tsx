import type { ScanDetail } from '@verifyfeed/contracts';
import { errorMessage } from '@verifyfeed/sdk';
import { Alert, AlertDescription, Button, Textarea } from '@verifyfeed/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, ExternalLinkIcon, Loader2Icon, ShieldQuestionIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { browser } from 'wxt/browser';
import { useClient } from './ExtensionRoot';

/** Opens the extension's VerifyFeed app (report.html) at a hash route. */
export function openApp(route: '#/history' | '#/subscription' | `#/scan/${string}` | `#/checkout/${string}`) {
  void browser.tabs.create({ url: browser.runtime.getURL(`/report.html${route}`) });
}

export function openReport(scanId?: string) {
  openApp(scanId ? `#/scan/${scanId}` : '#/history');
}

export function ScanActions({ scan, showOpen = true }: { scan: ScanDetail; showOpen?: boolean }) {
  const client = useClient();
  const qc = useQueryClient();
  const [composing, setComposing] = useState(false);
  const [note, setNote] = useState('');
  const request = useMutation({
    mutationFn: () => client.requestFactCheck(scan.id, { note: note.trim() || null }),
    onSuccess: () => {
      setComposing(false);
      void qc.invalidateQueries();
    },
  });

  return (
    <div className="w-full space-y-2">
      <div className="flex flex-wrap gap-2">
        {scan.status === 'completed' && !scan.case ? (
          <Button variant="outline" onClick={() => setComposing((c) => !c)} data-testid="ext-request-fact-check">
            <ShieldQuestionIcon /> Escalate to Fact-Check Queue
          </Button>
        ) : null}
        {scan.case ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-clear-soft px-2.5 py-1 text-xs font-medium text-clear">
            <CheckIcon className="size-3.5" /> Sent to fact-checkers
          </span>
        ) : null}
        {showOpen ? (
          <Button size="sm" variant="outline" onClick={() => openReport(scan.id)}>
            <ExternalLinkIcon /> Full report
          </Button>
        ) : null}
      </div>
      <AnimatePresence>
        {composing ? (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="space-y-2 overflow-hidden">
            <Textarea aria-label="Note for reviewers" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional: what seems off?" maxLength={2000} />
            <Button size="sm" className="w-full" onClick={() => request.mutate()} disabled={request.isPending} data-testid="ext-confirm-fact-check">
              {request.isPending ? <Loader2Icon className="animate-spin" /> : null} Send to reviewers
            </Button>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {request.isError ? (
        <Alert tone="destructive">
          <AlertDescription>{errorMessage(request.error)}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

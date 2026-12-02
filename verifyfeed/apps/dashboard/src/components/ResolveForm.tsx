import { zodResolver } from '@hookform/resolvers/zod';
import { RESOLUTIONS, type Resolution } from '@verifyfeed/contracts';
import { errorMessage } from '@verifyfeed/sdk';
import { Alert, AlertDescription, Button, cn, FieldError, Label, resolutionMeta, Textarea } from '@verifyfeed/ui';
import { CheckIcon, Loader2Icon } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

export const resolveSchema = z.object({
  resolution: z.enum(RESOLUTIONS, { error: 'Choose a resolution.' }),
  note: z
    .string()
    .trim()
    .min(10, 'Explain the resolution in at least 10 characters. This rationale is shown to the requester.')
    .max(5000, 'Keep the rationale under 5,000 characters.'),
});
export type ResolveValues = z.infer<typeof resolveSchema>;

const toneRing: Record<string, string> = {
  clear: 'data-[checked=true]:border-clear data-[checked=true]:bg-clear-soft',
  caution: 'data-[checked=true]:border-caution data-[checked=true]:bg-caution-soft',
  signal: 'data-[checked=true]:border-signal data-[checked=true]:bg-signal-soft',
  unknown: 'data-[checked=true]:border-unknown data-[checked=true]:bg-unknown-soft',
};

export function ResolveForm({ onSubmit, pending, error }: { onSubmit: (v: ResolveValues) => void; pending: boolean; error: unknown }) {
  const form = useForm<ResolveValues>({ resolver: zodResolver(resolveSchema), defaultValues: { resolution: undefined as unknown as Resolution, note: '' } });
  const { errors } = form.formState;

  return (
    <form className="space-y-4" noValidate onSubmit={form.handleSubmit(onSubmit)} data-testid="resolve-form">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Resolution</legend>
        <Controller
          control={form.control}
          name="resolution"
          render={({ field }) => (
            <div role="radiogroup" aria-invalid={!!errors.resolution} className="grid grid-cols-2 gap-2">
              {RESOLUTIONS.map((r) => {
                const meta = resolutionMeta[r];
                const checked = field.value === r;
                return (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    data-checked={checked}
                    onClick={() => field.onChange(r)}
                    className={cn('rounded-lg border p-2.5 text-left transition-colors hover:bg-secondary/60', toneRing[meta.tone as string])}
                  >
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      {checked ? <CheckIcon className="size-3.5" /> : null}
                      {meta.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{meta.description}</span>
                  </button>
                );
              })}
            </div>
          )}
        />
        <FieldError>{errors.resolution?.message}</FieldError>
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="resolution-note">Public rationale</Label>
        <Textarea id="resolution-note" rows={4} placeholder="What did you check, and what did you find?" aria-invalid={!!errors.note} {...form.register('note')} />
        <FieldError>{errors.note?.message}</FieldError>
      </div>
      {error ? (
        <Alert tone="destructive">
          <AlertDescription>{errorMessage(error)}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : null}
        Resolve case
      </Button>
    </form>
  );
}

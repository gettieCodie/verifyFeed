import { zodResolver } from '@hookform/resolvers/zod';
import { errorMessage } from '@verifyfeed/sdk';
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FieldError,
  Input,
  Label,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@verifyfeed/ui';
import { useMutation } from '@tanstack/react-query';
import { FileUpIcon, LinkIcon, Loader2Icon, PlusIcon, TypeIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { useClient } from '../lib/client';
import { useInvalidateAll } from '../lib/queries';

const urlSchema = z.object({
  kind: z.enum(['image', 'video', 'audio']),
  url: z.url({ protocol: /^https?$/, error: 'Enter an http(s) link to an image, video or audio file.' }),
});
const textSchema = z.object({
  text: z.string().trim().min(3, 'Paste at least a few words.').max(20_000, 'Text is limited to 20,000 characters.'),
  pageUrl: z.union([z.literal(''), z.url({ protocol: /^https?$/, error: 'Must be an http(s) link.' })]),
});

export function NewScanDialog() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('url');
  const [file, setFile] = useState<File | null>(null);
  const client = useClient();
  const navigate = useNavigate();
  const invalidate = useInvalidateAll();

  const urlForm = useForm<z.infer<typeof urlSchema>>({ resolver: zodResolver(urlSchema), defaultValues: { kind: 'image', url: '' } });
  const textForm = useForm<z.infer<typeof textSchema>>({ resolver: zodResolver(textSchema), defaultValues: { text: '', pageUrl: '' } });

  const submit = useMutation({
    mutationFn: async (run: () => ReturnType<typeof client.createScan>) => run(),
    onSuccess: async (scan) => {
      await invalidate();
      setOpen(false);
      urlForm.reset();
      textForm.reset();
      setFile(null);
      navigate(`/scans/${scan.id}`);
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" data-testid="new-scan">
          <PlusIcon /> New Scan
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New scan</DialogTitle>
          <DialogDescription>Check a media link, paste a claim, or upload a file.</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab} className="space-y-4">
          <TabsList className="w-full">
            <TabsTrigger value="url">
              <LinkIcon /> Link
            </TabsTrigger>
            <TabsTrigger value="text">
              <TypeIcon /> Text
            </TabsTrigger>
            <TabsTrigger value="file">
              <FileUpIcon /> Upload
            </TabsTrigger>
          </TabsList>

          <TabsContent value="url">
            <form
              className="space-y-3"
              noValidate
              onSubmit={urlForm.handleSubmit((v) => submit.mutate(() => client.createScan({ source_type: v.kind, source_url: v.url })))}
            >
              <div className="space-y-1.5">
                <Label htmlFor="scan-url">Media URL</Label>
                <Input id="scan-url" placeholder="https://…/photo.jpg" aria-invalid={!!urlForm.formState.errors.url} {...urlForm.register('url')} />
                <FieldError>{urlForm.formState.errors.url?.message}</FieldError>
              </div>
              <fieldset className="flex gap-3 text-sm">
                <legend className="sr-only">Media type</legend>
                {(['image', 'video', 'audio'] as const).map((k) => (
                  <label key={k} className="flex items-center gap-1.5 capitalize">
                    <input type="radio" value={k} {...urlForm.register('kind')} className="accent-[var(--primary)]" /> {k}
                  </label>
                ))}
              </fieldset>
              <Button type="submit" className="w-full" disabled={submit.isPending}>
                {submit.isPending ? <Loader2Icon className="animate-spin" /> : null} Scan link
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="text">
            <form
              className="space-y-3"
              noValidate
              onSubmit={textForm.handleSubmit((v) =>
                submit.mutate(() => client.createScan({ source_type: 'text', text: v.text, page_url: v.pageUrl || null })),
              )}
            >
              <div className="space-y-1.5">
                <Label htmlFor="scan-text">Claim or post text</Label>
                <Textarea id="scan-text" rows={5} aria-invalid={!!textForm.formState.errors.text} {...textForm.register('text')} />
                <FieldError>{textForm.formState.errors.text?.message}</FieldError>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="scan-page">Where you saw it (optional)</Label>
                <Input id="scan-page" placeholder="https://…" {...textForm.register('pageUrl')} />
                <FieldError>{textForm.formState.errors.pageUrl?.message}</FieldError>
              </div>
              <Button type="submit" className="w-full" disabled={submit.isPending}>
                {submit.isPending ? <Loader2Icon className="animate-spin" /> : null} Scan text
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="file">
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (file) submit.mutate(() => client.uploadScan({ file, filename: file.name }));
              }}
            >
              <label
                htmlFor="scan-file"
                className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:bg-accent/40"
              >
                <FileUpIcon className="size-6" />
                {file ? <span className="font-medium text-foreground">{file.name}</span> : 'Choose an image, video or audio file (max 25 MB)'}
                <input id="scan-file" type="file" accept="image/*,video/*,audio/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
              <Button type="submit" className="w-full" disabled={!file || submit.isPending}>
                {submit.isPending ? <Loader2Icon className="animate-spin" /> : null} Upload and scan
              </Button>
            </form>
          </TabsContent>
        </Tabs>
        {submit.isError ? (
          <Alert tone="destructive">
            <AlertDescription>{errorMessage(submit.error)}</AlertDescription>
          </Alert>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

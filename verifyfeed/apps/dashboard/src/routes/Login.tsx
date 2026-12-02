import { zodResolver } from '@hookform/resolvers/zod';
import { errorMessage } from '@verifyfeed/sdk';
import { Alert, AlertDescription, Button, Card, CardContent, FieldError, GeometricArt, Input, Label, Logo } from '@verifyfeed/ui';
import { useMutation } from '@tanstack/react-query';
import { Loader2Icon } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { API_BASE_URL, useClient } from '../lib/client';
import { useSession } from '../stores/session';

const schema = z.object({
  email: z.email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

export function LoginPage() {
  const client = useClient();
  const token = useSession((s) => s.token);
  const setSession = useSession((s) => s.setSession);
  const navigate = useNavigate();
  const location = useLocation();
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });
  const login = useMutation({
    mutationFn: (v: z.infer<typeof schema>) => client.login(v.email, v.password),
    onSuccess: (res) => {
      setSession(res.token, res.user);
      navigate((location.state as { from?: string } | null)?.from ?? '/', { replace: true });
    },
  });

  if (client.kind === 'demo' || token) return <Navigate to="/" replace />;

  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden border-r bg-card lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-70" />
        <div className="pointer-events-none absolute inset-0 bg-glow" />
        <Logo className="relative" />
        <GeometricArt className="relative mx-auto max-w-md" />
        <p className="relative max-w-sm text-2xl leading-tight font-semibold tracking-tight">
          Verify what you see. <span className="text-gradient">Trust what you share.</span>
        </p>
      </div>
      <div className="flex items-center justify-center bg-glow p-4">
      <Card className="w-full max-w-sm shadow-elevated">
        <CardContent className="space-y-6 p-8">
          <div className="space-y-2">
            <Logo />
            <h1 className="text-xl font-semibold tracking-tight">Sign in to review</h1>
            <p className="text-sm text-muted-foreground">
              Connected to <span className="font-mono text-xs">{API_BASE_URL}</span>
            </p>
          </div>
          <form className="space-y-4" noValidate onSubmit={form.handleSubmit((v) => login.mutate(v))}>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="username" aria-invalid={!!form.formState.errors.email} {...form.register('email')} />
              <FieldError>{form.formState.errors.email?.message}</FieldError>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" aria-invalid={!!form.formState.errors.password} {...form.register('password')} />
              <FieldError>{form.formState.errors.password?.message}</FieldError>
            </div>
            {login.isError ? (
              <Alert tone="destructive">
                <AlertDescription>{errorMessage(login.error)}</AlertDescription>
              </Alert>
            ) : null}
            <Button type="submit" className="w-full" disabled={login.isPending}>
              {login.isPending ? <Loader2Icon className="animate-spin" /> : null} Sign in
            </Button>
          </form>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

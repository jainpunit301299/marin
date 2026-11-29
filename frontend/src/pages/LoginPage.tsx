import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Shield, Lock } from 'lucide-react';
import { loginSchema, registerSchema } from '@ptrm/shared';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../lib/api';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';

export function LoginPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'login') {
      const parsed = loginSchema.safeParse({ email, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message || 'Invalid credentials');
        return;
      }
      setSubmitting(true);
      try {
        await login(parsed.data);
        navigate('/', { replace: true });
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to sign in');
      } finally {
        setSubmitting(false);
      }
    } else {
      const parsed = registerSchema.safeParse({ email, fullName, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message || 'Invalid registration details');
        return;
      }
      setSubmitting(true);
      try {
        await register(parsed.data);
        navigate('/', { replace: true });
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to create account');
      } finally {
        setSubmitting(false);
      }
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 font-bold text-white shadow-sm shadow-blue-500/30">
              <span className="text-sm tracking-tighter">P</span>
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                PTRM <span className="font-normal text-slate-400">/ Risk Terminal</span>
              </h1>
              <p className="text-xs text-slate-500">Personal Trading Risk Manager — Indian Options</p>
            </div>
          </div>
          <Badge variant="success">
            <Shield className="h-3 w-3" />
            PAPER MODE
          </Badge>
        </div>

        <Card
          title={mode === 'login' ? 'Terminal Sign In' : 'Create Trader Account'}
          actions={
            <button
              type="button"
              onClick={() => {
                setMode((m) => (m === 'login' ? 'register' : 'login'));
                setError(null);
              }}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline"
            >
              {mode === 'login' ? 'Create Account' : 'Back to Sign In'}
            </button>
          }
        >
          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
              >
                {error}
              </div>
            )}

            {mode === 'register' && (
              <Input
                label="Full Name"
                name="fullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Trader Name"
                autoComplete="name"
                required
              />
            )}

            <Input
              label="Email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="trader@domain.com"
              autoComplete="email"
              required
            />

            <Input
              label="Password"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              hint={
                mode === 'register'
                  ? 'Minimum 10 chars with uppercase, lowercase, and digit.'
                  : undefined
              }
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
            />

            <Button type="submit" className="w-full" disabled={submitting}>
              <Lock className="h-3.5 w-3.5" />
              {submitting
                ? 'Authenticating...'
                : mode === 'login'
                  ? 'Access Terminal'
                  : 'Create Trader Profile'}
            </Button>
          </form>
        </Card>

        <p className="text-center font-mono-nums text-[11px] text-slate-400">
          Paper execution sandbox only • No live broker orders transmitted
        </p>
      </div>
    </div>
  );
}

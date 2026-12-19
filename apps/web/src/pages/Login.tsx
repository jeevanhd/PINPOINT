import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../hooks/useAuth';
import { Button } from '../components/ui/Button';
import { FadeIn } from '../components/ui/Motion';
import { ApiRequestError } from '../lib/api';

export function Login() {
  const { user, login, signup } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === 'signup') await signup({ name, email, password });
      else await login({ email, password });
      navigate('/', { replace: true });
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : 'Could not sign you in');
    } finally {
      setBusy(false);
    }
  };

  const useDemo = async () => {
    setBusy(true);
    try {
      await login({ email: 'demo@pinpoint.app', password: 'pinpoint123' });
      navigate('/', { replace: true });
    } catch {
      toast.error('The demo is unavailable right now. Please try again later.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="welcome">
      <FadeIn className="welcome-intro">
        <div className="brand"><MapPin /> Pinpoint</div>
        <h1>Explain it. Pin it.<br /><em>Own it.</em></h1>
        <p>Explain a topic out loud. Pin the ideas you missed to a familiar place, then revisit them from memory.</p>
      </FadeIn>
      <FadeIn delay={0.08} className="welcome-form">
        <div className="card">
          <h2 className="mb-5 text-[1.8rem]">{mode === 'login' ? 'Welcome back' : 'Get started'}</h2>
          <div className="mb-4 flex rounded-pill border border-line p-1 text-[13px]">
            {(['login', 'signup'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setMode(value)}
                className="relative flex-1 rounded-pill px-3 py-1.5 font-medium"
              >
                {mode === value && (
                  <motion.span
                    layoutId="auth-tab"
                    className="absolute inset-0 rounded-pill bg-[color-mix(in_srgb,var(--pine)_12%,transparent)]"
                    transition={{ duration: 0.2 }}
                  />
                )}
                <span className={mode === value ? 'relative text-pine' : 'relative text-muted'}>
                  {value === 'login' ? 'Sign in' : 'Create account'}
                </span>
              </button>
            ))}
          </div>

          <form onSubmit={(event) => void submit(event)} className="space-y-3">
            {mode === 'signup' && (
              <label className="block">
                <span className="eyebrow">Name</span>
                <input
                  className="field mt-1"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  required
                  minLength={2}
                />
              </label>
            )}
            <label className="block">
              <span className="eyebrow">Email</span>
              <input
                className="field mt-1"
                type="email" placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </label>
            <label className="block">
              <span className="eyebrow">Password</span>
              <input
                className="field mt-1"
                type="password" placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                required
                minLength={mode === 'signup' ? 8 : 1}
              />
            </label>
            <Button type="submit" size="lg" full disabled={busy}>
              {mode === 'signup' ? 'Create account' : 'Sign in'}
              <ArrowRight size={16} strokeWidth={1.8} />
            </Button>
          </form>

          <button
            type="button"
            onClick={() => void useDemo()}
            disabled={busy}
            className="mt-3 w-full rounded-pill border border-line py-3 text-sm font-medium text-pine hover:bg-pine-soft"
          >
            Explore the demo
          </button>
        </div>
      </FadeIn>
    </main>
  );
}

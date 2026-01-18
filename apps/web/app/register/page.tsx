'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch } from '../../lib/api';
import { Button, Card, Input } from '../../components/ui';

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md mx-auto">
      <Card>
        <h1 className="text-2xl font-semibold">Crear cuenta</h1>
        <p className="text-white/60">Demo con sesiones seguras (cookies httpOnly).</p>
        <form className="mt-6 space-y-3" onSubmit={onSubmit}>
          <Input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error ? <p className="text-red-300 text-sm">{error}</p> : null}
          <Button disabled={loading}>{loading ? '...' : 'Crear'}</Button>
        </form>
        <div className="mt-4 text-sm text-white/60">
          ¿Ya tienes cuenta? <Link className="text-brand-300" href="/login">Entrar</Link>
        </div>
      </Card>
    </div>
  );
}

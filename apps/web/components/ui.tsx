'use client';

import * as React from 'react';
import { cn } from './cn';

export function Button(props: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary'|'ghost' }) {
  const { className, variant='primary', ...rest } = props;
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center rounded-full px-4 py-2 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-brand-500/60 disabled:opacity-50 disabled:cursor-not-allowed',
        variant==='primary' && 'bg-brand-500 text-white hover:bg-brand-600',
        variant==='ghost' && 'bg-white/5 text-white hover:bg-white/10',
        className
      )}
      {...rest}
    />
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const { className, ...rest } = props;
  return (
    <input
      className={cn(
        'w-full rounded-xl bg-white/5 border border-white/10 px-4 py-3 text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-brand-500/60',
        className
      )}
      {...rest}
    />
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-2xl bg-white/5 border border-white/10 p-5', className)} {...props} />;
}

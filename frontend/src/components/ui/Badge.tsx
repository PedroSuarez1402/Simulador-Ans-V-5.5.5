import React from 'react';

export type BadgeVariant = 'success' | 'danger' | 'warning' | 'neutral' | 'info';
export type BadgeSize = 'xs' | 'sm' | 'md';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  icon?: React.ReactNode;
}

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  success:
    'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border border-transparent',
  danger:
    'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200 border border-transparent',
  warning:
    'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 border border-transparent',
  neutral:
    'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
  info:
    'bg-blue-100 dark:bg-sky-900/40 text-blue-800 dark:text-sky-200 border border-transparent',
};

const BADGE_SIZES: Record<BadgeSize, string> = {
  xs: 'text-[9px] px-1.5 py-0.5',
  sm: 'text-[11px] px-2 py-0.5',
  md: 'text-xs px-2.5 py-1',
};

// Componente visual unificado para etiquetas y estados
export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  size = 'sm',
  icon,
  className = '',
  children,
  ...rest
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-semibold ${BADGE_SIZES[size]} ${BADGE_VARIANTS[variant]} ${className}`.trim()}
      {...rest}
    >
      {icon && <span className="shrink-0 inline-flex items-center">{icon}</span>}
      {children}
    </span>
  );
};

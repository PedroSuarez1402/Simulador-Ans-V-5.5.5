import React from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  title?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'xs' | 'sm';
  tone?: 'neutral' | 'onBrand';
  fullWidth?: boolean;
  className?: string;
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm', string> = {
  xs: 'px-2 py-0.5 text-[11px] gap-1 rounded-md',
  sm: 'px-2.5 py-1 text-xs gap-1.5 rounded-md',
};

const TONE_STYLES = {
  neutral: {
    track: 'bg-slate-100 dark:bg-slate-950 border border-slate-200/90 dark:border-slate-800',
    active:
      'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300/80 dark:border-slate-700 shadow-2xs font-semibold',
    inactive:
      'bg-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent font-medium',
    activeIcon: 'text-blue-600 dark:text-sky-400',
  },
  onBrand: {
    track: 'bg-black/20 border border-white/20',
    active: 'bg-white text-[#00529B] border border-white shadow-2xs font-semibold',
    inactive:
      'bg-transparent text-white/85 hover:text-white hover:bg-white/10 border border-transparent font-medium',
    activeIcon: 'text-[#00529B]',
  },
} as const;

/**
 * Control segmentado sobrio estilo Engineering CAD / Linear (Átomo UI).
 * Soporta tono neutro o sobre barra corporativa azul (`tone="onBrand"`).
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'xs',
  tone = 'neutral',
  fullWidth = false,
  className = '',
  ariaLabel,
}: SegmentedControlProps<T>) {
  const styles = TONE_STYLES[tone];

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`${
        fullWidth ? 'flex w-full' : 'inline-flex'
      } items-center p-0.5 rounded-lg shrink-0 ${styles.track} ${className}`.trim()}
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={opt.disabled}
            title={opt.title}
            onClick={() => onChange(opt.value)}
            className={`${
              fullWidth ? 'flex-1 justify-center' : ''
            } inline-flex items-center whitespace-nowrap cursor-pointer select-none transition-all disabled:opacity-45 disabled:cursor-not-allowed ${
              SIZE_CLASSES[size]
            } ${isActive ? styles.active : styles.inactive}`.trim()}
          >
            {opt.icon && (
              <span
                className={`shrink-0 inline-flex items-center ${
                  isActive ? styles.activeIcon : 'opacity-80'
                }`}
              >
                {opt.icon}
              </span>
            )}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

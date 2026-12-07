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
  fullWidth?: boolean;
  className?: string;
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm', string> = {
  xs: 'px-2 py-0.5 text-[11px] gap-1 rounded-md',
  sm: 'px-2.5 py-1 text-xs gap-1.5 rounded-md',
};

/**
 * Control segmentado sobrio estilo Engineering CAD / Linear (Átomo UI).
 * Usa superficies elevadas neutras en Modo Claro y Oscuro en lugar de rellenos azules saturados.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'xs',
  fullWidth = false,
  className = '',
  ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`${
        fullWidth ? 'flex w-full' : 'inline-flex'
      } items-center bg-slate-100 dark:bg-slate-950 p-0.5 rounded-lg border border-slate-200/90 dark:border-slate-800 shrink-0 ${className}`.trim()}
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
            } ${
              isActive
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300/80 dark:border-slate-700 shadow-2xs font-semibold'
                : 'bg-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent font-medium'
            }`.trim()}
          >
            {opt.icon && (
              <span
                className={`shrink-0 inline-flex items-center ${
                  isActive ? 'text-blue-600 dark:text-sky-400' : 'opacity-80'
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

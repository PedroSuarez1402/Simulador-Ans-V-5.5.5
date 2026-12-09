import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface DropdownOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  badge?: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
}

export interface DropdownSelectProps<T extends string | number> {
  options: DropdownOption<T>[];
  value: T;
  onChange: (value: T) => void;
  placeholder?: string;
  headerLabel?: string;
  renderValue?: (selected: DropdownOption<T> | undefined) => React.ReactNode;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  ariaLabel?: string;
  title?: string;
}

/**
 * Selector desplegable personalizado estilo Engineering CAD / Linear (Átomo UI).
 * Reemplaza los <select> nativos del sistema operativo por un popover estilizado en Claro/Oscuro.
 */
export function DropdownSelect<T extends string | number>({
  options,
  value,
  onChange,
  placeholder = 'Seleccionar...',
  headerLabel,
  renderValue,
  className = '',
  triggerClassName = '',
  menuClassName = '',
  ariaLabel,
  title,
}: DropdownSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectedOption = options.find((opt) => opt.value === value);

  return (
    <div className={`relative min-w-0 ${className}`.trim()} ref={containerRef}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={title}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full max-w-full items-center justify-between gap-1.5 h-7 px-2 rounded-lg border text-xs transition-all cursor-pointer select-none ${
          open
            ? 'bg-white dark:bg-slate-900 border-blue-500 dark:border-sky-500 ring-2 ring-blue-500/20 dark:ring-sky-500/20 text-slate-900 dark:text-white'
            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 text-slate-800 dark:text-slate-100 shadow-2xs'
        } ${triggerClassName}`.trim()}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1 text-left">
          {renderValue
            ? renderValue(selectedOption)
            : selectedOption
            ? selectedOption.label
            : placeholder}
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-blue-600 dark:text-sky-400' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute left-0 top-full mt-1.5 min-w-full w-max max-w-[420px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl ring-1 ring-black/5 dark:ring-white/10 p-1.5 z-[1100] max-h-72 overflow-y-auto ${menuClassName}`.trim()}
        >
          {headerLabel && (
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800/80 mb-1">
              {headerLabel}
            </div>
          )}

          <div className="space-y-0.5">
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-blue-50/90 dark:bg-sky-950/60 text-blue-900 dark:text-sky-100 border border-blue-200/80 dark:border-sky-800/60 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-transparent font-medium'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {opt.badge && <span className="shrink-0">{opt.badge}</span>}
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{opt.label}</div>
                      {opt.description && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {opt.description}
                        </div>
                      )}
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

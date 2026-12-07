import React from 'react';
import { Minus, Plus } from 'lucide-react';

export interface NumberStepperProps {
  label?: React.ReactNode;
  value: number | string;
  min?: number;
  max?: number;
  step?: number;
  layout?: 'inline' | 'split';
  compact?: boolean;
  unit?: string;
  onChange: (value: number) => void;
  onStep?: (delta: number) => void;
  decrementTitle?: string;
  incrementTitle?: string;
  containerClassName?: string;
  labelClassName?: string;
}

// Control numérico unificado con botones de incremento y decremento
export const NumberStepper: React.FC<NumberStepperProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  layout = 'inline',
  compact = false,
  unit,
  onChange,
  onStep,
  decrementTitle = 'Disminuir',
  incrementTitle = 'Aumentar',
  containerClassName = '',
  labelClassName = '',
}) => {
  // Ejecuta el paso hacia arriba o abajo respetando límites
  const handleStep = (delta: number) => {
    if (onStep) {
      onStep(delta);
      return;
    }
    const current = typeof value === 'number' ? value : parseFloat(String(value)) || 0;
    let next = Number((current + delta).toFixed(4));
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    onChange(next);
  };

  if (compact) {
    return (
      <div className={containerClassName}>
        <div className="flex items-center h-7 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md overflow-hidden focus-within:ring-1 focus-within:ring-blue-600 dark:focus-within:ring-sky-500">
          <button
            type="button"
            title={decrementTitle}
            onClick={() => handleStep(-step)}
            className="h-full px-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors border-r border-slate-200 dark:border-slate-800 shrink-0"
          >
            <Minus className="w-3 h-3" />
          </button>
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (!Number.isNaN(parsed)) {
                onChange(min !== undefined ? Math.max(min, parsed) : parsed);
              }
            }}
            className="no-spinner w-full min-w-[40px] bg-transparent px-1 text-[11px] text-slate-900 dark:text-slate-100 font-mono font-semibold text-center focus:outline-none"
          />
          {unit && (
            <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 pr-1.5 select-none shrink-0">
              {unit}
            </span>
          )}
          <button
            type="button"
            title={incrementTitle}
            onClick={() => handleStep(step)}
            className="h-full px-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors border-l border-slate-200 dark:border-slate-800 shrink-0"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={containerClassName}>
      {label && (
        <label
          className={
            labelClassName ||
            'text-[10px] text-slate-600 dark:text-slate-400 block mb-0.5 font-medium'
          }
        >
          {label}
        </label>
      )}

      {layout === 'split' ? (
        <div className="flex items-center">
          <button
            type="button"
            title={decrementTitle}
            onClick={() => handleStep(-step)}
            className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 active:bg-blue-600 text-slate-700 dark:text-slate-100 rounded-l border border-slate-300 dark:border-slate-600 font-bold text-xs select-none transition-colors cursor-pointer"
          >
            -
          </button>
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (!Number.isNaN(parsed)) {
                onChange(min !== undefined ? Math.max(min, parsed) : parsed);
              }
            }}
            className="no-spinner w-full bg-white dark:bg-slate-900 border-y border-slate-300 dark:border-slate-700 py-1 px-1 text-xs text-slate-900 dark:text-slate-100 font-mono text-center focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none transition-colors"
          />
          <button
            type="button"
            title={incrementTitle}
            onClick={() => handleStep(step)}
            className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 active:bg-blue-600 text-slate-700 dark:text-slate-100 rounded-r border border-slate-300 dark:border-slate-600 font-bold text-xs select-none transition-colors cursor-pointer"
          >
            +
          </button>
        </div>
      ) : (
        <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-600 focus-within:border-blue-600">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (!Number.isNaN(parsed)) onChange(parsed);
            }}
            className="no-spinner w-full bg-transparent px-2 py-1 text-xs text-slate-900 dark:text-slate-100 font-mono focus:outline-none"
          />
          <button
            type="button"
            title={decrementTitle}
            onClick={() => handleStep(-step)}
            className="px-1.5 py-1 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors border-l border-slate-200 dark:border-slate-800"
          >
            <Minus className="w-3 h-3" />
          </button>
          <button
            type="button"
            title={incrementTitle}
            onClick={() => handleStep(step)}
            className="px-1.5 py-1 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors border-l border-slate-200 dark:border-slate-800"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
};


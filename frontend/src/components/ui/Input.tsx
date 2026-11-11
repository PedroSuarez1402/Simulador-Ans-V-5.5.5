import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: React.ReactNode;
  error?: string;
  mono?: boolean;
  variant?: 'solid' | 'ghost';
  leftElement?: React.ReactNode;
  rightElement?: React.ReactNode;
  containerClassName?: string;
  labelClassName?: string;
}

// Campo de texto unificado con soporte para etiqueta, error e íconos laterales
export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      mono = false,
      variant = 'solid',
      leftElement,
      rightElement,
      containerClassName = '',
      labelClassName = '',
      className = '',
      ...rest
    },
    ref
  ) => {
    const baseInputClasses =
      variant === 'ghost'
        ? 'w-full bg-transparent font-semibold text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none border-b border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-600 transition-colors'
        : 'w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none transition-colors';

    const monoClass = mono ? 'font-mono' : '';
    const errorClass = error ? 'border-rose-500 dark:border-rose-500 focus:ring-rose-500' : '';
    const leftPadClass = leftElement ? 'pl-9' : '';
    const rightPadClass = rightElement ? 'pr-9' : '';

    const inputNode = leftElement || rightElement ? (
      <div className="relative">
        {leftElement && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center pointer-events-none">
            {leftElement}
          </div>
        )}
        <input
          ref={ref}
          className={`${baseInputClasses} ${monoClass} ${errorClass} ${leftPadClass} ${rightPadClass} ${className}`.trim()}
          {...rest}
        />
        {rightElement && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center">
            {rightElement}
          </div>
        )}
      </div>
    ) : (
      <input
        ref={ref}
        className={`${baseInputClasses} ${monoClass} ${errorClass} ${className}`.trim()}
        {...rest}
      />
    );

    if (!label && !error && !containerClassName) {
      return inputNode;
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
        {inputNode}
        {error && (
          <span className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 block">
            {error}
          </span>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';

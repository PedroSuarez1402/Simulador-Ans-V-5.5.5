import React from 'react';

export interface SelectOption {
  value: string | number;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: React.ReactNode;
  options?: SelectOption[];
  error?: string;
  mono?: boolean;
  containerClassName?: string;
  labelClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      options,
      error,
      mono = false,
      containerClassName = '',
      labelClassName = '',
      className = '',
      children,
      ...rest
    },
    ref
  ) => {
    const baseSelectClasses =
      'w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none transition-colors cursor-pointer';
    const monoClass = mono ? 'font-mono' : '';
    const errorClass = error ? 'border-rose-500 dark:border-rose-500 focus:ring-rose-500' : '';

    const selectElement = (
      <select
        ref={ref}
        className={`${baseSelectClasses} ${monoClass} ${errorClass} ${className}`.trim()}
        {...rest}
      >
        {options
          ? options.map((opt) => (
              <option key={String(opt.value)} value={opt.value}>
                {opt.label}
              </option>
            ))
          : children}
      </select>
    );

    if (!label && !error && !containerClassName) {
      return selectElement;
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
        {selectElement}
        {error && (
          <span className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 block">
            {error}
          </span>
        )}
      </div>
    );
  }
);

Select.displayName = 'Select';

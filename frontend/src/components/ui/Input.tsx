import React, { useId } from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  rightLabel?: string;
  unitPrefix?: string;
  unitSuffix?: string;
  error?: string;
  hint?: string;
}

export function Input({
  label,
  rightLabel,
  unitPrefix,
  unitSuffix,
  error,
  hint,
  id,
  className = '',
  ...props
}: InputProps) {
  const autoId = useId();
  const inputId = id || props.name || autoId;
  const padLeft = unitPrefix ? 'pl-7' : 'pl-3';
  const padRight = unitSuffix ? 'pr-8' : 'pr-3';

  return (
    <div className="flex flex-col gap-1.5">
      {(label || rightLabel) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label
              htmlFor={inputId}
              className="text-[11px] font-bold uppercase tracking-wider text-slate-600"
            >
              {label}
            </label>
          )}
          {rightLabel && (
            <span className="font-mono-nums text-[10px] text-slate-400">{rightLabel}</span>
          )}
        </div>
      )}
      <div className="relative rounded-lg shadow-2xs">
        {unitPrefix && (
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
            <span className="font-mono-nums text-xs font-medium text-slate-400">{unitPrefix}</span>
          </div>
        )}
        <input
          id={inputId}
          {...props}
          className={`block w-full rounded-lg border bg-white py-2 ${padLeft} ${padRight} text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 ${
            error ? 'border-rose-400' : 'border-slate-300'
          } ${props.type === 'number' ? 'font-mono-nums' : ''} ${className}`}
        />
        {unitSuffix && (
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
            <span className="font-mono-nums text-xs font-medium text-slate-400">{unitSuffix}</span>
          </div>
        )}
      </div>
      {hint && !error && <span className="text-[11px] text-slate-500">{hint}</span>}
      {error && <span className="text-[11px] font-medium text-rose-600">{error}</span>}
    </div>
  );
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export function Select({ label, error, id, className = '', children, ...props }: SelectProps) {
  const autoId = useId();
  const selectId = id || props.name || autoId;
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label
          htmlFor={selectId}
          className="text-[11px] font-bold uppercase tracking-wider text-slate-600"
        >
          {label}
        </label>
      )}
      <select
        id={selectId}
        {...props}
        className={`block w-full rounded-lg border bg-white py-2 pl-3 pr-8 text-xs font-medium text-slate-900 shadow-2xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 ${
          error ? 'border-rose-400' : 'border-slate-300'
        } ${className}`}
      >
        {children}
      </select>
      {error && <span className="text-[11px] font-medium text-rose-600">{error}</span>}
    </div>
  );
}

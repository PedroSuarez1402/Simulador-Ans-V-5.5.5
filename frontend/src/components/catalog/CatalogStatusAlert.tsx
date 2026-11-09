import React from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

interface CatalogStatusAlertProps {
  statusMessage: {
    type: 'success' | 'error';
    text: string;
  } | null;
  onClose: () => void;
}

export const CatalogStatusAlert: React.FC<CatalogStatusAlertProps> = ({
  statusMessage,
  onClose,
}) => {
  if (!statusMessage) return null;

  return (
    <div
      className={`p-3 rounded-xl border flex items-center justify-between text-xs font-medium ${
        statusMessage.type === 'success'
          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
          : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-700 text-rose-800 dark:text-rose-200'
      }`}
    >
      <div className="flex items-center gap-2">
        {statusMessage.type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        ) : (
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
        )}
        <span>{statusMessage.text}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};


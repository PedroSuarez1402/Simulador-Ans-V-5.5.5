import React from 'react';
import { ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight } from 'lucide-react';
import { Button, Select } from '../../../components/ui';

export interface CatalogPaginationProps {
  totalItems: number;
  totalPages: number;
  safePage: number;
  pageSize: number;
  startIndex: number;
  endIndex: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  getPageNumbers: (current: number, total: number) => (string | number)[];
}

export const CatalogPagination: React.FC<CatalogPaginationProps> = ({
  totalItems,
  totalPages,
  safePage,
  pageSize,
  startIndex,
  endIndex,
  onPageChange,
  onPageSizeChange,
  getPageNumbers,
}) => {
  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-2.5 bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-700 dark:text-slate-300">
      <div className="flex items-center gap-4 flex-wrap">
        <span className="font-mono text-slate-500 dark:text-slate-400">
          {totalItems === 0
            ? '0 registros'
            : `Mostrando ${startIndex + 1} - ${endIndex} de ${totalItems} registro(s)`}
        </span>

        <div className="flex items-center gap-2">
          <span className="text-slate-500">Filas por página:</span>
          <Select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            options={[
              { value: 10, label: '10' },
              { value: 15, label: '15' },
              { value: 25, label: '25' },
              { value: 50, label: '50' },
            ]}
            className="w-auto py-1"
          />
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <Button
            variant="secondary"
            size="xs"
            onClick={() => onPageChange(1)}
            disabled={safePage <= 1}
            title="Primera página"
          >
            <ChevronsLeft className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            disabled={safePage <= 1}
            title="Página anterior"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </Button>

          <div className="flex items-center gap-1 mx-1">
            {getPageNumbers(safePage, totalPages).map((pageNum, idx) =>
              pageNum === '...' ? (
                <span key={`ellipsis-${idx}`} className="px-1.5 text-slate-500 font-mono">
                  …
                </span>
              ) : (
                <Button
                  key={`page-${pageNum}`}
                  variant={safePage === pageNum ? 'primary' : 'secondary'}
                  size="xs"
                  onClick={() => onPageChange(pageNum as number)}
                  className="min-w-[28px] h-7 font-mono"
                >
                  {pageNum}
                </Button>
              )
            )}
          </div>

          <Button
            variant="secondary"
            size="xs"
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            disabled={safePage >= totalPages}
            title="Página siguiente"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => onPageChange(totalPages)}
            disabled={safePage >= totalPages}
            title="Última página"
          >
            <ChevronsRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
};

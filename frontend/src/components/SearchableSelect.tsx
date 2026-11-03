import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, ChevronDown, X, Check } from 'lucide-react';

export interface SearchableOption {
  value: number;
  label: string;
  subLabel?: string;
  badge?: string;
  keywords?: string;
}

interface SearchableSelectProps {
  label?: string;
  options: SearchableOption[];
  value: number | null | undefined;
  onChange: (value: number) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  variant?: 'sky' | 'red';
  className?: string;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  label,
  options,
  value,
  onChange,
  placeholder = 'Seleccionar...',
  searchPlaceholder = 'Buscar...',
  disabled = false,
  variant = 'sky',
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Encontrar opción seleccionada actual
  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  // Filtrar opciones en base al texto de búsqueda
  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const matchLabel = opt.label.toLowerCase().includes(q);
      const matchSub = opt.subLabel ? opt.subLabel.toLowerCase().includes(q) : false;
      const matchBadge = opt.badge ? opt.badge.toLowerCase().includes(q) : false;
      const matchKeywords = opt.keywords ? opt.keywords.toLowerCase().includes(q) : false;
      return matchLabel || matchSub || matchBadge || matchKeywords;
    });
  }, [options, search]);

  // Cerrar al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // Enfocar input al abrir
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    } else {
      setSearch('');
    }
  }, [isOpen]);

  const toggleDropdown = () => {
    if (disabled) return;
    setIsOpen((prev) => !prev);
  };

  const handleSelect = (val: number) => {
    onChange(val);
    setIsOpen(false);
  };

  const isSky = variant === 'sky';
  const borderFocusClass = isSky ? 'focus:border-blue-600 dark:focus:border-sky-500' : 'focus:border-rose-600 dark:focus:border-red-500';
  const ringClass = isSky
    ? 'focus-within:border-blue-600 dark:focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-blue-600'
    : 'focus-within:border-rose-600 dark:focus-within:border-red-500 focus-within:ring-2 focus-within:ring-rose-600';
  const activeBgClass = isSky
    ? 'bg-blue-50 dark:bg-sky-950/70 border border-blue-200 dark:border-sky-800/70 text-blue-900 dark:text-sky-200 font-bold'
    : 'bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 font-bold';
  const badgeColorClass = isSky
    ? 'text-blue-700 dark:text-sky-400 bg-blue-50 dark:bg-sky-950 border border-blue-200 dark:border-sky-800'
    : 'text-rose-700 dark:text-red-400 bg-rose-50 dark:bg-red-950 border border-rose-200 dark:border-red-800';

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">{label}</label>}

      {/* Botón trigger principal */}
      <button
        type="button"
        disabled={disabled}
        onClick={toggleDropdown}
        className={`w-full border rounded-lg px-2.5 py-1.5 text-xs text-left flex items-center justify-between gap-1.5 transition-all cursor-pointer ${
          disabled
            ? 'bg-gray-100 dark:bg-slate-800/60 border-gray-200 dark:border-slate-800 text-gray-400 dark:text-slate-500 opacity-60 cursor-not-allowed'
            : isOpen
            ? isSky
              ? 'bg-white dark:bg-slate-900 border-blue-600 dark:border-sky-500 ring-2 ring-blue-600 text-gray-900 dark:text-slate-100 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-rose-600 dark:border-red-500 ring-2 ring-rose-600 text-gray-900 dark:text-slate-100 shadow-sm'
            : 'bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700 text-gray-900 dark:text-slate-200 hover:border-gray-400 shadow-2xs'
        }`}
      >
        <span className="truncate flex-1 font-medium">
          {selectedOption ? (
            <span className="flex items-center justify-between gap-1">
              <span className="truncate">{selectedOption.label}</span>
              {selectedOption.badge && (
                <span className="text-[10px] font-mono text-amber-800 dark:text-amber-200 font-bold bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded border border-transparent shrink-0 ml-1.5">
                  {selectedOption.badge}
                </span>
              )}
            </span>
          ) : (
            <span className="text-gray-400 dark:text-slate-500">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-gray-500 dark:text-slate-400 shrink-0 transition-transform duration-200 ${
            isOpen ? (isSky ? 'rotate-180 text-blue-600 dark:text-sky-400' : 'rotate-180 text-rose-600 dark:text-rose-400') : ''
          }`}
        />
      </button>

      {/* Menú desplegable con buscador */}
      {isOpen && !disabled && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl shadow-xl p-2 flex flex-col gap-1.5 min-w-[280px] animate-in fade-in zoom-in-95 duration-100">
          {/* Input de búsqueda */}
          <div className={`relative flex items-center bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 transition-colors ${ringClass}`}>
            <Search className="w-3.5 h-3.5 text-gray-500 dark:text-slate-400 shrink-0 mr-1.5" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-xs text-gray-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 p-0.5 cursor-pointer"
                title="Limpiar búsqueda"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Contador de coincidencias */}
          <div className="flex items-center justify-between px-1 text-[10px] font-mono text-gray-600 dark:text-slate-400">
            <span>
              {filteredOptions.length} de {options.length} disponibles
            </span>
            {search && (
              <span className="text-amber-700 dark:text-amber-400 font-semibold">Filtrando por: &quot;{search}&quot;</span>
            )}
          </div>

          {/* Lista scrolleable de opciones */}
          <div className="max-h-56 overflow-y-auto flex flex-col gap-0.5 pr-0.5 custom-scrollbar">
            {filteredOptions.length === 0 ? (
              <div className="py-6 text-center text-gray-500 dark:text-slate-400 text-xs font-mono">
                No se encontraron equipos
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelect(opt.value)}
                    className={`w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? activeBgClass
                        : 'hover:bg-gray-100 dark:hover:bg-slate-800/70 text-gray-800 dark:text-slate-200 hover:text-gray-950 dark:hover:text-slate-100 border border-transparent'
                    }`}
                  >
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className={`truncate font-medium ${isSelected ? (isSky ? 'text-blue-900 dark:text-sky-300 font-bold' : 'text-rose-900 dark:text-rose-300 font-bold') : ''}`}>
                        {opt.label}
                      </span>
                      {opt.subLabel && (
                        <span className="text-[10px] text-gray-500 dark:text-slate-400 truncate">
                          {opt.subLabel}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {opt.badge && (
                        <span className="text-[10px] font-mono text-amber-800 dark:text-amber-200 font-bold bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded border border-transparent">
                          {opt.badge}
                        </span>
                      )}
                      {isSelected && (
                        <Check className={`w-3.5 h-3.5 ${isSky ? 'text-blue-600 dark:text-sky-400' : 'text-rose-600 dark:text-rose-400'}`} />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};


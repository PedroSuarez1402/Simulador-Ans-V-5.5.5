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
  const borderFocusClass = isSky ? 'focus:border-sky-500' : 'focus:border-red-500';
  const ringClass = isSky ? 'focus-within:border-sky-500' : 'focus-within:border-red-500';
  const activeBgClass = isSky ? 'bg-sky-950/60 text-sky-200' : 'bg-red-950/60 text-red-200';
  const badgeColorClass = isSky ? 'text-sky-400 bg-sky-950 border-sky-800' : 'text-red-400 bg-red-950 border-red-800';

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && <label className="text-[10px] text-slate-400 block mb-0.5">{label}</label>}

      {/* Botón trigger principal */}
      <button
        type="button"
        disabled={disabled}
        onClick={toggleDropdown}
        className={`w-full bg-slate-900 border rounded px-2.5 py-1.5 text-xs text-left flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
          disabled
            ? 'border-slate-800 text-slate-500 opacity-50 cursor-not-allowed'
            : isOpen
            ? isSky
              ? 'border-sky-500 shadow-sm shadow-sky-950 text-slate-100'
              : 'border-red-500 shadow-sm shadow-red-950 text-slate-100'
            : 'border-slate-700 text-slate-200 hover:border-slate-600'
        }`}
      >
        <span className="truncate flex-1 font-medium">
          {selectedOption ? (
            <span className="flex items-center justify-between gap-1">
              <span className="truncate">{selectedOption.label}</span>
              {selectedOption.badge && (
                <span className="text-[10px] font-mono text-amber-300 font-bold shrink-0 ml-1">
                  {selectedOption.badge}
                </span>
              )}
            </span>
          ) : (
            <span className="text-slate-500">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-sky-400' : ''
          }`}
        />
      </button>

      {/* Menú desplegable con buscador */}
      {isOpen && !disabled && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-2 flex flex-col gap-1.5 min-w-[260px] animate-in fade-in zoom-in-95 duration-100">
          {/* Input de búsqueda */}
          <div className={`relative flex items-center bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 ${ringClass}`}>
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0 mr-1.5" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-slate-500 hover:text-slate-300 p-0.5 cursor-pointer"
                title="Limpiar búsqueda"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Contador de coincidencias */}
          <div className="flex items-center justify-between px-1 text-[10px] font-mono text-slate-400">
            <span>
              {filteredOptions.length} de {options.length} disponibles
            </span>
            {search && (
              <span className="text-amber-400/80">Filtrando por: &quot;{search}&quot;</span>
            )}
          </div>

          {/* Lista scrolleable de opciones */}
          <div className="max-h-56 overflow-y-auto flex flex-col gap-0.5 pr-0.5 custom-scrollbar">
            {filteredOptions.length === 0 ? (
              <div className="py-6 text-center text-slate-500 text-xs font-mono">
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
                        : 'hover:bg-slate-800/70 text-slate-200 hover:text-slate-100'
                    }`}
                  >
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className={`truncate font-medium ${isSelected ? 'text-sky-300 font-bold' : ''}`}>
                        {opt.label}
                      </span>
                      {opt.subLabel && (
                        <span className="text-[10px] text-slate-400 truncate">
                          {opt.subLabel}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {opt.badge && (
                        <span className="text-[10px] font-mono text-amber-300 font-bold bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-800/40">
                          {opt.badge}
                        </span>
                      )}
                      {isSelected && (
                        <Check className={`w-3.5 h-3.5 ${isSky ? 'text-sky-400' : 'text-red-400'}`} />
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


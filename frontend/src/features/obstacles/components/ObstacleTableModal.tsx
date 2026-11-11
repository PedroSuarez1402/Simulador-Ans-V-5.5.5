import React from 'react';
import {
  Trees,
  Building2,
  X,
  Check,
  Scissors,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { ProfilePoint } from '../../../types';
import { Badge, Button, Modal } from '../../../components/ui';

interface ObstacleTableModalProps {
  isOpen: boolean;
  onClose: () => void;
  toastMessage: string | null;
  setToastMessage: (msg: string | null) => void;
  handleClearAllTrees: () => void;
  handleClearAllBuildings: () => void;
  restoreAllPointTreeHeights: () => void;
  restoreAllPointBuildingHeights: () => void;
  editedTreeCount: number;
  editedBldgCount: number;
  editedCount: number;
  bulkHeight: string;
  setBulkHeight: (val: string) => void;
  handleApplyBulkHeightToTrees: (h: number) => void;
  handleApplyHeightToSelected: (target: 'trees' | 'buildings') => void;
  selectedIndices: Set<number>;
  filteredPoints: ProfilePoint[];
  handleSelectAllFiltered: () => void;
  handleDeselectAll: () => void;
  handleRowCheckboxToggle: (idx: number, e: React.MouseEvent) => void;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  filterMode: 'vegetation' | 'buildings' | 'critical' | 'all';
  setFilterMode: (m: 'vegetation' | 'buildings' | 'critical' | 'all') => void;
  totalVegPoints: number;
  totalBldgPoints: number;
  points: ProfilePoint[];
  selectedSampleIndex: number | null;
  setSelectedSampleIndex: (idx: number | null) => void;
  pointTreeOverrides: Record<number, number>;
  pointBuildingOverrides: Record<number, number>;
  draftHeights: Record<number, string>;
  setDraftHeights: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  draftBuildingHeights: Record<number, string>;
  setDraftBuildingHeights: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  handleHeightInputChange: (idx: number, val: string) => void;
  handleBuildingHeightInputChange: (idx: number, val: string) => void;
  setPointTreeHeight: (idx: number, val: number) => void;
  setPointBuildingHeight: (idx: number, val: number) => void;
  restorePointTreeHeight: (idx: number) => void;
  restorePointBuildingHeight: (idx: number) => void;
  handleApplyAllDrafts: () => void;
  appliedToast: boolean;
}

export const ObstacleTableModal: React.FC<ObstacleTableModalProps> = ({
  isOpen,
  onClose,
  toastMessage,
  setToastMessage,
  handleClearAllTrees,
  handleClearAllBuildings,
  restoreAllPointTreeHeights,
  restoreAllPointBuildingHeights,
  editedTreeCount,
  editedBldgCount,
  editedCount,
  bulkHeight,
  setBulkHeight,
  handleApplyBulkHeightToTrees,
  handleApplyHeightToSelected,
  selectedIndices,
  filteredPoints,
  handleSelectAllFiltered,
  handleDeselectAll,
  handleRowCheckboxToggle,
  searchQuery,
  setSearchQuery,
  filterMode,
  setFilterMode,
  totalVegPoints,
  totalBldgPoints,
  points,
  selectedSampleIndex,
  setSelectedSampleIndex,
  pointTreeOverrides,
  pointBuildingOverrides,
  draftHeights,
  setDraftHeights,
  draftBuildingHeights,
  setDraftBuildingHeights,
  handleHeightInputChange,
  handleBuildingHeightInputChange,
  setPointTreeHeight,
  setPointBuildingHeight,
  restorePointTreeHeight,
  restorePointBuildingHeight,
  handleApplyAllDrafts,
  appliedToast,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-7xl"
      title="Editor Interactivo de Vegetación (Verde) y Edificaciones / Estructuras (Rojo)"
      subtitle={
        <>
          Edita <strong className="text-emerald-700 dark:text-emerald-400">🌳 ALTURA ÁRBOL (m)</strong> o{' '}
          <strong className="text-rose-700 dark:text-rose-400">🏢 ALTURA EDIFICIO / ESTRUCTURA (m)</strong>{' '}
          (datos satelitales reales de <em>Google Open Buildings 2.5D</em> + <em>OSM</em>). Pon{' '}
          <code className="text-amber-700 dark:text-amber-300 font-bold bg-amber-50 dark:bg-transparent px-1 rounded">0</code> si fue talado/demolido o ingresa una altura para proyectarla en el gráfico al instante.
        </>
      }
      icon={
        <div className="flex items-center gap-1.5">
          <Trees className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          <Building2 className="w-5 h-5 text-rose-600 dark:text-rose-400" />
        </div>
      }
      headerActions={
        editedCount > 0 ? (
          <Badge variant="warning" size="md" className="font-mono">
            ✏️ {editedCount} editado(s)
          </Badge>
        ) : undefined
      }
      bodyClassName="flex-1 flex flex-col overflow-hidden"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              variant="success"
              size="sm"
              onClick={handleApplyAllDrafts}
              leftIcon={<Check className="w-4 h-4" />}
            >
              Aplicar cambios de árboles y edificaciones
            </Button>

            {editedCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDraftHeights({});
                  setDraftBuildingHeights({});
                  restoreAllPointTreeHeights();
                  restoreAllPointBuildingHeights();
                }}
                leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
              >
                Restaurar todas ({editedCount})
              </Button>
            )}

            {appliedToast && (
              <span className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                <Check className="w-4 h-4" /> Cambios aplicados al perfil
              </span>
            )}
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
          >
            Cerrar ventana
          </Button>
        </div>
      }
    >
      {/* Toast dentro del Modal */}
      {toastMessage && (
        <div className="bg-emerald-100 dark:bg-emerald-950/80 border-b border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 px-5 py-2 text-xs font-semibold flex items-center justify-between animate-fade-in">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            {toastMessage}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setToastMessage(null)}
            className="p-1 text-emerald-700 dark:text-emerald-400 hover:text-emerald-900"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

        {/* Barra de Edición Masiva en Bloque */}
        <div className="px-5 py-2.5 bg-emerald-50/70 dark:bg-slate-950/90 border-b border-emerald-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 text-xs">
              <Trees className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Edición Masiva:</span>
            </span>

            {/* Quitar todos los árboles en 0m */}
            <Button
              variant="success"
              size="xs"
              onClick={handleClearAllTrees}
              leftIcon={<Scissors className="w-3.5 h-3.5" />}
              title="Poner todos los árboles del enlace en 0 metros al mismo tiempo (eliminar toda la arborización)"
            >
              Quitar todos los árboles (0m)
            </Button>

            {/* Quitar todas las edificaciones en 0m */}
            <Button
              variant="danger"
              size="xs"
              onClick={handleClearAllBuildings}
              leftIcon={<Building2 className="w-3.5 h-3.5" />}
              title="Poner todas las edificaciones del enlace en 0 metros al mismo tiempo"
            >
              Quitar todos los edificios (0m)
            </Button>

            {editedTreeCount > 0 && (
              <Button
                variant="secondary"
                size="xs"
                onClick={() => {
                  restoreAllPointTreeHeights();
                  setToastMessage('Alturas satelitales ETH de árboles restauradas.');
                }}
                leftIcon={<RotateCcw className="w-3 h-3" />}
                title="Restaurar alturas satelitales ETH originales de los árboles"
              >
                Restaurar árboles
              </Button>
            )}

            {editedBldgCount > 0 && (
              <Button
                variant="secondary"
                size="xs"
                onClick={() => {
                  restoreAllPointBuildingHeights();
                  setToastMessage('Alturas satelitales de edificaciones restauradas.');
                }}
                leftIcon={<RotateCcw className="w-3 h-3" />}
                title="Restaurar alturas satelitales originales de edificaciones"
              >
                Restaurar edificios
              </Button>
            )}

            {/* Presets de Altura */}
            <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg p-0.5 shadow-2xs">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold px-1.5">Presets:</span>
              {[
                { label: '0m', val: 0, title: 'Sin vegetación (0m)' },
                { label: '5m', val: 5, title: 'Arbustos / maleza (5m - Shrubs)' },
                { label: '10m', val: 10, title: 'Árboles medianos (10m)' },
                { label: '15m', val: 15, title: 'Árboles altos (15m)' },
                { label: '20m', val: 20, title: 'Bosque denso (20m - Forest)' },
              ].map((pr) => (
                <button
                  key={pr.val}
                  type="button"
                  onClick={() => {
                    setBulkHeight(pr.val.toString());
                    if (selectedIndices.size > 0) {
                      handleApplyHeightToSelected('trees');
                    } else {
                      handleApplyBulkHeightToTrees(pr.val);
                    }
                  }}
                  title={pr.title}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                    bulkHeight === pr.val.toString()
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {pr.label}
                </button>
              ))}
            </div>

            {/* Input de altura personalizada y botón de aplicar */}
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">Altura:</span>
              <input
                type="number"
                step="1"
                min="0"
                max="150"
                value={bulkHeight}
                onChange={(e) => setBulkHeight(e.target.value)}
                className="w-14 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-1 text-xs font-bold text-slate-900 dark:text-slate-100 text-center focus:ring-1 focus:ring-emerald-500 focus:outline-none"
              />
              <span className="text-[11px] text-slate-500">m</span>
              <button
                type="button"
                onClick={() => handleApplyHeightToSelected('trees')}
                className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded font-semibold text-xs cursor-pointer shadow-xs transition-colors"
                title={
                  selectedIndices.size > 0
                    ? `Aplicar ${bulkHeight} m a las ${selectedIndices.size} filas seleccionadas`
                    : `Aplicar ${bulkHeight} m a todos los árboles`
                }
              >
                {selectedIndices.size > 0
                  ? `Fijar a seleccionados (${selectedIndices.size})`
                  : 'Fijar a todos'}
              </button>
            </div>
          </div>

          {/* Botones de Selección Rápida */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Seleccionados: <strong className="text-emerald-700 dark:text-emerald-400 font-mono">{selectedIndices.size}</strong>/{filteredPoints.length}
            </span>
            <button
              type="button"
              onClick={handleSelectAllFiltered}
              className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-300 dark:border-slate-700 text-[10px] font-semibold cursor-pointer"
            >
              Seleccionar todos
            </button>
            {selectedIndices.size > 0 && (
              <button
                type="button"
                onClick={handleDeselectAll}
                className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 text-slate-500 border border-slate-300 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-400 dark:border-slate-700 text-[10px] cursor-pointer"
              >
                Deseleccionar
              </button>
            )}
          </div>
        </div>

        {/* Controles de Búsqueda y Filtro dentro del Modal */}
        <div className="px-5 py-3 bg-slate-100/70 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar distancia ej: 4751 m o 4.75 km..."
              className="bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 dark:focus:border-emerald-500 focus:outline-none w-64 shadow-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-slate-200/70 dark:bg-slate-950 p-0.5 rounded-lg border border-slate-300/80 dark:border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setFilterMode('vegetation')}
                className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                  filterMode === 'vegetation'
                    ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800'
                }`}
              >
                🌳 Con árboles ({totalVegPoints})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('buildings')}
                className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                  filterMode === 'buildings'
                    ? 'bg-rose-600 text-white font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800'
                }`}
              >
                🏢 Con edificaciones ({totalBldgPoints})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('critical')}
                className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                  filterMode === 'critical'
                    ? 'bg-amber-600 text-white font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800'
                }`}
              >
                ⚠️ Críticos
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                  filterMode === 'all'
                    ? 'bg-sky-600 text-white font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800'
                }`}
              >
                Todos ({points.length})
              </button>
            </div>
          </div>
        </div>

        {/* Tabla Interactiva Completa */}
        <div className="flex-1 overflow-y-auto bg-slate-50/50 dark:bg-slate-950/60">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200 border-collapse">
            <thead className="bg-slate-100 dark:bg-slate-900 sticky top-0 z-10 text-[11px] text-slate-600 dark:text-slate-400 uppercase border-b border-slate-200 dark:border-slate-800 font-semibold shadow-xs">
              <tr>
                <th className="py-2.5 px-3 w-8 text-center" title="Seleccionar todas las filas">
                  <input
                    type="checkbox"
                    checked={selectedIndices.size === filteredPoints.length && filteredPoints.length > 0}
                    onChange={(e) => {
                      if (e.target.checked) {
                        handleSelectAllFiltered();
                      } else {
                        handleDeselectAll();
                      }
                    }}
                    className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3">Distancia (km / m)</th>
                <th className="py-2.5 px-2">Coordenadas</th>
                <th className="py-2.5 px-2 text-right">Terreno (m)</th>
                <th className="py-2.5 px-3 bg-emerald-100/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-x border-emerald-200 dark:border-emerald-900/40">
                  🌳 ALTURA ÁRBOL (VERDE)
                </th>
                <th className="py-2.5 px-3 bg-rose-100/70 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-r border-rose-200 dark:border-rose-900/40">
                  🏢 ALTURA EDIFICIO / ESTRUCTURA (ROJO)
                </th>
                <th className="py-2.5 px-2 text-right">Cota Sup. (m)</th>
                <th className="py-2.5 px-2 text-right">Margen LOS (m)</th>
                <th className="py-2.5 px-2 text-right">Margen Fresnel (m)</th>
                <th className="py-2.5 px-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono text-xs bg-white dark:bg-transparent">
              {filteredPoints.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-500 font-sans">
                    No se encontraron puntos con ese filtro. Prueba cambiar a{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setFilterMode('all');
                        setSearchQuery('');
                      }}
                      className="text-sky-600 dark:text-sky-400 underline cursor-pointer font-semibold"
                    >
                      Todos los puntos ({points.length})
                    </button>{' '}
                    para ver o agregar edificaciones/árboles en cualquier kilómetro.
                  </td>
                </tr>
              ) : (
                filteredPoints.map((pt) => {
                  const autoH = pt.altura_arbol_auto_m ?? pt.altura_arbol_m ?? 0;
                  const currH = pt.altura_arbol_m ?? 0;
                  const isTreeEdited =
                    pointTreeOverrides[pt.sample_index] !== undefined ||
                    Math.abs(currH - autoH) > 0.05;

                  const autoBldgH = pt.altura_edificio_auto_m ?? pt.altura_edificio_m ?? 0;
                  const currBldgH = pt.altura_edificio_m ?? 0;
                  const isBldgEdited =
                    pointBuildingOverrides[pt.sample_index] !== undefined ||
                    Math.abs(currBldgH - autoBldgH) > 0.05;

                  const isEdited = isTreeEdited || isBldgEdited;
                  const isSelected = selectedSampleIndex === pt.sample_index;

                  const obsTop =
                    pt.cota_obstruccion_m ??
                    pt.elevacion_terreno_m + Math.max(currH, currBldgH);
                  const losRef = pt.cota_los_worst_m ?? pt.cota_los_m;
                  const margenLos = pt.margen_los_m ?? losRef - obsTop;
                  const margenFresnel =
                    pt.margen_fresnel_m ?? pt.fresnel_inferior_m - obsTop;
                  const distMeters = Math.round(pt.distancia_km * 1000);

                  const inputValue =
                    draftHeights[pt.sample_index] !== undefined
                      ? draftHeights[pt.sample_index]
                      : currH.toString();

                  const bldgInputValue =
                    draftBuildingHeights[pt.sample_index] !== undefined
                      ? draftBuildingHeights[pt.sample_index]
                      : currBldgH.toString();

                  return (
                    <tr
                      id={`veg-row-${pt.sample_index}`}
                      key={pt.sample_index}
                      onClick={() => setSelectedSampleIndex(pt.sample_index)}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-sky-50 dark:bg-sky-950/60 ring-1 ring-inset ring-sky-400 dark:ring-sky-500/60'
                          : isEdited
                          ? 'bg-amber-50/70 hover:bg-amber-100/70 dark:bg-amber-950/20 dark:hover:bg-amber-950/30'
                          : 'hover:bg-slate-100/70 dark:hover:bg-slate-900/70'
                      }`}
                    >
                      <td
                        className="py-2 px-3 w-8 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={selectedIndices.has(pt.sample_index)}
                          onClick={(e) => handleRowCheckboxToggle(pt.sample_index, e)}
                          onChange={() => {}}
                          className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {pt.distancia_km.toFixed(3)} km
                        </span>{' '}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">({distMeters} m)</span>
                      </td>

                      <td className="py-2 px-2 text-slate-500 dark:text-slate-400 text-[11px] whitespace-nowrap">
                        {pt.lat.toFixed(5)}, {pt.lon.toFixed(5)}
                      </td>

                      <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-200">
                        {pt.elevacion_terreno_m.toFixed(1)}
                      </td>

                      {/* COLUMNA VERDE: ALTURA ÁRBOL */}
                      <td
                        className="py-1.5 px-3 bg-emerald-50/60 dark:bg-emerald-950/20 border-x border-emerald-100 dark:border-emerald-900/30"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="text-[10px] text-emerald-800/80 dark:text-slate-400 w-12 text-right"
                            title="Altura automática satelital ETH 10m"
                          >
                            Auto:{autoH.toFixed(0)}m
                          </span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            max="150"
                            value={inputValue}
                            onChange={(e) =>
                              handleHeightInputChange(pt.sample_index, e.target.value)
                            }
                            onBlur={() => {
                              setDraftHeights((prev) => {
                                const copy = { ...prev };
                                delete copy[pt.sample_index];
                                return copy;
                              });
                            }}
                            className={`w-16 bg-white dark:bg-slate-900 border rounded px-2 py-1 text-xs font-bold focus:outline-none ${
                              isTreeEdited
                                ? 'border-amber-400 text-amber-700 bg-amber-50/50 dark:border-amber-500 dark:text-amber-300 dark:bg-slate-900'
                                : 'border-slate-300 text-emerald-800 focus:border-emerald-600 dark:border-slate-700 dark:text-emerald-300 dark:focus:border-emerald-500'
                            }`}
                          />

                          {currH > 0 && (
                            <button
                              type="button"
                              title="Árbol talado / caído (poner en 0 m)"
                              onClick={() => {
                                setDraftHeights((prev) => {
                                  const copy = { ...prev };
                                  delete copy[pt.sample_index];
                                  return copy;
                                });
                                setPointTreeHeight(pt.sample_index, 0);
                              }}
                              className="flex items-center gap-0.5 px-1.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/80 dark:hover:bg-rose-900 dark:text-rose-300 dark:border-rose-800/70 text-[10px] font-sans font-semibold cursor-pointer transition-colors shadow-2xs"
                            >
                              <Scissors className="w-3 h-3" />
                              <span>0m</span>
                            </button>
                          )}

                          {isTreeEdited && (
                            <button
                              type="button"
                              title={`Restaurar altura satelital de árbol (${autoH.toFixed(1)} m)`}
                              onClick={() => {
                                setDraftHeights((prev) => {
                                  const copy = { ...prev };
                                  delete copy[pt.sample_index];
                                  return copy;
                                });
                                restorePointTreeHeight(pt.sample_index);
                              }}
                              className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700 cursor-pointer transition-colors"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>

                      {/* COLUMNA ROJA: ALTURA EDIFICIO / ESTRUCTURA */}
                      <td
                        className="py-1.5 px-3 bg-rose-50/60 dark:bg-rose-950/20 border-r border-rose-100 dark:border-rose-900/30"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="text-[10px] text-rose-800/80 dark:text-rose-300/80 w-12 text-right"
                            title="Altura satelital Google Open Buildings 2.5D + OSM"
                          >
                            Auto:{autoBldgH.toFixed(1)}m
                          </span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            max="250"
                            value={bldgInputValue}
                            onChange={(e) =>
                              handleBuildingHeightInputChange(pt.sample_index, e.target.value)
                            }
                            onBlur={() => {
                              setDraftBuildingHeights((prev) => {
                                const copy = { ...prev };
                                delete copy[pt.sample_index];
                                return copy;
                              });
                            }}
                            className={`w-16 bg-white dark:bg-slate-900 border rounded px-2 py-1 text-xs font-bold focus:outline-none ${
                              isBldgEdited
                                ? 'border-amber-400 text-amber-700 bg-amber-50/50 dark:border-amber-500 dark:text-amber-300 dark:bg-slate-900'
                                : currBldgH > 0
                                ? 'border-rose-300 text-rose-700 focus:border-rose-500 dark:border-rose-600 dark:text-rose-300 dark:focus:border-rose-400'
                                : 'border-slate-300 text-slate-500 focus:border-rose-500 dark:border-slate-700 dark:text-slate-400'
                            }`}
                          />

                          {currBldgH > 0 && (
                            <button
                              type="button"
                              title="Quitar / demoler edificación en este punto (poner en 0 m)"
                              onClick={() => {
                                setDraftBuildingHeights((prev) => {
                                  const copy = { ...prev };
                                  delete copy[pt.sample_index];
                                  return copy;
                                });
                                setPointBuildingHeight(pt.sample_index, 0);
                              }}
                              className="flex items-center gap-0.5 px-1.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/80 dark:hover:bg-rose-900 dark:text-rose-300 dark:border-rose-800/70 text-[10px] font-sans font-semibold cursor-pointer transition-colors shadow-2xs"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>0m</span>
                            </button>
                          )}

                          {isBldgEdited && (
                            <button
                              type="button"
                              title={`Restaurar altura satelital de edificación (${autoBldgH.toFixed(1)} m)`}
                              onClick={() => {
                                setDraftBuildingHeights((prev) => {
                                  const copy = { ...prev };
                                  delete copy[pt.sample_index];
                                  return copy;
                                });
                                restorePointBuildingHeight(pt.sample_index);
                              }}
                              className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700 cursor-pointer transition-colors"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          )}

                          {pt.tipo_estructura && currBldgH > 0 && (
                            <span className="text-[9px] font-sans px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 dark:bg-rose-950 dark:text-rose-300 dark:border-rose-800/60 uppercase font-semibold">
                              {pt.tipo_estructura.replace(/_/g, ' ')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2 px-2 text-right font-semibold text-slate-800 dark:text-slate-100">
                        {obsTop.toFixed(1)}
                      </td>

                      <td
                        className={`py-2 px-2 text-right font-semibold ${
                          margenLos < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {margenLos.toFixed(2)}
                      </td>

                      <td
                        className={`py-2 px-2 text-right font-semibold ${
                          margenFresnel < 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {margenFresnel.toFixed(2)}
                      </td>

                      <td className="py-2 px-3 font-sans text-[11px] whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {pt.status}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
    </Modal>
  );
};


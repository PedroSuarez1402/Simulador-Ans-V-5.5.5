import React, { useEffect, useMemo, useState } from 'react';
import { createBlankCpeNode, hasValidCpeCoords, useLinkStore } from '../store/useLinkStore';
import { KmzPlacemark, PmpCpeNode, SiteConfig, TopologyMode } from '../types';
import {
  CheckCircle2,
  Globe,
  Link2,
  MapPin,
  Network,
  RadioTower,
  Sparkles,
  X,
} from 'lucide-react';

interface KmzImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  placemarks: KmzPlacemark[];
  filename: string;
}

interface RowAssignment {
  name: string;
  lat: number;
  lon: number;
  height_m: number;
  ptpSlot: number | 'SKIP'; // 0 -> Sitio A, 1 -> Sitio B, 2 -> Sitio C...
  pmpRole: 'SKIP' | 'AP' | 'CPE';
}

export const KmzImportModal: React.FC<KmzImportModalProps> = ({
  isOpen,
  onClose,
  placemarks,
  filename,
}) => {
  const {
    topologyMode,
    pmpCpes,
    applyKmzToPtpSites,
    applyKmzToPmp,
  } = useLinkStore();

  const [targetMode, setTargetMode] = useState<TopologyMode>(topologyMode);
  const [replaceExistingCpes, setReplaceExistingCpes] = useState<boolean>(true);
  const [rows, setRows] = useState<RowAssignment[]>([]);

  const existingValidCpeCount = useMemo(
    () => pmpCpes.filter((c) => hasValidCpeCoords(c)).length,
    [pmpCpes]
  );

  // Inicializar pre-asignación inteligente cada vez que llega un nuevo KMZ
  useEffect(() => {
    if (!isOpen || placemarks.length === 0) return;

    setTargetMode(topologyMode);
    setReplaceExistingCpes(true);

    // Heurística sutil para detectar posible AP si algún nombre dice AP, Base, Torre Principal, Master, Nodo Central
    let apCandidateIdx = 0;
    const apRegex = /\b(ap|estaci[oó]n\s*base|base|master|central|principal|sector|torre\s*a)\b/i;
    const foundApIdx = placemarks.findIndex((p) => apRegex.test(p.name));
    if (foundApIdx >= 0) {
      apCandidateIdx = foundApIdx;
    }

    const initialRows: RowAssignment[] = placemarks.map((pt, idx) => {
      const isAp = idx === apCandidateIdx;
      return {
        name: pt.name || `Sitio ${idx + 1}`,
        lat: pt.lat,
        lon: pt.lon,
        height_m: isAp ? 30 : 20,
        ptpSlot: idx < 12 ? idx : 'SKIP',
        pmpRole: placemarks.length === 1 ? 'AP' : isAp ? 'AP' : 'CPE',
      };
    });

    setRows(initialRows);
  }, [isOpen, placemarks, topologyMode]);

  const maxPtpSlots = Math.max(4, placemarks.length);

  const handleSetPtpSlot = (rowIndex: number, value: string) => {
    const parsedSlot: number | 'SKIP' = value === 'SKIP' ? 'SKIP' : Number(value);
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx === rowIndex) {
          return { ...row, ptpSlot: parsedSlot };
        }
        // Evitar colisión si otro punto tenía asignado el mismo slot PTP
        if (parsedSlot !== 'SKIP' && row.ptpSlot === parsedSlot) {
          return { ...row, ptpSlot: 'SKIP' };
        }
        return row;
      })
    );
  };

  const handleSetPmpRole = (rowIndex: number, role: 'SKIP' | 'AP' | 'CPE') => {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx === rowIndex) {
          return {
            ...row,
            pmpRole: role,
            height_m: role === 'AP' && row.height_m === 20 ? 30 : row.height_m,
          };
        }
        // Solo puede haber 1 Estación Base (AP) por sector PMP
        if (role === 'AP' && row.pmpRole === 'AP') {
          return { ...row, pmpRole: 'CPE' };
        }
        return row;
      })
    );
  };

  const handleAutoAssignSequentialPtp = () => {
    setRows((prev) =>
      prev.map((r, idx) => ({
        ...r,
        ptpSlot: idx < 16 ? idx : 'SKIP',
      }))
    );
  };

  const handleAutoAssignRadialPmp = () => {
    setRows((prev) =>
      prev.map((r, idx) => ({
        ...r,
        pmpRole: idx === 0 ? 'AP' : 'CPE',
        height_m: idx === 0 ? Math.max(24, r.height_m) : r.height_m,
      }))
    );
  };

  const handleClearSelection = () => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        ptpSlot: 'SKIP',
        pmpRole: 'SKIP',
      }))
    );
  };

  const ptpAssignedOrdered = useMemo(() => {
    return rows
      .filter((r): r is RowAssignment & { ptpSlot: number } => typeof r.ptpSlot === 'number')
      .sort((a, b) => a.ptpSlot - b.ptpSlot);
  }, [rows]);

  const pmpApRow = useMemo(() => rows.find((r) => r.pmpRole === 'AP') || null, [rows]);
  const pmpCpeRows = useMemo(() => rows.filter((r) => r.pmpRole === 'CPE'), [rows]);

  const canConfirm =
    targetMode === 'PTP_MULTIHOP'
      ? ptpAssignedOrdered.length >= 1
      : Boolean(pmpApRow) || pmpCpeRows.length >= 1;

  const handleApplyImport = () => {
    if (!canConfirm) return;

    if (targetMode === 'PTP_MULTIHOP') {
      const sitesPayload: SiteConfig[] = ptpAssignedOrdered.map((r) => ({
        name: r.name.trim() || `Sitio ${String.fromCharCode(65 + r.ptpSlot)}`,
        lat: r.lat,
        lon: r.lon,
        height_m: Math.max(1, Number(r.height_m) || 24),
      }));
      applyKmzToPtpSites(sitesPayload);
      onClose();
      return;
    }

    const apPayload: SiteConfig | null = pmpApRow
      ? {
          name: pmpApRow.name.trim() || 'Estación Base (AP)',
          lat: pmpApRow.lat,
          lon: pmpApRow.lon,
          height_m: Math.max(1, Number(pmpApRow.height_m) || 30),
        }
      : null;

    const cpeOffset = replaceExistingCpes ? 0 : existingValidCpeCount;
    const cpesPayload: PmpCpeNode[] = pmpCpeRows.map((r, i) =>
      createBlankCpeNode(cpeOffset + i, {
        name: r.name.trim() || `Nodo ${String.fromCharCode(66 + cpeOffset + i)}`,
        lat: r.lat,
        lon: r.lon,
        height_m: Math.max(1, Number(r.height_m) || 15),
      })
    );

    applyKmzToPmp(apPayload, cpesPayload, replaceExistingCpes);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/60 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Encabezado */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Importar Marcadores Geográficos desde KMZ / KML
                </h3>
                <span className="text-[11px] font-mono bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 truncate max-w-[220px]">
                  {filename}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Se detectaron <strong>{placemarks.length}</strong> ubicaciones puntuales. Selecciona la topología destino y asigna cada sitio.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 cursor-pointer transition-colors"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector de Topología Destino + Acciones Rápidas */}
        <div className="px-5 py-3 bg-slate-100/80 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-slate-200/80 dark:bg-slate-950 p-1 rounded-xl border border-slate-300 dark:border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setTargetMode('PTP_MULTIHOP')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                targetMode === 'PTP_MULTIHOP'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>PTP Lineal (A → B → C)</span>
            </button>
            <button
              type="button"
              onClick={() => setTargetMode('PMP')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                targetMode === 'PMP'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              <span>PMP Radial (AP → Múltiples CPE)</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {targetMode === 'PTP_MULTIHOP' ? (
              <button
                type="button"
                onClick={handleAutoAssignSequentialPtp}
                className="flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium cursor-pointer transition-colors shadow-2xs"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                <span>Auto-asignar en secuencia (A → B → C...)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleAutoAssignRadialPmp}
                className="flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium cursor-pointer transition-colors shadow-2xs"
              >
                <RadioTower className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                <span>1.º como AP y resto como CPEs</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleClearSelection}
              className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-medium cursor-pointer transition-colors"
            >
              Omitir todos
            </button>
          </div>
        </div>

        {/* Tabla scrolleable de Placemarks */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 bg-slate-50/70 dark:bg-slate-900">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-300 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3 w-10">#</th>
                  <th className="py-2.5 px-3">Nombre del Sitio (Editable)</th>
                  <th className="py-2.5 px-3">Coordenadas WGS-84</th>
                  <th className="py-2.5 px-3 w-32">Altura Torre (m)</th>
                  <th className="py-2.5 px-3 w-60">
                    {targetMode === 'PTP_MULTIHOP'
                      ? 'Nodo Destino en Cadena PTP'
                      : 'Rol en Sector Multipunto (PMP)'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {rows.map((row, idx) => {
                  const isAssigned =
                    targetMode === 'PTP_MULTIHOP'
                      ? row.ptpSlot !== 'SKIP'
                      : row.pmpRole !== 'SKIP';

                  return (
                    <tr
                      key={`${idx}_${row.lat}_${row.lon}`}
                      className={
                        isAssigned
                          ? 'bg-blue-50/40 dark:bg-slate-900/60'
                          : 'opacity-65 hover:opacity-100 transition-opacity'
                      }
                    >
                      <td className="py-2 px-3 font-mono text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, name: e.target.value } : r
                                )
                              )
                            }
                            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-slate-900 dark:text-slate-100 font-medium focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {row.lat.toFixed(6)}, {row.lon.toFixed(6)}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min="1"
                          max="300"
                          step="1"
                          value={row.height_m}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, height_m: Math.max(1, Number(e.target.value) || 1) }
                                  : r
                              )
                            )
                          }
                          className="w-24 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-xs text-slate-900 dark:text-slate-100 font-mono text-center focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
                        />
                      </td>
                      <td className="py-2 px-3">
                        {targetMode === 'PTP_MULTIHOP' ? (
                          <select
                            value={String(row.ptpSlot)}
                            onChange={(e) => handleSetPtpSlot(idx, e.target.value)}
                            className={`w-full rounded-lg px-2.5 py-1 text-xs font-semibold border focus:ring-2 focus:ring-blue-600 focus:outline-none ${
                              row.ptpSlot !== 'SKIP'
                                ? 'bg-blue-50 dark:bg-sky-950/60 border-blue-300 dark:border-sky-700 text-blue-800 dark:text-sky-200'
                                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            <option value="SKIP">— Omitir este punto —</option>
                            {Array.from({ length: maxPtpSlots }).map((_, slotIdx) => {
                              const letter = String.fromCharCode(65 + slotIdx);
                              const roleDesc =
                                slotIdx === 0
                                  ? 'Origen Inicial'
                                  : `Salto ${slotIdx}`;
                              return (
                                <option key={slotIdx} value={String(slotIdx)}>
                                  Nodo {letter} ({roleDesc})
                                </option>
                              );
                            })}
                          </select>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleSetPmpRole(idx, 'AP')}
                              className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer transition-colors border ${
                                row.pmpRole === 'AP'
                                  ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                            >
                              AP Base
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSetPmpRole(idx, 'CPE')}
                              className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer transition-colors border ${
                                row.pmpRole === 'CPE'
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                            >
                              CPE
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSetPmpRole(idx, 'SKIP')}
                              className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors border ${
                                row.pmpRole === 'SKIP'
                                  ? 'bg-slate-700 text-white border-slate-700'
                                  : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              Omitir
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {targetMode === 'PMP' && existingValidCpeCount > 0 && (
            <label className="mt-3 inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer bg-white dark:bg-slate-950 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800">
              <input
                type="checkbox"
                checked={replaceExistingCpes}
                onChange={(e) => setReplaceExistingCpes(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
              />
              <span>
                Reemplazar los {existingValidCpeCount} CPE(s) actuales del sector (desmarca para anexarlos a la lista existente)
              </span>
            </label>
          )}
        </div>

        {/* Pie de confirmación */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {targetMode === 'PTP_MULTIHOP' ? (
              <span>
                Se cargarán <strong>{ptpAssignedOrdered.length}</strong> sitio(s) en modo{' '}
                <strong>PTP Lineal</strong>
                {ptpAssignedOrdered.length >= 2
                  ? ` (${ptpAssignedOrdered.length - 1} salto${ptpAssignedOrdered.length - 1 > 1 ? 's' : ''})`
                  : ''}
                .
              </span>
            ) : (
              <span>
                Sector <strong>PMP Radial</strong>:{' '}
                <strong>{pmpApRow ? `AP "${pmpApRow.name}"` : 'AP actual conservado'}</strong>{' '}
                &rarr; <strong>{pmpCpeRows.length}</strong> suscriptor(es) CPE.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium cursor-pointer transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={handleApplyImport}
              className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold shadow-sm cursor-pointer transition-colors"
            >
              Aplicar Nodos al Proyecto
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

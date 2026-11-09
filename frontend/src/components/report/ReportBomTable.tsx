import React from 'react';
import { PackageCheck, Trash2, RotateCcw, Plus } from 'lucide-react';
import { BOMItem } from '../../types';

interface ReportBomTableProps {
  bomItems: BOMItem[];
  loadingBom: boolean;
  loadDefaultBom: () => void;
  handleAddBomItem: () => void;
  handleClearBom: () => void;
  handleRemoveBomItem: (idx: number) => void;
  handleUpdateBomItem: (idx: number, field: keyof BOMItem, val: string | number) => void;
}

export const ReportBomTable: React.FC<ReportBomTableProps> = ({
  bomItems,
  loadingBom,
  loadDefaultBom,
  handleAddBomItem,
  handleClearBom,
  handleRemoveBomItem,
  handleUpdateBomItem,
}) => {
  return (
    <div className="bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-400 flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            2. Bill of Materials (BOM) — Lista de Equipos para Logística y Compras
          </h3>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Lista editable (opcional). Inicia en blanco para que puedas agregar o quitar libremente los ítems deseados.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {bomItems.length > 0 && (
            <button
              type="button"
              onClick={handleClearBom}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-xs font-semibold cursor-pointer transition-colors border border-transparent shadow-sm"
              title="Vaciar toda la lista de materiales"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Vaciar lista</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadDefaultBom}
            disabled={loadingBom}
            className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-xs font-semibold cursor-pointer transition-colors border border-transparent shadow-sm"
            title="Cargar lista sugerida según radios, antenas y alturas de torre"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${loadingBom ? 'animate-spin' : ''}`} />
            <span>Autogenerar según equipos</span>
          </button>
          <button
            type="button"
            onClick={handleAddBomItem}
            className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Añadir Ítem</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-slate-200/80 dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-400 uppercase font-semibold border-b border-slate-300 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-3 w-44">Part Number (Código)</th>
              <th className="py-2.5 px-2 w-20 text-center">Cant.</th>
              <th className="py-2.5 px-3">
                Descripción Técnica (Radio, Antena, Montaje, Conectores)
              </th>
              <th className="py-2.5 px-2 w-12 text-right"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
            {bomItems.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="py-8 px-4 text-center bg-slate-50/60 dark:bg-slate-950/40 text-slate-600 dark:text-slate-400"
                >
                  <PackageCheck className="w-7 h-7 mx-auto mb-1.5 text-slate-400 dark:text-slate-600 opacity-70" />
                  <span className="block text-xs font-semibold text-slate-800 dark:text-slate-300">
                    Lista de materiales vacía
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-1">
                    No se incluirán materiales en el reporte, salvo que pulses{' '}
                    <button
                      type="button"
                      className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline inline cursor-pointer"
                      onClick={handleAddBomItem}
                    >
                      + Añadir Ítem
                    </button>{' '}
                    o desees sugerirlos con{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      Autogenerar según equipos
                    </strong>
                    .
                  </span>
                </td>
              </tr>
            ) : (
              bomItems.map((item, idx) => (
                <tr
                  key={idx}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-900/60 transition-colors"
                >
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={item.part_number}
                      onChange={(e) => handleUpdateBomItem(idx, 'part_number', e.target.value)}
                      placeholder="ej. C050910M001A"
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono text-xs text-blue-700 dark:text-sky-300 font-bold focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      min="1"
                      max="1000"
                      value={item.quantity}
                      onChange={(e) =>
                        handleUpdateBomItem(idx, 'quantity', parseInt(e.target.value, 10) || 1)
                      }
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono text-xs text-center text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => handleUpdateBomItem(idx, 'description', e.target.value)}
                      placeholder="Descripción técnica del ítem o accesorio"
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1 text-xs text-slate-900 dark:text-slate-200 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
                    />
                  </td>
                  <td className="py-2 px-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemoveBomItem(idx)}
                      className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition-colors"
                      title="Eliminar ítem"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};


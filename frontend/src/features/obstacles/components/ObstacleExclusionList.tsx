import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ExclusionZone } from '../../../types';
import { Button } from '../../../components/ui';

interface ObstacleExclusionListProps {
  exclusionZones: ExclusionZone[];
  exStart: string;
  setExStart: (val: string) => void;
  exEnd: string;
  setExEnd: (val: string) => void;
  handleCreateExclusion: (e: React.FormEvent) => void;
  removeExclusionZone: (id: string) => void;
}

export const ObstacleExclusionList: React.FC<ObstacleExclusionListProps> = ({
  exclusionZones,
  exStart,
  setExStart,
  exEnd,
  setExEnd,
  handleCreateExclusion,
  removeExclusionZone,
}) => {
  return (
    <div className="flex flex-col gap-2">
      <form
        onSubmit={handleCreateExclusion}
        className="grid grid-cols-3 gap-2 text-xs bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-gray-200 dark:border-slate-800 items-end shadow-sm"
      >
        <div>
          <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">Km Inicial</label>
          <input
            type="number"
            step="0.1"
            min="0"
            value={exStart}
            onChange={(e) => setExStart(e.target.value)}
            className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-lg px-2 py-1 text-gray-900 dark:text-slate-100 font-mono text-xs focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">Km Final</label>
          <input
            type="number"
            step="0.1"
            min="0"
            value={exEnd}
            onChange={(e) => setExEnd(e.target.value)}
            className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-lg px-2 py-1 text-gray-900 dark:text-slate-100 font-mono text-xs focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none transition-colors"
          />
        </div>
        <div>
          <Button
            type="submit"
            variant="success"
            size="xs"
            leftIcon={<Plus className="w-3 h-3" />}
            className="w-full"
          >
            Excluir Tramo
          </Button>
        </div>
      </form>

      <div className="max-h-32 overflow-y-auto border border-gray-200 dark:border-slate-800/80 rounded-lg bg-white dark:bg-slate-950/60 shadow-sm">
        <table className="w-full text-left text-xs text-gray-700 dark:text-slate-300">
          <thead className="bg-gray-100 dark:bg-slate-900 text-[10px] text-gray-700 dark:text-slate-400 uppercase border-b border-gray-200 dark:border-slate-800 font-semibold">
            <tr>
              <th className="p-1.5">Tramo</th>
              <th className="p-1.5">Desde</th>
              <th className="p-1.5">Hasta</th>
              <th className="p-1.5 text-right">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono">
            {exclusionZones.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-2.5 text-center text-slate-500 italic text-[11px]">
                  Sin tramos excluidos.
                </td>
              </tr>
            ) : (
              exclusionZones.map((zone, idx) => (
                <tr key={zone.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                  <td className="p-1.5 text-slate-900 dark:text-slate-400 font-sans font-medium">Tramo #{idx + 1}</td>
                  <td className="p-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">{zone.inicio_km.toFixed(2)} km</td>
                  <td className="p-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">{zone.fin_km.toFixed(2)} km</td>
                  <td className="p-1.5 text-right">
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => removeExclusionZone(zone.id)}
                      title="Eliminar tramo"
                      className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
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


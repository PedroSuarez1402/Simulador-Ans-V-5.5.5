import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ManualObstacle } from '../../../types';
import { Button } from '../../../components/ui';

interface ObstacleManualListProps {
  obstacles: ManualObstacle[];
  obsName: string;
  setObsName: (val: string) => void;
  obsKm: string;
  setObsKm: (val: string) => void;
  obsHeight: string;
  setObsHeight: (val: string) => void;
  distanceKm: number;
  handleCreateObstacle: (e: React.FormEvent) => void;
  toggleObstacle: (id: string) => void;
  updateObstacle: (id: string, updates: Partial<ManualObstacle>) => void;
  removeObstacle: (id: string) => void;
}

export const ObstacleManualList: React.FC<ObstacleManualListProps> = ({
  obstacles,
  obsName,
  setObsName,
  obsKm,
  setObsKm,
  obsHeight,
  setObsHeight,
  distanceKm,
  handleCreateObstacle,
  toggleObstacle,
  updateObstacle,
  removeObstacle,
}) => {
  return (
    <div className="flex flex-col gap-2">
      <form
        onSubmit={handleCreateObstacle}
        className="grid grid-cols-12 gap-2 text-xs bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-gray-200 dark:border-slate-800 items-end shadow-sm"
      >
        <div className="col-span-5">
          <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">Nombre / Tipo</label>
          <input
            type="text"
            value={obsName}
            onChange={(e) => setObsName(e.target.value)}
            className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-gray-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <div className="col-span-2">
          <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">Km</label>
          <input
            type="number"
            step="0.05"
            min="0"
            max={distanceKm}
            value={obsKm}
            onChange={(e) => setObsKm(e.target.value)}
            className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <div className="col-span-2">
          <label className="text-[10px] text-gray-600 dark:text-slate-400 block mb-0.5 font-medium">Altura (m)</label>
          <input
            type="number"
            step="1"
            min="1"
            max="200"
            value={obsHeight}
            onChange={(e) => setObsHeight(e.target.value)}
            className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-gray-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-blue-600 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <div className="col-span-3">
          <Button
            type="submit"
            variant="primary"
            size="xs"
            leftIcon={<Plus className="w-3 h-3" />}
            className="w-full bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500"
          >
            Añadir
          </Button>
        </div>
      </form>

      <div className="max-h-32 overflow-y-auto border border-gray-200 dark:border-slate-800/80 rounded-lg bg-white dark:bg-slate-950/60 shadow-sm">
        <table className="w-full text-left text-xs text-gray-700 dark:text-slate-300">
          <thead className="bg-gray-100 dark:bg-slate-900 text-[10px] text-gray-700 dark:text-slate-400 uppercase border-b border-gray-200 dark:border-slate-800 font-semibold">
            <tr>
              <th className="p-1.5">Act.</th>
              <th className="p-1.5">Nombre</th>
              <th className="p-1.5">Km</th>
              <th className="p-1.5">Altura</th>
              <th className="p-1.5 text-right">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-slate-800/60 font-mono">
            {obstacles.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-2.5 text-center text-slate-500 italic text-[11px]">
                  Sin estructuras manuales añadidas.
                </td>
              </tr>
            ) : (
              obstacles.map((obs) => (
                <tr key={obs.id} className="hover:bg-gray-50 dark:hover:bg-slate-900/50">
                  <td className="p-1.5">
                    <input
                      type="checkbox"
                      checked={obs.activo}
                      onChange={() => toggleObstacle(obs.id)}
                      className="rounded border-gray-300 dark:border-slate-700 text-amber-500 cursor-pointer"
                    />
                  </td>
                  <td className="p-1.5 font-sans font-medium text-gray-900 dark:text-slate-100">{obs.nombre}</td>
                  <td className="p-1.5 text-amber-800 dark:text-amber-400 font-semibold">{obs.distancia_km.toFixed(2)} km</td>
                  <td className="p-1.5">
                    <input
                      type="number"
                      step="1"
                      value={obs.altura_m}
                      onChange={(e) =>
                        updateObstacle(obs.id, {
                          altura_m: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-14 bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded px-1.5 py-0.5 text-xs text-gray-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
                    />{' '}
                    m
                  </td>
                  <td className="p-1.5 text-right">
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => removeObstacle(obs.id)}
                      title="Eliminar estructura"
                      className="p-1 text-gray-400 hover:text-rose-600 dark:hover:text-rose-400"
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


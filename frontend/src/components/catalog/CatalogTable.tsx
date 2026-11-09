import React from 'react';
import { Search, Edit3, Trash2 } from 'lucide-react';
import { Antenna, Radio } from '../../types';
import { formatRxSensitivityEntry } from './catalogHelpers';

interface CatalogTableProps {
  activeTab: 'radios' | 'antennas';
  searchTerm: string;
  onSearchChange: (value: string) => void;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  paginatedRadios: Radio[];
  paginatedAntennas: Antenna[];
  onEditRadio: (r: Radio) => void;
  onDeleteRadio: (id: number, modelo: string) => void;
  onEditAntenna: (a: Antenna) => void;
  onDeleteAntenna: (id: number, modelo: string) => void;
}

export const CatalogTable: React.FC<CatalogTableProps> = ({
  activeTab,
  searchTerm,
  onSearchChange,
  totalItems,
  startIndex,
  endIndex,
  paginatedRadios,
  paginatedAntennas,
  onEditRadio,
  onDeleteRadio,
  onEditAntenna,
  onDeleteAntenna,
}) => {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={`Buscar en ${activeTab === 'radios' ? 'radios' : 'antenas'} por marca o modelo...`}
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
          />
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
          {totalItems === 0
            ? '0 registros'
            : `Mostrando ${startIndex + 1} - ${endIndex} de ${totalItems} registro(s)`}
        </span>
      </div>

      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto bg-white dark:bg-slate-950/60 shadow-sm">
        {activeTab === 'radios' ? (
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-200/80 dark:bg-slate-950 text-[11px] text-slate-700 dark:text-slate-400 uppercase font-semibold border-b border-slate-300 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3">Fabricante</th>
                <th className="py-2.5 px-3">Modelo</th>
                <th className="py-2.5 px-2 text-right">Banda (GHz)</th>
                <th className="py-2.5 px-2 text-right">Potencia TX</th>
                <th className="py-2.5 px-2 text-right">Throughput</th>
                <th className="py-2.5 px-2">Canales (MHz)</th>
                <th className="py-2.5 px-2">Modulación</th>
                <th className="py-2.5 px-2">Sensibilidad RX MCS (dBm)</th>
                <th className="py-2.5 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
              {paginatedRadios.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 font-mono">
                    No se encontraron equipos de radio
                  </td>
                </tr>
              ) : (
                paginatedRadios.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 text-slate-800 dark:text-slate-200 transition-colors"
                  >
                    <td className="py-2.5 px-3 text-slate-900 dark:text-slate-300 font-semibold">
                      {r.fabricante}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-blue-700 dark:text-sky-400 font-mono">
                      {r.modelo}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                      {r.frec_min_ghz ?? '?'} – {r.frec_max_ghz ?? '?'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-amber-700 dark:text-amber-300 font-bold">
                      +{r.tx_power_dbm ?? 28} dBm
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                      {r.throughput_gbps ?? '?'} Gbps
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {(r.anchos_banda_mhz || []).join(', ')}
                    </td>
                    <td className="py-2.5 px-2 text-[11px] text-slate-700 dark:text-slate-300 font-medium">
                      {r.modulacion || '4096-QAM'}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[10px] text-slate-600 dark:text-slate-400">
                      {r.sensibilidad_rx_dbm
                        ? Object.entries(r.sensibilidad_rx_dbm)
                          .map(([bw, s]) => formatRxSensitivityEntry(bw, s))
                          .join(' | ')
                        : 'Estándar'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditRadio(r)}
                          className="p-1.5 bg-slate-100 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-sky-900 text-blue-700 dark:text-sky-300 border border-slate-200 dark:border-transparent rounded-lg cursor-pointer transition-colors shadow-sm"
                          title="Editar radio"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRadio(r.id, r.modelo)}
                          className="p-1.5 bg-slate-100 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 border border-slate-200 dark:border-transparent rounded-lg cursor-pointer transition-colors shadow-sm"
                          title="Eliminar radio"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-200/80 dark:bg-slate-950 text-[11px] text-slate-700 dark:text-slate-400 uppercase font-semibold border-b border-slate-300 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3">Fabricante</th>
                <th className="py-2.5 px-3">Modelo</th>
                <th className="py-2.5 px-2 text-right">Ganancia</th>
                <th className="py-2.5 px-2 text-right">Beamwidth</th>
                <th className="py-2.5 px-2 text-right">Diámetro</th>
                <th className="py-2.5 px-2 text-right">Banda (GHz)</th>
                <th className="py-2.5 px-2">Polarización</th>
                <th className="py-2.5 px-2">Blindaje / Radomo</th>
                <th className="py-2.5 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
              {paginatedAntennas.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 font-mono">
                    No se encontraron antenas directivas
                  </td>
                </tr>
              ) : (
                paginatedAntennas.map((a) => (
                  <tr
                    key={a.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 text-slate-800 dark:text-slate-200 transition-colors"
                  >
                    <td className="py-2.5 px-3 text-slate-900 dark:text-slate-300 font-semibold">
                      {a.fabricante}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-emerald-700 dark:text-emerald-400 font-mono">
                      {a.modelo}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-amber-700 dark:text-amber-300">
                      {a.ganancia_dbi} dBi
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                      {a.beamwidth_deg ? `${a.beamwidth_deg}°` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                      {a.diametro_m ? `${a.diametro_m} m` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                      {a.frec_min_ghz ?? '?'} – {a.frec_max_ghz ?? '?'}
                    </td>
                    <td className="py-2.5 px-2 text-[11px] text-slate-700 dark:text-slate-300">
                      {a.polarizacion || 'Doble'}
                    </td>
                    <td className="py-2.5 px-2 text-[11px] text-slate-600 dark:text-slate-400">
                      {a.blindaje_radomo || 'Estándar'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditAntenna(a)}
                          className="p-1.5 bg-slate-100 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-sky-900 text-blue-700 dark:text-sky-300 border border-slate-200 dark:border-transparent rounded-lg cursor-pointer transition-colors shadow-sm"
                          title="Editar antena"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAntenna(a.id, a.modelo)}
                          className="p-1.5 bg-slate-100 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 border border-slate-200 dark:border-transparent rounded-lg cursor-pointer transition-colors shadow-sm"
                          title="Eliminar antena"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};


import React from 'react';
import { Activity, RotateCcw } from 'lucide-react';
import { Badge, Button, Modal } from '../../../components/ui';
import { MCSModeResult, Radio, RFBudgetResponse } from '../../../types';

interface EquipmentMcsModalProps {
  isOpen: boolean;
  onClose: () => void;
  radioA?: Radio;
  channelMhz: number;
  budget: RFBudgetResponse | null;
  mcsRows: MCSModeResult[];
  selectedMcsMode: string | null;
  onSelectMcsMode: (mode: string | null) => void;
}

// Modal con tabla comparativa de escalones MCS, fade margin y disponibilidad ITU-R
export const EquipmentMcsModal: React.FC<EquipmentMcsModalProps> = ({
  isOpen,
  onClose,
  radioA,
  channelMhz,
  budget,
  mcsRows,
  selectedMcsMode,
  onSelectMcsMode,
}) => {
  const reference9999Modo = React.useMemo(() => {
    const qualifying = mcsRows.filter((r) => r.alcanzable && r.disponibilidad_pct >= 99.99);
    if (qualifying.length === 0) return null;
    return [...qualifying].reverse().reduce((best, cur) =>
      cur.disponibilidad_pct < best.disponibilidad_pct ? cur : best
    ).modo;
  }, [mcsRows]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-5xl"
      title={
        <div className="flex items-center gap-2 flex-wrap">
          <span>Matriz Automática MCS vs. Throughput Real y Multitrayecto ITU-R</span>
          <span className="text-xs font-mono bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-100 px-2 py-0.5 rounded font-semibold">
            {radioA?.fabricante} {radioA?.modelo} @ {channelMhz} MHz
          </span>
        </div>
      }
      icon={<Activity className="w-4 h-4 text-blue-600 dark:text-sky-400" />}
      bodyClassName="p-4 sm:p-5 overflow-y-auto flex flex-col gap-4 bg-slate-100/50 dark:bg-slate-900"
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
        <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
          <span className="text-[11px] text-slate-600 dark:text-slate-400 block font-medium">
            Nivel RX Estimado
          </span>
          <strong className="text-base font-mono text-blue-700 dark:text-sky-400 font-bold">
            {(budget?.nivel_rx_dbm ?? 0).toFixed(1)} dBm
          </strong>
        </div>

        <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
          <span className="text-[11px] text-slate-600 dark:text-slate-400 block font-medium">
            {selectedMcsMode ? 'Modulación Seleccionada' : 'Modulación Alcanzable'}
          </span>
          <strong className="text-base font-mono text-emerald-700 dark:text-emerald-400 font-bold">
            {budget?.modo_mcs_alcanzable ?? 'N/A'}
          </strong>
        </div>

        <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
          <span className="text-[11px] text-slate-600 dark:text-slate-400 block font-medium">
            Capacidad Útil Neta
          </span>
          <strong className="text-base font-mono text-slate-900 dark:text-slate-100 font-bold">
            {(budget?.capacidad_util_mbps ?? 0).toFixed(1)} Mbps
          </strong>
        </div>

        <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
          <span className="text-[11px] text-slate-600 dark:text-slate-400 block font-medium">
            Disponibilidad Enlace (P₀)
          </span>
          <strong className="text-base font-mono text-emerald-700 dark:text-emerald-400 font-bold">
            {(budget?.disponibilidad_estimada_pct ?? 0).toFixed(4)}%
          </strong>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-slate-600 dark:text-slate-400">
        <span>
          Haz clic en cualquier fila alcanzable para evaluar el enlace con esa modulación.
        </span>
        {selectedMcsMode && (
          <Button
            variant="secondary"
            size="xs"
            onClick={() => onSelectMcsMode(null)}
            leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
          >
            Restaurar Automático
          </Button>
        )}
      </div>

      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl overflow-y-auto overflow-x-auto max-h-[60vh] shadow-sm">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-300 uppercase font-semibold border-b border-slate-200 dark:border-slate-800 shadow-2xs">
            <tr>
              <th className="py-2.5 px-3">MCS / Modo</th>
              <th className="py-2.5 px-2">Modulación</th>
              <th className="py-2.5 px-2 text-right">Umbral RX (dBm)</th>
              <th className="py-2.5 px-2 text-right">RX Actual (dBm)</th>
              <th className="py-2.5 px-2 text-right">Fade Margin (dB)</th>
              <th className="py-2.5 px-2 text-right">Disponibilidad ITU-R (%)</th>
              <th className="py-2.5 px-2 text-right">Capacidad Neta (Mbps)</th>
              <th className="py-2.5 px-3">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono text-slate-700 dark:text-slate-200">
            {mcsRows.map((r) => {
              const isActive = r.modo === budget?.modo_mcs_alcanzable;
              const isRef9999 = r.modo === reference9999Modo;
              return (
                <tr
                  key={r.modo}
                  onClick={() => {
                    if (r.alcanzable) {
                      onSelectMcsMode(r.modo);
                    }
                  }}
                  title={
                    r.alcanzable
                      ? `Clic para activar ${r.modo} y recalcular el enlace`
                      : 'Modulación por debajo del umbral RX'
                  }
                  className={
                    r.alcanzable
                      ? isActive
                        ? 'bg-blue-50/70 dark:bg-sky-950/40 font-semibold cursor-pointer'
                        : isRef9999
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/30 font-semibold cursor-pointer hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 transition-colors'
                        : 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors'
                      : 'opacity-40 bg-slate-100/50 dark:bg-slate-950/40 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                  }
                >
                  <td className="py-2 px-3 font-bold text-slate-900 dark:text-slate-100">
                    {r.modo}
                    {isActive && (
                      <Badge variant="info" size="xs" className="ml-2 font-sans font-bold">
                        {selectedMcsMode === r.modo ? 'MANUAL' : 'ACTIVO'}
                      </Badge>
                    )}
                  </td>
                  <td className="py-2 px-2 text-slate-800 dark:text-slate-300 font-sans">
                    {r.modulacion}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-600 dark:text-slate-400">
                    {r.umbral_rx_dbm.toFixed(1)}
                  </td>
                  <td className="py-2 px-2 text-right text-blue-700 dark:text-sky-400 font-semibold">
                    {(budget?.nivel_rx_dbm ?? 0).toFixed(1)}
                  </td>
                  <td
                    className={`py-2 px-2 text-right font-bold ${
                      r.fade_margin_db >= 28
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : r.fade_margin_db >= 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {r.fade_margin_db.toFixed(1)}
                  </td>
                  <td
                    className={`py-2 px-2 text-right ${
                      isRef9999
                        ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {r.disponibilidad_pct.toFixed(4)}%
                  </td>
                  <td className="py-2 px-2 text-right font-bold text-amber-800 dark:text-amber-300">
                    {r.capacidad_neta_mbps.toFixed(1)}
                  </td>
                  <td className="py-2 px-3">
                    {r.alcanzable ? (
                      <Badge variant="success" size="xs">
                        ALCANZABLE
                      </Badge>
                    ) : (
                      <Badge variant="danger" size="xs">
                        RX BAJO UMBRAL
                      </Badge>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  );
};

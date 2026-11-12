import React from 'react';
import { Radio, Users, CheckCircle2, AlertTriangle, Compass } from 'lucide-react';
import { PmpSummaryData } from '../hooks/useReportModal';
import { toDMS } from './reportHelpers';
import { Badge } from '../../../components/ui';

interface ReportPmpPreviewProps {
  summary: PmpSummaryData;
}

export const ReportPmpPreview: React.FC<ReportPmpPreviewProps> = ({ summary }) => {
  return (
    <div className="space-y-3 text-xs">
      {/* Tarjetas Superiores: AP y KPIs Sectoriales */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Estación Base AP */}
        <div className="bg-white dark:bg-slate-950/90 border border-blue-200 dark:border-sky-900/60 rounded-xl p-3.5 space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
            <span className="font-bold text-blue-700 dark:text-sky-400 flex items-center gap-1.5">
              <Radio className="w-4 h-4" />
              Estación Base (AP): {summary.ap.name || 'AP Sectorial'}
            </span>
            <Badge variant="info" size="xs">
              Torre {summary.ap.height_m}m
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
            <span className="text-slate-600 dark:text-slate-400 font-medium">Coord. DMS:</span>
            <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
              {toDMS(summary.ap.lat, true)}, {toDMS(summary.ap.lon, false)}
            </span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">Elevación Terreno:</span>
            <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
              {summary.elevAp.toFixed(0)} msnm
            </span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">Total Clientes (CPEs):</span>
            <span className="font-mono text-blue-700 dark:text-sky-300 font-bold text-right">
              {summary.totalCpes} Suscriptores
            </span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">Topología:</span>
            <span className="font-mono text-slate-700 dark:text-slate-300 text-right font-semibold">
              Punto a Multipunto (PMP Radial)
            </span>
          </div>
        </div>

        {/* Resumen Sectorial */}
        <div className="bg-white dark:bg-slate-950/90 border border-emerald-200 dark:border-emerald-900/60 rounded-xl p-3.5 space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
            <span className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Users className="w-4 h-4" />
              Resumen de Cobertura Sectorial
            </span>
            <Badge variant={summary.cpesCumplen9999 === summary.totalCpes ? 'success' : 'warning'} size="xs">
              {summary.cpesCumplen9999}/{summary.totalCpes} al 99.99%
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
            <span className="text-slate-600 dark:text-slate-400 font-medium">Clientes con LOS Despejada:</span>
            <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-semibold">
              {summary.cpesDespejadosLos} de {summary.totalCpes}
            </span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">Disponibilidad Mínima:</span>
            <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-right">
              {summary.disponibilidadMinimaPct.toFixed(4)}%
            </span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">Capacidad Promedio CPE:</span>
            <span className="font-mono text-blue-700 dark:text-sky-300 font-bold text-right">
              {summary.capacidadPromedioMbps > 0
                ? `${summary.capacidadPromedioMbps.toFixed(1)} Mbps`
                : '180.0 Mbps'}
            </span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">Cumplimiento Global:</span>
            <span className="font-mono text-slate-700 dark:text-slate-300 text-right font-semibold">
              {summary.cpesCumplen9999 === summary.totalCpes ? '100% Operativo' : 'Requiere Revisión'}
            </span>
          </div>
        </div>
      </div>

      {/* Lista detallada de Suscriptores CPEs */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Suscriptores CPE Conectados ({summary.cpes.length})
          </span>
          <span className="text-[11px] text-slate-600 dark:text-slate-400">
            Visualiza el azimut, tilt y nivel de recepción hacia cada cliente
          </span>
        </div>

        <div className="max-h-[300px] overflow-y-auto space-y-2 pr-1.5">
          {summary.cpes.map((cpeData, idx) => (
            <div
              key={cpeData.cpe.id || idx}
              className="bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-1.5">
                <span className="font-bold text-slate-900 dark:text-slate-200 flex items-center gap-1.5 text-xs">
                  <Compass className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  CPE {idx + 1}: {cpeData.cpe.name || `Suscriptor ${idx + 1}`}
                </span>

                <div className="flex items-center gap-1.5">
                  <Badge variant="danger" size="xs">
                    Torre {cpeData.cpe.height_m}m
                  </Badge>
                  <Badge variant="neutral" size="xs">
                    {cpeData.distKm.toFixed(3)} km
                  </Badge>
                  <Badge
                    variant={
                      cpeData.statusLos === 'DESPEJADO'
                        ? 'success'
                        : cpeData.statusLos === 'ADVERTENCIA_FRESNEL'
                        ? 'warning'
                        : 'danger'
                    }
                    size="xs"
                  >
                    {cpeData.statusLos}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono text-slate-600 dark:text-slate-400">
                <div className="bg-slate-50 dark:bg-slate-900/40 p-1.5 rounded border border-slate-200/60 dark:border-slate-800/40">
                  <span className="text-slate-500 block font-sans">Coord. DMS:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {toDMS(cpeData.cpe.lat, true)}, {toDMS(cpeData.cpe.lon, false)}
                  </span>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900/40 p-1.5 rounded border border-slate-200/60 dark:border-slate-800/40">
                  <span className="text-slate-500 block font-sans">Azimut / Tilt (AP→CPE):</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    {cpeData.azimuth.toFixed(2)}° N
                  </span>{' '}
                  <span className="text-amber-700 dark:text-amber-300">({cpeData.tilt})</span>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900/40 p-1.5 rounded border border-slate-200/60 dark:border-slate-800/40">
                  <span className="text-slate-500 block font-sans">Nivel RX / Fade:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {cpeData.rxDbm?.toFixed(1) ?? '-55.0'} dBm ({cpeData.fadeMargin?.toFixed(1) ?? '28.0'} dB)
                  </span>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900/40 p-1.5 rounded border border-slate-200/60 dark:border-slate-800/40">
                  <span className="text-slate-500 block font-sans">Modulación / Capacidad:</span>
                  <span className="font-bold text-blue-700 dark:text-sky-300">
                    {cpeData.modulation} ({cpeData.throughput?.toFixed(1) ?? '200.0'} Mbps)
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

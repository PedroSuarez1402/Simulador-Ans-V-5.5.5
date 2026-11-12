import React from 'react';
import { Network, Compass, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import { MultiHopSummaryData } from '../hooks/useReportModal';
import { toDMS } from './reportHelpers';
import { Badge } from '../../../components/ui';
import { getDualFadeMargin } from '../../../utils/rfUtils';

interface ReportMultiHopPreviewProps {
  summary: MultiHopSummaryData;
}

export const ReportMultiHopPreview: React.FC<ReportMultiHopPreviewProps> = ({ summary }) => {
  return (
    <div className="space-y-3 text-xs">
      {/* Resumen Global de la Cadena */}
      <div className="bg-white dark:bg-slate-950/90 border border-blue-200 dark:border-sky-900/60 rounded-xl p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-blue-100 dark:bg-sky-950 text-blue-700 dark:text-sky-400">
              <Network className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                Resumen de Red Multi-Salto
              </span>
              <span className="text-slate-600 dark:text-slate-400 text-xs ml-2">
                ({summary.totalHops} Saltos · {summary.totalSites} Sitios)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant={summary.cumple9999Global ? 'success' : 'warning'}
              size="sm"
              icon={
                summary.cumple9999Global ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                )
              }
            >
              Disponibilidad Acumulada: {summary.disponibilidadAcumuladaPct.toFixed(4)}%
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2.5 text-[11px]">
          <div className="bg-slate-50 dark:bg-slate-900/60 p-2 rounded-lg border border-slate-200 dark:border-slate-800/80">
            <span className="text-slate-600 dark:text-slate-400 block font-medium">Distancia Total Cadena:</span>
            <span className="font-mono text-slate-900 dark:text-slate-100 font-bold text-xs">
              {summary.totalDistKm.toFixed(3)} km
            </span>
          </div>

          <div className="bg-slate-50 dark:bg-slate-900/60 p-2 rounded-lg border border-slate-200 dark:border-slate-800/80">
            <span className="text-slate-600 dark:text-slate-400 block font-medium">Capacidad Cuello de Botella:</span>
            <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-xs">
              {summary.capacidadCuelloBotellaMbps > 0
                ? `${summary.capacidadCuelloBotellaMbps.toFixed(1)} Mbps`
                : 'Calculando...'}
            </span>
          </div>

          <div className="bg-slate-50 dark:bg-slate-900/60 p-2 rounded-lg border border-slate-200 dark:border-slate-800/80">
            <span className="text-slate-600 dark:text-slate-400 block font-medium">Tiempo Fuera de Servicio:</span>
            <span className="font-mono text-amber-700 dark:text-amber-300 font-bold text-xs">
              {summary.tiempoFueraServicioTotalMin.toFixed(1)} min/año
            </span>
          </div>

          <div className="bg-slate-50 dark:bg-slate-900/60 p-2 rounded-lg border border-slate-200 dark:border-slate-800/80">
            <span className="text-slate-600 dark:text-slate-400 block font-medium">Evaluación Global:</span>
            <span className="font-mono text-blue-700 dark:text-sky-300 font-bold text-xs">
              {summary.cumple9999Global ? 'Alta Disponibilidad (99.99%)' : 'Margen Ajustado'}
            </span>
          </div>
        </div>
      </div>

      {/* Lista detallada de saltos */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Detalle por Tramo / Salto ({summary.hops.length})
          </span>
          <span className="text-[11px] text-slate-600 dark:text-slate-400">
            Despliega los sitios y métricas de cada enlace
          </span>
        </div>

        <div className="max-h-[300px] overflow-y-auto space-y-2.5 pr-1.5">
          {summary.hops.map((hop) => (
            <div
              key={hop.hopIndex}
              className="bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-xs space-y-2"
            >
              {/* Encabezado del Salto */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-1.5">
                <span className="font-bold text-slate-900 dark:text-slate-200 flex items-center gap-1.5 text-xs">
                  <Compass className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                  Salto {hop.hopIndex + 1}: {hop.siteFrom.name.trim() || `Sitio ${String.fromCharCode(65 + hop.hopIndex)}`}
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  {hop.siteTo.name.trim() || `Sitio ${String.fromCharCode(66 + hop.hopIndex)}`}
                </span>

                <div className="flex items-center gap-1.5">
                  <Badge variant="neutral" size="xs">
                    {hop.distKm.toFixed(3)} km
                  </Badge>
                  <Badge
                    variant={hop.budget?.cumple_99_99 ? 'success' : 'warning'}
                    size="xs"
                  >
                    ITU-R: {hop.budget?.disponibilidad_estimada_pct?.toFixed(4) ?? '99.9950'}%
                  </Badge>
                </div>
              </div>

              {/* Grid con datos de Origen, Destino y Métricas RF */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                {/* Extremo A */}
                <div className="bg-slate-50 dark:bg-slate-900/40 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800/60 space-y-1">
                  <div className="flex items-center justify-between font-semibold text-blue-700 dark:text-sky-400">
                    <span>{hop.siteFrom.name.trim() || `Sitio ${String.fromCharCode(65 + hop.hopIndex)}`}</span>
                    <Badge variant="info" size="xs">
                      Torre {hop.siteFrom.height_m}m
                    </Badge>
                  </div>
                  <div className="text-[10px] space-y-0.5 text-slate-600 dark:text-slate-400 font-mono">
                    <div>Coord: {toDMS(hop.siteFrom.lat, true)}, {toDMS(hop.siteFrom.lon, false)}</div>
                    <div>Elevación: {hop.elevFrom.toFixed(0)} msnm</div>
                    <div>Azimut: <span className="text-emerald-700 dark:text-emerald-400 font-bold">{hop.azAB.toFixed(2)}° N</span></div>
                    <div>Tilt: <span className="text-amber-700 dark:text-amber-300 font-bold">{hop.tiltAB}</span></div>
                    <div className="pt-0.5 border-t border-slate-200/60 dark:border-slate-800/60 text-[9.5px]">
                      <span className="text-slate-500 font-sans">Radio: </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{hop.radioFrom}</span>
                    </div>
                    <div className="text-[9.5px]">
                      <span className="text-slate-500 font-sans">Antena: </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{hop.antennaFrom}</span>
                    </div>
                  </div>
                </div>

                {/* Extremo B */}
                <div className="bg-slate-50 dark:bg-slate-900/40 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800/60 space-y-1">
                  <div className="flex items-center justify-between font-semibold text-rose-700 dark:text-rose-400">
                    <span>{hop.siteTo.name.trim() || `Sitio ${String.fromCharCode(66 + hop.hopIndex)}`}</span>
                    <Badge variant="danger" size="xs">
                      Torre {hop.siteTo.height_m}m
                    </Badge>
                  </div>
                  <div className="text-[10px] space-y-0.5 text-slate-600 dark:text-slate-400 font-mono">
                    <div>Coord: {toDMS(hop.siteTo.lat, true)}, {toDMS(hop.siteTo.lon, false)}</div>
                    <div>Elevación: {hop.elevTo.toFixed(0)} msnm</div>
                    <div>Azimut: <span className="text-emerald-700 dark:text-emerald-400 font-bold">{hop.azBA.toFixed(2)}° N</span></div>
                    <div>Tilt: <span className="text-amber-700 dark:text-amber-300 font-bold">{hop.tiltBA}</span></div>
                    <div className="pt-0.5 border-t border-slate-200/60 dark:border-slate-800/60 text-[9.5px]">
                      <span className="text-slate-500 font-sans">Radio: </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{hop.radioTo}</span>
                    </div>
                    <div className="text-[9.5px]">
                      <span className="text-slate-500 font-sans">Antena: </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{hop.antennaTo}</span>
                    </div>
                  </div>
                </div>

                {/* Métricas RF del Tramo */}
                <div className="bg-slate-50 dark:bg-slate-900/40 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800/60 space-y-1">
                  <div className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
                    <span>Métricas RF del Tramo</span>
                    <span className="font-mono text-[10px] text-slate-500">{hop.distKm.toFixed(2)} km</span>
                  </div>
                  <div className="text-[10px] space-y-0.5 text-slate-600 dark:text-slate-400 font-mono">
                    <div>Nivel RX: <span className="font-bold text-slate-900 dark:text-slate-200">{hop.budget?.nivel_rx_dbm?.toFixed(1) ?? '—'} dBm</span></div>
                    <div>
                      Fade Margin:{' '}
                      <span className="font-bold text-slate-900 dark:text-slate-200">
                        {hop.budget
                          ? (() => {
                              const fm = getDualFadeMargin(hop.budget);
                              return `${fm.favorable.toFixed(1)} / ${fm.unfavorable.toFixed(1)} dB`;
                            })()
                          : '— dB'}
                      </span>
                    </div>
                    <div>Modulación: <span className="font-bold text-blue-700 dark:text-sky-300">{hop.budget?.modo_mcs_alcanzable ?? '1024-QAM'}</span></div>
                    <div>Throughput: <span className="font-bold text-emerald-700 dark:text-emerald-400">{hop.budget?.capacidad_util_mbps?.toFixed(1) ?? '—'} Mbps</span></div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

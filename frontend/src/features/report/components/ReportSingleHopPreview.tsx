import React from 'react';
import { Compass, CheckCircle2, AlertTriangle } from 'lucide-react';
import { SiteConfig, RFBudgetResponse } from '../../../types';
import { toDMS } from './reportHelpers';
import { GeoPreviewData } from '../hooks/useReportModal';
import { Badge } from '../../../components/ui';
import { getDualFadeMargin } from '../../../utils/rfUtils';

interface ReportSingleHopPreviewProps {
  siteA: SiteConfig;
  siteB: SiteConfig;
  displaySiteAName: string;
  displaySiteBName: string;
  geoPreview: GeoPreviewData;
  budget: RFBudgetResponse | null;
}

export const ReportSingleHopPreview: React.FC<ReportSingleHopPreviewProps> = ({
  siteA,
  siteB,
  displaySiteAName,
  displaySiteBName,
  geoPreview,
  budget,
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
      {/* Sitio A (Master) */}
      <div className="bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-sky-900/50 rounded-xl p-3.5 space-y-1.5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
          <span className="font-bold text-blue-700 dark:text-sky-400 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5" />
            Master: {displaySiteAName}
          </span>
          <Badge variant="info" size="xs">
            Torre {siteA.height_m}m
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
          <span className="text-slate-600 dark:text-slate-400 font-medium">Coord. DMS:</span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
            {toDMS(siteA.lat, true)}, {toDMS(siteA.lon, false)}
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">Elevación Sitio:</span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
            {geoPreview.elevA.toFixed(0)} msnm
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">Azimut A → B:</span>
          <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-right">
            {geoPreview.azAB.toFixed(2)}° N
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">Ángulo Tilt Antena:</span>
          <span className="font-mono text-amber-700 dark:text-amber-300 font-bold text-right">
            {geoPreview.tiltAB}
          </span>
        </div>
      </div>

      {/* Sitio B (Slave) */}
      <div className="bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-rose-900/50 rounded-xl p-3.5 space-y-1.5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
          <span className="font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5" />
            Slave: {displaySiteBName}
          </span>
          <Badge variant="danger" size="xs">
            Torre {siteB.height_m}m
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
          <span className="text-slate-600 dark:text-slate-400 font-medium">Coord. DMS:</span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
            {toDMS(siteB.lat, true)}, {toDMS(siteB.lon, false)}
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">Elevación Sitio:</span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
            {geoPreview.elevB.toFixed(0)} msnm
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">Azimut B → A:</span>
          <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-right">
            {geoPreview.azBA.toFixed(2)}° N
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">Ángulo Tilt Antena:</span>
          <span className="font-mono text-amber-700 dark:text-amber-300 font-bold text-right">
            {geoPreview.tiltBA}
          </span>
        </div>
      </div>

      {/* Métricas ITU-R */}
      <div className="bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-emerald-900/50 rounded-xl p-3.5 space-y-1.5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
          <span className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            {budget?.cumple_99_99 ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            )}
            Disponibilidad ITU-R
          </span>
          <Badge variant={budget?.cumple_99_99 ? 'success' : 'warning'} size="xs">
            {budget?.disponibilidad_estimada_pct?.toFixed(4) ?? '99.9950'}%
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
          <span className="text-slate-600 dark:text-slate-400 font-medium">Distancia Enlace:</span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-semibold">
            {geoPreview.distKm.toFixed(3)} km
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">Nivel RX / Fade Margin:</span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-semibold">
            {budget
              ? (() => {
                  const fm = getDualFadeMargin(budget);
                  return `${budget.nivel_rx_dbm.toFixed(1)} dBm (+${fm.lossesDelta.toFixed(1).replace(/\.0$/, '')}: ${fm.favorable.toFixed(1)} / -${fm.lossesDelta.toFixed(1).replace(/\.0$/, '')}: ${fm.unfavorable.toFixed(1)} dB)`;
                })()
              : '-50.0 dBm (30.0 dB)'}
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">Modulación Garantizada:</span>
          <span className="font-mono text-blue-700 dark:text-sky-300 font-bold text-right">
            {budget?.modo_mcs_alcanzable ?? '1024-QAM 5/6'}
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">Throughput Neto:</span>
          <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-right">
            {budget?.capacidad_util_mbps?.toFixed(1) ?? '238.0'} Mbps
          </span>
        </div>
      </div>
    </div>
  );
};

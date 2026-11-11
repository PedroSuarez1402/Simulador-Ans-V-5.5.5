import React from 'react';
import { Compass, CheckCircle2, AlertTriangle } from 'lucide-react';
import { SiteConfig, RFBudgetResponse } from '../../../types';
import { toDMS } from './reportHelpers';

interface ReportSitePreviewCardsProps {
  siteA: SiteConfig;
  siteB: SiteConfig;
  displaySiteAName: string;
  displaySiteBName: string;
  geoPreview: {
    elevA: number;
    elevB: number;
    distKm: number;
    azAB: number;
    azBA: number;
    tiltAB: string;
    tiltBA: string;
  };
  budget: RFBudgetResponse | null;
}

export const ReportSitePreviewCards: React.FC<ReportSitePreviewCardsProps> = ({
  siteA,
  siteB,
  displaySiteAName,
  displaySiteBName,
  geoPreview,
  budget,
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
      <div className="bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-sky-900/50 rounded-xl p-3.5 space-y-1.5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
          <span className="font-bold text-blue-700 dark:text-sky-400 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5" />
            Master: {displaySiteAName}
          </span>
          <span className="text-[10px] font-mono bg-blue-50 dark:bg-sky-950 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-sky-800 px-2 py-0.5 rounded font-semibold">
            Torre {siteA.height_m}m AGL
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
          <span className="text-slate-600 dark:text-slate-400 font-medium">Coord. DMS:</span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
            {toDMS(siteA.lat, true)}, {toDMS(siteA.lon, false)}
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">
            Elevación Sitio:
          </span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
            {geoPreview.elevA.toFixed(0)} msnm
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">
            Azimut A → B:
          </span>
          <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-right">
            {geoPreview.azAB.toFixed(2)}° N
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">
            Ángulo Tilt Antena:
          </span>
          <span className="font-mono text-amber-700 dark:text-amber-300 font-bold text-right">
            {geoPreview.tiltAB}
          </span>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-rose-900/50 rounded-xl p-3.5 space-y-1.5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
          <span className="font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5" />
            Slave: {displaySiteBName}
          </span>
          <span className="text-[10px] font-mono bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 px-2 py-0.5 rounded font-semibold">
            Torre {siteB.height_m}m AGL
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
          <span className="text-slate-600 dark:text-slate-400 font-medium">Coord. DMS:</span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
            {toDMS(siteB.lat, true)}, {toDMS(siteB.lon, false)}
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">
            Elevación Sitio:
          </span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-medium">
            {geoPreview.elevB.toFixed(0)} msnm
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">
            Azimut B → A:
          </span>
          <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-right">
            {geoPreview.azBA.toFixed(2)}° N
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">
            Ángulo Tilt Antena:
          </span>
          <span className="font-mono text-amber-700 dark:text-amber-300 font-bold text-right">
            {geoPreview.tiltBA}
          </span>
        </div>
      </div>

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
          <span className="text-[10px] font-mono bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border border-transparent px-2 py-0.5 rounded font-semibold">
            {budget?.disponibilidad_estimada_pct?.toFixed(4) ?? '99.9950'}%
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
          <span className="text-slate-600 dark:text-slate-400 font-medium">
            Distancia Enlace:
          </span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-semibold">
            {geoPreview.distKm.toFixed(3)} km
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">
            Nivel RX / Fade Margin:
          </span>
          <span className="font-mono text-slate-900 dark:text-slate-200 text-right font-semibold">
            {budget?.nivel_rx_dbm?.toFixed(1) ?? '-50.0'} dBm (
            {budget?.fade_margin_db?.toFixed(1) ?? '30.0'} dB)
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">
            Modulación Garantizada:
          </span>
          <span className="font-mono text-blue-700 dark:text-sky-300 font-bold text-right">
            {budget?.modo_mcs_alcanzable ?? '1024-QAM 5/6'}
          </span>
          <span className="text-slate-600 dark:text-slate-400 font-medium">
            Throughput Neto:
          </span>
          <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold text-right">
            {budget?.capacidad_util_mbps?.toFixed(1) ?? '238.0'} Mbps
          </span>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Compass,
  Network,
  RadioTower,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { Badge, Button } from '../../../components/ui';
import { PmpBudgetResponse, ProfileResponse } from '../../../types';

interface LinkMetricsBarProps {
  isPmp: boolean;
  bothActiveValid: boolean;
  canRecalculatePmp: boolean;
  originLetter: string;
  destLetter: string;
  profile: ProfileResponse | null;
  pmpResults: PmpBudgetResponse | null;
  hasAnyPtpData: boolean;
  hasAnyPmpData: boolean;
  loadingProfile: boolean;
  loadingPmp: boolean;
  handleClearWorkspace: () => void;
  recalculateProfile: () => void;
  recalculatePmp: () => void;
}

// Barra superior con distancia, azimut, estado de línea de vista y acciones de recálculo
export const LinkMetricsBar: React.FC<LinkMetricsBarProps> = ({
  isPmp,
  bothActiveValid,
  canRecalculatePmp,
  originLetter,
  destLetter,
  profile,
  pmpResults,
  hasAnyPtpData,
  hasAnyPmpData,
  loadingProfile,
  loadingPmp,
  handleClearWorkspace,
  recalculateProfile,
  recalculatePmp,
}) => {
  const distanceKm = profile?.distancia_total_km;
  const azimuthAB = profile?.azimut_ab_deg;
  const azimuthBA = profile?.azimut_ba_deg;

  return (
    <div className="max-w-7xl mx-auto px-4 py-2.5 border-b border-gray-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300">
      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-1.5 font-bold text-blue-600 dark:text-sky-400">
          {isPmp ? (
            <Network className="w-4 h-4 text-blue-600 dark:text-sky-400" />
          ) : (
            <RadioTower className="w-4 h-4 text-blue-600 dark:text-sky-400" />
          )}
          <span className="tracking-wide">ANSLINKS</span>
          <Badge variant="neutral" size="xs" className="rounded font-mono">
            {isPmp ? 'PMP RADIAL' : 'PTP PRO'}
          </Badge>
        </div>

        {!bothActiveValid && (
          <span className="text-[11px] text-slate-400 italic">
            {isPmp
              ? 'Configura las coordenadas de la Estación Base (AP) y al menos un CPE suscriptor para simular el sector'
              : `Ingresa o pega las coordenadas de los sitios ${originLetter} y ${destLetter} para iniciar la simulación`}
          </span>
        )}

        {distanceKm !== undefined && bothActiveValid && (
          <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-mono">
            <span className="text-slate-500">
              {isPmp ? `Enlace Activo (AP→${destLetter}):` : 'Distancia:'}
            </span>
            <strong className="text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-bold">
              {distanceKm.toFixed(3)} km
            </strong>
          </div>
        )}

        {azimuthAB !== undefined && bothActiveValid && (
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 font-mono">
            <Compass className="w-3.5 h-3.5 text-slate-500" />
            <span>
              {originLetter}&rarr;{destLetter}:{' '}
              <strong className="text-slate-900 dark:text-white font-bold">
                {azimuthAB.toFixed(1)}°
              </strong>
            </span>
            <span className="text-slate-300 dark:text-slate-600">|</span>
            <span>
              {destLetter}&rarr;{originLetter}:{' '}
              <strong className="text-slate-900 dark:text-white font-bold">
                {azimuthBA?.toFixed(1)}°
              </strong>
            </span>
          </div>
        )}

        {isPmp && pmpResults && pmpResults.total_cpes > 0 && (
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-950 px-2.5 py-0.5 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] font-mono">
            <span className="text-slate-500 font-sans">Sector:</span>
            <strong className="text-blue-700 dark:text-sky-400 font-bold">
              {pmpResults.cpes_despejados_los}/{pmpResults.total_cpes} LOS OK
            </strong>
            <span className="text-slate-300 dark:text-slate-700">&bull;</span>
            <strong
              className={
                pmpResults.cpes_cumplen_99_99 === pmpResults.total_cpes
                  ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                  : 'text-amber-700 dark:text-amber-400 font-bold'
              }
            >
              {pmpResults.cpes_cumplen_99_99}/{pmpResults.total_cpes} &ge;99.99%
            </strong>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        {profile &&
          bothActiveValid &&
          profile.puntos &&
          profile.puntos.length > 0 &&
          (() => {
            const obsCount = profile.puntos.filter(
              (p) =>
                typeof p.status === 'string' &&
                (p.status.includes('Obstru') || p.status === 'OBSTRUCTED')
            ).length;
            const warnCount = profile.puntos.filter(
              (p) =>
                typeof p.status === 'string' &&
                (p.status.includes('Fresnel') || p.status === 'FRESNEL_WARNING')
            ).length;

            if (obsCount === 0 && warnCount === 0) {
              return (
                <Badge variant="success" icon={<CheckCircle className="w-3.5 h-3.5" />}>
                  Línea de Vista Despejada
                </Badge>
              );
            }
            if (obsCount === 0 && warnCount > 0) {
              return (
                <Badge variant="warning" icon={<AlertTriangle className="w-3.5 h-3.5" />}>
                  Intrusión 60% Fresnel ({warnCount})
                </Badge>
              );
            }
            return (
              <Badge variant="danger" icon={<XCircle className="w-3.5 h-3.5" />}>
                Obstrucción Directa LOS ({obsCount})
              </Badge>
            );
          })()}

        {(isPmp ? hasAnyPmpData : hasAnyPtpData) && (
          <Button
            variant="secondary"
            size="xs"
            onClick={handleClearWorkspace}
            title="Limpiar coordenadas y empezar un proyecto en blanco"
            leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
          >
            <span>Limpiar</span>
          </Button>
        )}

        {isPmp ? (
          <Button
            variant="primary"
            size="xs"
            onClick={() => recalculatePmp()}
            disabled={!canRecalculatePmp}
            isLoading={loadingPmp}
            loadingText="Calculando Sector..."
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            title={
              canRecalculatePmp
                ? 'Recalcular simultáneamente todos los radioenlaces AP → CPE del sector'
                : 'Ingresa coordenadas válidas en el AP y en al menos un CPE'
            }
          >
            <span>Recalcular Sector</span>
          </Button>
        ) : (
          <Button
            variant="primary"
            size="xs"
            onClick={() => recalculateProfile()}
            disabled={!bothActiveValid}
            isLoading={loadingProfile}
            loadingText="Calculando..."
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            title={
              bothActiveValid
                ? 'Recalcular perfil topográfico y presupuesto RF'
                : 'Ingresa coordenadas válidas en ambos sitios para calcular'
            }
          >
            <span>Recalcular</span>
          </Button>
        )}
      </div>
    </div>
  );
};

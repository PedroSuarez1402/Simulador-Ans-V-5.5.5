import React from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Compass,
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

// Clúster compacto de telemetría (distancia, azimut, estado LOS y acciones de recálculo)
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

  const renderLosBadge = () => {
    if (!profile || !bothActiveValid || !profile.puntos?.length) return null;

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
        <Badge variant="success" size="xs" icon={<CheckCircle className="w-3 h-3" />}>
          LOS Despejado
        </Badge>
      );
    }
    if (obsCount === 0 && warnCount > 0) {
      return (
        <Badge variant="warning" size="xs" icon={<AlertTriangle className="w-3 h-3" />}>
          Fresnel 60% ({warnCount})
        </Badge>
      );
    }
    return (
      <Badge variant="danger" size="xs" icon={<XCircle className="w-3 h-3" />}>
        LOS Obstruido ({obsCount})
      </Badge>
    );
  };

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end text-[11px] text-slate-700 dark:text-slate-300">
      {!bothActiveValid && (
        <span className="text-[11px] text-slate-400 italic hidden 2xl:inline">
          {isPmp
            ? 'Configura AP y al menos un CPE para simular'
            : `Ingresa coordenadas en ${originLetter} y ${destLetter}`}
        </span>
      )}

      {distanceKm !== undefined && bothActiveValid && (
        <span
          className="font-mono font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800"
          title={
            isPmp
              ? `Distancia enlace activo AP → ${destLetter}`
              : `Distancia geodésica ${originLetter} → ${destLetter}`
          }
        >
          {distanceKm.toFixed(3)} km
        </span>
      )}

      {azimuthAB !== undefined && bothActiveValid && (
        <div className="hidden md:flex items-center gap-1.5 font-mono text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800">
          <Compass className="w-3 h-3 text-slate-400" />
          <span>
            {originLetter}&rarr;{destLetter}{' '}
            <strong className="text-slate-900 dark:text-white">{azimuthAB.toFixed(1)}°</strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700">&middot;</span>
          <span>
            {destLetter}&rarr;{originLetter}{' '}
            <strong className="text-slate-900 dark:text-white">{azimuthBA?.toFixed(1)}°</strong>
          </span>
        </div>
      )}

      {isPmp && pmpResults && pmpResults.total_cpes > 0 && (
        <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 font-mono">
          <strong className="text-slate-800 dark:text-slate-200">
            {pmpResults.cpes_despejados_los}/{pmpResults.total_cpes} LOS
          </strong>
          <span className="text-slate-300 dark:text-slate-700">&middot;</span>
          <strong
            className={
              pmpResults.cpes_cumplen_99_99 === pmpResults.total_cpes
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }
          >
            {pmpResults.cpes_cumplen_99_99}/{pmpResults.total_cpes} &ge;99.99%
          </strong>
        </div>
      )}

      {renderLosBadge()}

      {(isPmp ? hasAnyPmpData : hasAnyPtpData) && (
        <Button
          variant="ghost"
          size="xs"
          onClick={handleClearWorkspace}
          title="Limpiar coordenadas y empezar un proyecto en blanco"
          leftIcon={<RotateCcw className="w-3 h-3" />}
          className="h-6 px-1.5"
        >
          <span className="hidden lg:inline">Limpiar</span>
        </Button>
      )}

      {isPmp ? (
        <Button
          variant="outline"
          size="xs"
          onClick={() => recalculatePmp()}
          disabled={!canRecalculatePmp}
          isLoading={loadingPmp}
          loadingText="Calculando..."
          leftIcon={<RefreshCw className="w-3 h-3 text-blue-600 dark:text-sky-400" />}
          className="h-6 px-2"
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
          variant="outline"
          size="xs"
          onClick={() => recalculateProfile()}
          disabled={!bothActiveValid}
          isLoading={loadingProfile}
          loadingText="Calculando..."
          leftIcon={<RefreshCw className="w-3 h-3 text-blue-600 dark:text-sky-400" />}
          className="h-6 px-2"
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
  );
};

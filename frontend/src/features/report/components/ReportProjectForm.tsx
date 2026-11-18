import React from 'react';
import { FileText, Link2 } from 'lucide-react';
import { PmpCpeNode, SiteConfig } from '../../../types';
import { Input } from '../../../components/ui';

interface ReportProjectFormProps {
  hasMultipleLinks: boolean;
  isPmp: boolean;
  validPmpCpes: PmpCpeNode[];
  sites: SiteConfig[];
  totalHopsCount?: number;
  reportScope: 'single' | 'chain';
  setReportScope: (scope: 'single' | 'chain') => void;
  displaySiteAName: string;
  displaySiteBName: string;
  projectName: string;
  setProjectName: (val: string) => void;
  clientName: string;
  setClientName: (val: string) => void;
  engineerName: string;
  setEngineerName: (val: string) => void;
  organization: string;
  setOrganization: (val: string) => void;
  reportDate: string;
  setReportDate: (val: string) => void;
  phone: string;
  setPhone: (val: string) => void;
  email: string;
  setEmail: (val: string) => void;
  includeFresnelFocusChart: boolean;
  setIncludeFresnelFocusChart: (val: boolean) => void;
  includeGeographicMap: boolean;
  setIncludeGeographicMap: (val: boolean) => void;
}

export const ReportProjectForm: React.FC<ReportProjectFormProps> = ({
  hasMultipleLinks,
  isPmp,
  validPmpCpes,
  sites,
  totalHopsCount,
  reportScope,
  setReportScope,
  displaySiteAName,
  displaySiteBName,
  projectName,
  setProjectName,
  clientName,
  setClientName,
  engineerName,
  setEngineerName,
  organization,
  setOrganization,
  reportDate,
  setReportDate,
  phone,
  setPhone,
  email,
  setEmail,
  includeFresnelFocusChart,
  setIncludeFresnelFocusChart,
  includeGeographicMap,
  setIncludeGeographicMap,
}) => {
  return (
    <>
      {hasMultipleLinks && (
        <div className="bg-blue-50/70 dark:bg-sky-950/40 border border-blue-200 dark:border-sky-800/80 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5">
            <Link2 className="w-4 h-4 text-blue-600 dark:text-sky-400" />
            <span className="text-xs font-bold text-blue-900 dark:text-sky-300">
              Alcance de Generación:
            </span>
            <div className="flex bg-slate-100 dark:bg-slate-900 p-0.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">
              <button
                type="button"
                onClick={() => setReportScope('chain')}
                className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                  reportScope === 'chain'
                    ? 'bg-blue-600 dark:bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {isPmp
                  ? `Todo el Sector PMP (${validPmpCpes.length} CPEs)`
                  : `Toda la Cadena (${totalHopsCount ?? sites.length - 1} Saltos)`}
              </button>
              <button
                type="button"
                onClick={() => setReportScope('single')}
                className={`px-3 py-1 rounded cursor-pointer transition-colors ${
                  reportScope === 'single'
                    ? 'bg-blue-600 dark:bg-sky-600 text-white font-bold shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Solo Enlace Activo ({displaySiteAName} ➔ {displaySiteBName})
              </button>
            </div>
          </div>
          <span className="text-[11px] text-slate-600 dark:text-slate-400 hidden md:inline">
            {reportScope === 'chain'
              ? isPmp
                ? 'Genera perfiles individuales para todos los radioenlaces AP → CPE del sector'
                : 'Genera resumen E2E, perfiles individuales de todos los saltos y BOM consolidado'
              : 'Genera el informe técnico de ingeniería para este vano específico'}
          </span>
        </div>
      )}

      {/* 1. Datos del Cliente, Proyecto e Ingeniero */}
      <div className="bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shadow-sm">
        <h3 className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400 flex items-center gap-2">
          <FileText className="w-3.5 h-3.5" />
          1. Datos del Proyecto, Cliente e Ingeniería Responsable (Portada)
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <Input
            containerClassName="sm:col-span-2"
            label="Nombre del Proyecto / Ticket"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
          />

          <Input
            label="Cliente"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
          />

          <Input
            label="Ingeniero de Diseño"
            value={engineerName}
            onChange={(e) => setEngineerName(e.target.value)}
          />

          <Input
            label="Organización"
            value={organization}
            onChange={(e) => setOrganization(e.target.value)}
          />

          <Input
            label="Fecha del Reporte"
            value={reportDate}
            mono
            onChange={(e) => setReportDate(e.target.value)}
          />

          <Input
            label="Teléfono"
            value={phone}
            mono
            onChange={(e) => setPhone(e.target.value)}
          />

          <Input
            containerClassName="sm:col-span-2"
            label="Correo Electrónico"
            type="email"
            value={email}
            mono
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="mt-2 pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex items-start gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeGeographicMap}
              onChange={(e) => setIncludeGeographicMap(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Incluir mapa geográfico de nodos y enlaces en el PDF
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Agrega una vista cartográfica de alta resolución con la ubicación de los sitios georreferenciados, trazado de enlaces y escala gráfica.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeFresnelFocusChart}
              onChange={(e) => setIncludeFresnelFocusChart(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Incluir segunda gráfica con enfoque en la Zona de Fresnel en el PDF
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Recomendado para enlaces largos o montañosos con gran desnivel vertical. En enlaces cortos o planos puedes dejarlo desmarcado para evitar una gráfica visualmente similar.
              </span>
            </div>
          </label>
        </div>
      </div>
    </>
  );
};


import React from 'react';
import { FileText, Link2 } from 'lucide-react';
import { PmpCpeNode, SiteConfig } from '../../types';

interface ReportProjectFormProps {
  hasMultipleLinks: boolean;
  isPmp: boolean;
  validPmpCpes: PmpCpeNode[];
  sites: SiteConfig[];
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
}

export const ReportProjectForm: React.FC<ReportProjectFormProps> = ({
  hasMultipleLinks,
  isPmp,
  validPmpCpes,
  sites,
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
                  : `Toda la Cadena (${sites.length - 1} Saltos)`}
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
          <div className="sm:col-span-2">
            <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
              Nombre del Proyecto / Ticket
            </label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
              Cliente
            </label>
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
              Ingeniero de Diseño
            </label>
            <input
              type="text"
              value={engineerName}
              onChange={(e) => setEngineerName(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
              Organización
            </label>
            <input
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
              Fecha del Reporte
            </label>
            <input
              type="text"
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
            />
          </div>

          <div>
            <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
              Teléfono
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="text-[11px] text-slate-700 dark:text-slate-400 font-medium block mb-1">
              Correo Electrónico
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
            />
          </div>
        </div>
      </div>
    </>
  );
};


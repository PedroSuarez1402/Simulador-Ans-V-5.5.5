import React from 'react';
import { FileText, Download, Globe, X } from 'lucide-react';
import { useReportModal } from '../hooks/useReportModal';
import { ReportProjectForm } from './report/ReportProjectForm';
import { ReportSitePreviewCards } from './report/ReportSitePreviewCards';
import { ReportBomTable } from './report/ReportBomTable';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({ isOpen, onClose }) => {
  const {
    isPmp,
    hasMultipleLinks,
    validPmpCpes,
    sites,
    siteA,
    siteB,
    budget,
    reportScope,
    setReportScope,
    projectName,
    setProjectName,
    clientName,
    setClientName,
    engineerName,
    setEngineerName,
    organization,
    setOrganization,
    phone,
    setPhone,
    email,
    setEmail,
    reportDate,
    setReportDate,
    bomItems,
    loadingBom,
    loadDefaultBom,
    handleAddBomItem,
    handleClearBom,
    handleRemoveBomItem,
    handleUpdateBomItem,
    geoPreview,
    displaySiteAName,
    displaySiteBName,
    errorMsg,
    generatingPdf,
    generatingKmz,
    handleDownloadPdf,
    handleDownloadKmz,
  } = useReportModal(isOpen);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] bg-slate-950/60 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera del Modal */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-sky-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                Reporte Ejecutivo de Instalación en PDF y Lista de Materiales (BOM)
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 cursor-pointer transition-colors"
            title="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contenido Principal Desplazable */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-100/50 dark:bg-slate-900">
          <ReportProjectForm
            hasMultipleLinks={hasMultipleLinks}
            isPmp={isPmp}
            validPmpCpes={validPmpCpes}
            sites={sites}
            reportScope={reportScope}
            setReportScope={setReportScope}
            displaySiteAName={displaySiteAName}
            displaySiteBName={displaySiteBName}
            projectName={projectName}
            setProjectName={setProjectName}
            clientName={clientName}
            setClientName={setClientName}
            engineerName={engineerName}
            setEngineerName={setEngineerName}
            organization={organization}
            setOrganization={setOrganization}
            reportDate={reportDate}
            setReportDate={setReportDate}
            phone={phone}
            setPhone={setPhone}
            email={email}
            setEmail={setEmail}
          />

          <ReportSitePreviewCards
            siteA={siteA}
            siteB={siteB}
            displaySiteAName={displaySiteAName}
            displaySiteBName={displaySiteBName}
            geoPreview={geoPreview}
            budget={budget}
          />

          <ReportBomTable
            bomItems={bomItems}
            loadingBom={loadingBom}
            loadDefaultBom={loadDefaultBom}
            handleAddBomItem={handleAddBomItem}
            handleClearBom={handleClearBom}
            handleRemoveBomItem={handleRemoveBomItem}
            handleUpdateBomItem={handleUpdateBomItem}
          />

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-200 border border-transparent text-xs font-medium">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Pie del Modal con Botones de Acción */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
          >
            Cancelar
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadKmz}
              disabled={generatingKmz || generatingPdf}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md cursor-pointer transition-all"
              title="Descargar paquete de visualización 3D interactiva en Google Earth"
            >
              <Globe className={`w-4 h-4 ${generatingKmz ? 'animate-spin' : ''}`} />
              <span>{generatingKmz ? 'Generando KMZ 3D...' : 'Descargar KMZ 3D (Google Earth)'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={generatingPdf || generatingKmz}
              className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md cursor-pointer transition-all"
              title="Descargar Reporte Ejecutivo de Ingeniería en PDF de alta resolución"
            >
              <Download className={`w-4 h-4 ${generatingPdf ? 'animate-spin' : ''}`} />
              <span>
                {generatingPdf
                  ? 'Compilando Reporte PDF (300 DPI)...'
                  : 'Descargar Reporte de Instalación PDF + BOM'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

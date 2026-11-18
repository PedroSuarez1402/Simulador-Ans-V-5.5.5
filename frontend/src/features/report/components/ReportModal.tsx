import React from 'react';
import { FileText, Download, Globe } from 'lucide-react';
import { useReportModal } from '../hooks/useReportModal';
import { ReportProjectForm } from './ReportProjectForm';
import { ReportSitePreviewCards } from './ReportSitePreviewCards';
import { ReportBomTable } from './ReportBomTable';
import { Button, Modal } from '../../../components/ui';

export interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({ isOpen, onClose }) => {
  const {
    topologyMode,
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
    multiHopSummary,
    pmpSummary,
    displaySiteAName,
    displaySiteBName,
    errorMsg,
    generatingPdf,
    generatingKmz,
    includeFresnelFocusChart,
    setIncludeFresnelFocusChart,
    includeGeographicMap,
    setIncludeGeographicMap,
    handleDownloadPdf,
    handleDownloadKmz,
  } = useReportModal(isOpen);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Reporte Ejecutivo de Instalación en PDF y Lista de Materiales (BOM)"
      icon={
        <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-sky-400">
          <FileText className="w-5 h-5" />
        </div>
      }
      maxWidthClass="max-w-6xl"
      bodyClassName="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-100/50 dark:bg-slate-900"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <Button variant="secondary" size="md" onClick={onClose}>
            Cancelar
          </Button>

          <div className="flex items-center gap-3">
            <Button
              variant="primary"
              size="md"
              onClick={handleDownloadKmz}
              disabled={generatingPdf}
              isLoading={generatingKmz}
              loadingText="Generando KMZ 3D..."
              leftIcon={<Globe className="w-4 h-4" />}
              className="bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              title="Descargar paquete de visualización 3D interactiva en Google Earth"
            >
              <span>Descargar KMZ 3D (Google Earth)</span>
            </Button>

            <Button
              variant="primary"
              size="md"
              onClick={handleDownloadPdf}
              disabled={generatingKmz}
              isLoading={generatingPdf}
              loadingText="Compilando Reporte PDF (300 DPI)..."
              leftIcon={<Download className="w-4 h-4" />}
              title="Descargar Reporte Ejecutivo de Ingeniería en PDF de alta resolución"
            >
              <span>Descargar Reporte de Instalación PDF + BOM</span>
            </Button>
          </div>
        </div>
      }
    >
      <ReportProjectForm
        hasMultipleLinks={hasMultipleLinks}
        isPmp={isPmp}
        validPmpCpes={validPmpCpes}
        sites={sites}
        totalHopsCount={multiHopSummary?.totalHops}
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
        includeFresnelFocusChart={includeFresnelFocusChart}
        setIncludeFresnelFocusChart={setIncludeFresnelFocusChart}
        includeGeographicMap={includeGeographicMap}
        setIncludeGeographicMap={setIncludeGeographicMap}
      />

      <ReportSitePreviewCards
        topologyMode={topologyMode}
        reportScope={reportScope}
        hasMultipleLinks={hasMultipleLinks}
        siteA={siteA}
        siteB={siteB}
        displaySiteAName={displaySiteAName}
        displaySiteBName={displaySiteBName}
        geoPreview={geoPreview}
        budget={budget}
        multiHopSummary={multiHopSummary}
        pmpSummary={pmpSummary}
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
    </Modal>
  );
};

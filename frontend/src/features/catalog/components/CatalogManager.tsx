import React from 'react';
import { Lock } from 'lucide-react';
import { useAuthStore } from '../../../store/useAuthStore';
import { RADIO_PERMISSIONS } from '../../../config/suiteConfig';
import { useCatalogManager } from '../hooks/useCatalogManager';
import { CatalogHeader } from './CatalogHeader';
import { CatalogStatusAlert } from './CatalogStatusAlert';
import { CatalogIngestionCards } from './CatalogIngestionCards';
import { CatalogPdfPreview } from './CatalogPdfPreview';
import { CatalogTable } from './CatalogTable';
import { CatalogPagination } from './CatalogPagination';
import { CatalogModal } from './CatalogModal';

export const CatalogManager: React.FC = () => {
  const canManageCatalog = useAuthStore((s) =>
    s.hasPermission(RADIO_PERMISSIONS.CATALOG_MANAGE)
  );
  const {
    radios,
    antennas,
    activeTab,
    searchTerm,
    setSearchTerm,
    statusMessage,
    clearStatusMessage,
    busy,
    pdfPreviewItems,
    selectedPdfIndices,
    pdfTextPreview,
    pdfFilename,
    showModal,
    setShowModal,
    editingId,
    radioForm,
    setRadioForm,
    antennaForm,
    setAntennaForm,
    safePage,
    pageSize,
    setPageSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    paginatedRadios,
    paginatedAntennas,
    getPageNumbers,
    setCurrentPage,
    switchTab,
    handleOpenNewRadio,
    handleOpenEditRadio,
    handleOpenNewAntenna,
    handleOpenEditAntenna,
    handleApplyUhp6500Variant,
    handleRegisterAllUhp6500Variants,
    handleSaveManual,
    handleDelete,
    handlePdfUpload,
    handleLoadPreviewItemIntoModal,
    handleConfirmPdfItems,
    handleBulkSpreadsheetUpload,
    handleRestoreBaseCatalog,
    handleDownloadTemplate,
    togglePdfSelection,
    toggleAllPdfSelections,
    updatePdfItemField,
    setPdfPreviewItems,
    setSelectedPdfIndices,
  } = useCatalogManager();

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-sm dark:shadow-2xl flex flex-col gap-5 transition-colors duration-150">
      {/* 1. Cabecera y selector de pestaña */}
      <CatalogHeader
        activeTab={activeTab}
        radiosCount={radios.length}
        antennasCount={antennas.length}
        onSwitchTab={switchTab}
        onRestoreBase={handleRestoreBaseCatalog}
        busy={busy}
        canManageCatalog={canManageCatalog}
      />

      {!canManageCatalog && (
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-800 dark:text-amber-200">
          <Lock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            <strong>Modo solo lectura — Catálogo gestionado por administración.</strong> Puedes
            consultar las especificaciones técnicas de radios y antenas y seleccionarlos en tu enlace.
          </span>
        </div>
      )}

      {/* 2. Alertas de estado */}
      <CatalogStatusAlert
        statusMessage={statusMessage}
        onClose={clearStatusMessage}
      />

      {/* 3. Tarjetas de ingesta multiformato */}
      {canManageCatalog && (
        <CatalogIngestionCards
          activeTab={activeTab}
          busy={busy}
          canManageCatalog={canManageCatalog}
          onPdfUpload={handlePdfUpload}
          onDownloadTemplate={handleDownloadTemplate}
          onBulkSpreadsheetUpload={handleBulkSpreadsheetUpload}
          onOpenNewManual={
            activeTab === 'radios' ? handleOpenNewRadio : handleOpenNewAntenna
          }
        />
      )}

      {/* 4. Previsualización de variantes PDF */}
      {canManageCatalog && (
        <CatalogPdfPreview
          pdfPreviewItems={pdfPreviewItems}
          selectedPdfIndices={selectedPdfIndices}
          pdfFilename={pdfFilename}
          pdfTextPreview={pdfTextPreview}
          activeTab={activeTab}
          busy={busy}
          onToggleSelect={togglePdfSelection}
          onToggleSelectAll={toggleAllPdfSelections}
          onDiscard={() => {
            setPdfPreviewItems([]);
            setSelectedPdfIndices([]);
          }}
          onConfirmPdfItems={handleConfirmPdfItems}
          onLoadPreviewItemIntoModal={handleLoadPreviewItemIntoModal}
          onUpdateField={updatePdfItemField}
        />
      )}

      {/* 5. Tabla de búsqueda y listado */}
      <CatalogTable
        activeTab={activeTab}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        totalItems={totalItems}
        startIndex={startIndex}
        endIndex={endIndex}
        paginatedRadios={paginatedRadios}
        paginatedAntennas={paginatedAntennas}
        canManageCatalog={canManageCatalog}
        onEditRadio={handleOpenEditRadio}
        onDeleteRadio={handleDelete}
        onEditAntenna={handleOpenEditAntenna}
        onDeleteAntenna={handleDelete}
      />

      {/* 6. Barra de paginación */}
      <CatalogPagination
        totalItems={totalItems}
        totalPages={totalPages}
        safePage={safePage}
        pageSize={pageSize}
        startIndex={startIndex}
        endIndex={endIndex}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
        getPageNumbers={getPageNumbers}
      />

      {/* 7. Modal de creación y edición */}
      {canManageCatalog && (
        <CatalogModal
          showModal={showModal}
          editingId={editingId}
          activeTab={activeTab}
          busy={busy}
          radioForm={radioForm}
          setRadioForm={setRadioForm}
          antennaForm={antennaForm}
          setAntennaForm={setAntennaForm}
          onSaveManual={handleSaveManual}
          onClose={() => setShowModal(false)}
          onApplyUhp6500Variant={handleApplyUhp6500Variant}
          onRegisterAllUhp6500Variants={handleRegisterAllUhp6500Variants}
        />
      )}
    </div>
  );
};

import React from 'react';
import { useCatalogManager } from '../hooks/useCatalogManager';
import { CatalogHeader } from './catalog/CatalogHeader';
import { CatalogStatusAlert } from './catalog/CatalogStatusAlert';
import { CatalogIngestionCards } from './catalog/CatalogIngestionCards';
import { CatalogPdfPreview } from './catalog/CatalogPdfPreview';
import { CatalogTable } from './catalog/CatalogTable';
import { CatalogPagination } from './catalog/CatalogPagination';
import { CatalogModal } from './catalog/CatalogModal';

export const CatalogManager: React.FC = () => {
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
      />

      {/* 2. Alertas de estado */}
      <CatalogStatusAlert
        statusMessage={statusMessage}
        onClose={clearStatusMessage}
      />

      {/* 3. Tarjetas de ingesta multiformato */}
      <CatalogIngestionCards
        activeTab={activeTab}
        busy={busy}
        onPdfUpload={handlePdfUpload}
        onDownloadTemplate={handleDownloadTemplate}
        onBulkSpreadsheetUpload={handleBulkSpreadsheetUpload}
        onOpenNewManual={
          activeTab === 'radios' ? handleOpenNewRadio : handleOpenNewAntenna
        }
      />

      {/* 4. Previsualización de variantes PDF */}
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
    </div>
  );
};

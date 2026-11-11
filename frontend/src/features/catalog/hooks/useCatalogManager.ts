import { useState, useEffect } from 'react';
import { useLinkStore } from '../../../store/useLinkStore';
import {
  createAntenna,
  createRadio,
  deleteAntenna,
  deleteRadio,
  downloadCatalogTemplate,
  importBulkCatalog,
  parseDatasheetPdf,
  seedCatalog,
  updateAntenna,
  updateRadio,
} from '../../../services/api';
import { Antenna, Radio } from '../../../types';
import {
  ALGCOM_UHP6500_VARIANTS,
  INITIAL_ANTENNA_FORM,
  INITIAL_RADIO_FORM,
  AntennaFormData,
  RadioFormData,
  UhpVariantPreset,
} from '../components/catalogConstants';
import { extractMcsPair } from '../components/catalogHelpers';

export function useCatalogManager() {
  const { radios, antennas, initCatalog } = useLinkStore();

  const [activeTab, setActiveTab] = useState<'radios' | 'antennas'>('radios');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  // Previsualización de PDF analizado con pdfplumber
  const [pdfPreviewItems, setPdfPreviewItems] = useState<any[]>([]);
  const [selectedPdfIndices, setSelectedPdfIndices] = useState<number[]>([]);
  const [pdfTextPreview, setPdfTextPreview] = useState<string>('');
  const [pdfFilename, setPdfFilename] = useState<string>('');

  // Modal de Formulario Manual (Crear / Editar)
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Estados de formularios
  const [radioForm, setRadioForm] = useState<RadioFormData>(INITIAL_RADIO_FORM);
  const [antennaForm, setAntennaForm] = useState<AntennaFormData>(INITIAL_ANTENNA_FORM);

  // Paginación
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const notify = (type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    setTimeout(() => setStatusMessage(null), 6000);
  };

  const clearStatusMessage = () => {
    setStatusMessage(null);
  };

  // Reiniciar a la primera página cuando cambie la pestaña, búsqueda o tamaño de página
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchTerm, pageSize]);

  // Filtrado de catálogo
  const filteredRadios = radios.filter((r) =>
    `${r.fabricante} ${r.modelo} ${r.modulacion || ''}`
      .toLowerCase()
      .includes(searchTerm.toLowerCase())
  );

  const filteredAntennas = antennas.filter((a) =>
    `${a.fabricante} ${a.modelo} ${a.polarizacion || ''}`
      .toLowerCase()
      .includes(searchTerm.toLowerCase())
  );

  const activeList = activeTab === 'radios' ? filteredRadios : filteredAntennas;
  const totalItems = activeList.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);

  const paginatedRadios = filteredRadios.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );
  const paginatedAntennas = filteredAntennas.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const getPageNumbers = (current: number, total: number) => {
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    if (current <= 4) {
      return [1, 2, 3, 4, 5, '...', total];
    }
    if (current >= total - 3) {
      return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
    }
    return [1, '...', current - 1, current, current + 1, '...', total];
  };

  const switchTab = (tab: 'radios' | 'antennas') => {
    setActiveTab(tab);
    setPdfPreviewItems([]);
    setSelectedPdfIndices([]);
  };

  // Apertura de modales
  const handleOpenNewRadio = () => {
    setEditingId(null);
    setRadioForm(INITIAL_RADIO_FORM);
    setShowModal(true);
  };

  const handleOpenEditRadio = (r: Radio) => {
    setEditingId(r.id);
    const rx = r.sensibilidad_rx_dbm || {};
    const p20 = extractMcsPair(rx['20'], -92.0, -53.0);
    const p40 = extractMcsPair(rx['40'], -89.0, -50.0);
    const p80 = extractMcsPair(rx['80'], -86.0, -47.0);
    const p160 = extractMcsPair(rx['160'], -83.0, -44.0);

    setRadioForm({
      fabricante: r.fabricante || '',
      modelo: r.modelo || '',
      frec_min_ghz: r.frec_min_ghz ?? 5.725,
      frec_max_ghz: r.frec_max_ghz ?? 7.125,
      tx_power_dbm: r.tx_power_dbm ?? 28.0,
      ganancia_integrada_dbi: r.ganancia_integrada_dbi ?? 0.0,
      throughput_gbps: r.throughput_gbps ?? 2.0,
      anchos_banda_str: (r.anchos_banda_mhz || [20, 40, 80, 160]).join(', '),
      mimo: r.mimo || '2x2',
      modulacion: r.modulacion || '4096-QAM',
      sens_20: p20.mcs_min,
      sens_20_max: p20.mcs_max,
      sens_40: p40.mcs_min,
      sens_40_max: p40.mcs_max,
      sens_80: p80.mcs_min,
      sens_80_max: p80.mcs_max,
      sens_160: p160.mcs_min,
      sens_160_max: p160.mcs_max,
      notas: r.notas || '',
    });
    setShowModal(true);
  };

  const handleOpenNewAntenna = () => {
    setEditingId(null);
    setAntennaForm(INITIAL_ANTENNA_FORM);
    setShowModal(true);
  };

  const handleOpenEditAntenna = (a: Antenna) => {
    setEditingId(a.id);
    setAntennaForm({
      fabricante: a.fabricante === 'algcom' ? 'ALGcom' : a.fabricante || 'ALGcom',
      modelo: a.modelo || '',
      ganancia_dbi: a.ganancia_dbi ?? 30.0,
      ganancia_low_dbi: a.ganancia_low_dbi ?? a.ganancia_dbi ?? 30.0,
      ganancia_mid_dbi: a.ganancia_mid_dbi ?? a.ganancia_dbi ?? 30.0,
      ganancia_high_dbi: a.ganancia_high_dbi ?? a.ganancia_dbi ?? 30.0,
      beamwidth_deg: a.beamwidth_deg ?? 5.5,
      diametro_m: a.diametro_m ?? 0.6,
      frec_min_ghz: a.frec_min_ghz ?? 5.9,
      frec_max_ghz: a.frec_max_ghz ?? 7.125,
      polarizacion: a.polarizacion || 'Doble Polarización (V/H o +/-45°)',
      relacion_frente_espalda_db: a.relacion_frente_espalda_db ?? 45.0,
      aislamiento_puertos_db: a.aislamiento_puertos_db ?? 30.0,
      vswr: a.vswr || '1.6:1 max / 1.5:1 typ',
      tipo_conector: a.tipo_conector || 'SMA Hembra Reverso',
      blindaje_radomo: a.blindaje_radomo || 'Sí — Reflector Deep Dish',
      peso_kg: a.peso_kg ?? 6.0,
      viento_operacional_kmh: a.viento_operacional_kmh ?? 110.0,
      viento_supervivencia_kmh: a.viento_supervivencia_kmh ?? 200.0,
      notas: a.notas || '',
    });
    setShowModal(true);
  };

  const handleApplyUhp6500Variant = (v: UhpVariantPreset) => {
    setAntennaForm((prev) => ({
      ...prev,
      fabricante: 'ALGcom',
      modelo: v.modelo,
      ganancia_dbi: v.ganancia_high_dbi,
      ganancia_low_dbi: v.ganancia_low_dbi,
      ganancia_mid_dbi: v.ganancia_mid_dbi,
      ganancia_high_dbi: v.ganancia_high_dbi,
      beamwidth_deg: v.beamwidth_deg,
      diametro_m: v.diametro_m,
      frec_min_ghz: 5.9,
      frec_max_ghz: 7.125,
      polarizacion: 'Doble Polarización (V/H o +/-45°)',
      relacion_frente_espalda_db: v.relacion_frente_espalda_db,
      aislamiento_puertos_db: 30.0,
      vswr: v.vswr,
      tipo_conector: 'SMA Hembra Reverso',
      blindaje_radomo: 'Sí — Reflector Deep Dish',
      peso_kg: v.peso_kg,
      notas: `Familia ALGcom UHP-6500 (${v.modelo}): Ø ${v.diametro_m}m | Ganancia ${v.ganancia_low_dbi}/${v.ganancia_mid_dbi}/${v.ganancia_high_dbi} dBi | Haz ${v.beamwidth_deg}°.`,
    }));
  };

  const handleRegisterAllUhp6500Variants = async () => {
    setBusy(true);
    let saved = 0;
    try {
      for (const v of ALGCOM_UHP6500_VARIANTS) {
        const payload = {
          fabricante: 'ALGcom',
          modelo: v.modelo,
          ganancia_dbi: v.ganancia_high_dbi,
          ganancia_low_dbi: v.ganancia_low_dbi,
          ganancia_mid_dbi: v.ganancia_mid_dbi,
          ganancia_high_dbi: v.ganancia_high_dbi,
          beamwidth_deg: v.beamwidth_deg,
          diametro_m: v.diametro_m,
          frec_min_ghz: 5.9,
          frec_max_ghz: 7.125,
          polarizacion: 'Doble Polarización (V/H o +/-45°)',
          relacion_frente_espalda_db: v.relacion_frente_espalda_db,
          aislamiento_puertos_db: 30.0,
          vswr: v.vswr,
          tipo_conector: 'SMA Hembra Reverso',
          blindaje_radomo: 'Sí — Reflector Deep Dish',
          peso_kg: v.peso_kg,
          viento_operacional_kmh: 110.0,
          viento_supervivencia_kmh: 200.0,
          archivo_origen: 'ALGcom_UHP-6500_DS.pdf',
          notas: `Familia ALGcom UHP-6500 (${v.modelo}): Ø ${v.diametro_m}m | Ganancia ${v.ganancia_low_dbi}/${v.ganancia_mid_dbi}/${v.ganancia_high_dbi} dBi | Haz ${v.beamwidth_deg}°.`,
        };
        const existing = antennas.find((a) => a.modelo === v.modelo);
        if (existing) {
          await updateAntenna(existing.id, payload);
        } else {
          await createAntenna(payload);
        }
        saved++;
      }

      if (editingId !== null) {
        const currentAnt = antennas.find((a) => a.id === editingId);
        if (currentAnt && currentAnt.modelo.toUpperCase().includes('DS')) {
          try {
            await deleteAntenna(editingId);
          } catch {
            // Ignorar si ya fue eliminado
          }
        }
      }

      await initCatalog();
      setShowModal(false);
      notify(
        'success',
        `Se registraron las ${saved} variantes de la familia ALGcom UHP-6500 (27-03 a 38-18) como registros independientes.`
      );
    } catch (err: any) {
      notify('error', err?.response?.data?.detail || 'Error al registrar la familia UHP-6500.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (activeTab === 'radios') {
        const bws = radioForm.anchos_banda_str
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !Number.isNaN(n) && n > 0);

        const payload = {
          fabricante: radioForm.fabricante.trim() || 'Desconocido',
          modelo: radioForm.modelo.trim(),
          frec_min_ghz: Number(radioForm.frec_min_ghz),
          frec_max_ghz: Number(radioForm.frec_max_ghz),
          tx_power_dbm: Number(radioForm.tx_power_dbm),
          ganancia_integrada_dbi: Number(radioForm.ganancia_integrada_dbi),
          throughput_gbps: Number(radioForm.throughput_gbps),
          anchos_banda_mhz: bws.length > 0 ? bws : [20, 40, 80, 160],
          mimo: radioForm.mimo.trim(),
          modulacion: radioForm.modulacion.trim(),
          sensibilidad_rx_dbm: {
            '20': {
              mcs_min: Number(radioForm.sens_20),
              mcs_max: Number(radioForm.sens_20_max),
            },
            '40': {
              mcs_min: Number(radioForm.sens_40),
              mcs_max: Number(radioForm.sens_40_max),
            },
            '80': {
              mcs_min: Number(radioForm.sens_80),
              mcs_max: Number(radioForm.sens_80_max),
            },
            '160': {
              mcs_min: Number(radioForm.sens_160),
              mcs_max: Number(radioForm.sens_160_max),
            },
          },
          notas: radioForm.notas.trim(),
        };

        if (editingId !== null) {
          await updateRadio(editingId, payload);
          notify(
            'success',
            `Radio '${payload.modelo}' actualizado correctamente (+${payload.tx_power_dbm} dBm, 160MHz: ${radioForm.sens_160} dBm).`
          );
        } else {
          await createRadio(payload);
          notify('success', `Radio '${payload.modelo}' creado en la base de datos.`);
        }
      } else {
        const payload = {
          fabricante: antennaForm.fabricante.trim() || 'Desconocido',
          modelo: antennaForm.modelo.trim(),
          ganancia_dbi: Number(antennaForm.ganancia_dbi),
          ganancia_low_dbi: Number(antennaForm.ganancia_low_dbi),
          ganancia_mid_dbi: Number(antennaForm.ganancia_mid_dbi),
          ganancia_high_dbi: Number(antennaForm.ganancia_high_dbi),
          beamwidth_deg: Number(antennaForm.beamwidth_deg),
          diametro_m: Number(antennaForm.diametro_m),
          frec_min_ghz: Number(antennaForm.frec_min_ghz),
          frec_max_ghz: Number(antennaForm.frec_max_ghz),
          polarizacion: antennaForm.polarizacion.trim(),
          relacion_frente_espalda_db: Number(antennaForm.relacion_frente_espalda_db),
          aislamiento_puertos_db: Number(antennaForm.aislamiento_puertos_db),
          vswr: antennaForm.vswr.trim(),
          tipo_conector: antennaForm.tipo_conector.trim(),
          blindaje_radomo: antennaForm.blindaje_radomo.trim(),
          peso_kg: Number(antennaForm.peso_kg),
          viento_operacional_kmh: Number(antennaForm.viento_operacional_kmh),
          viento_supervivencia_kmh: Number(antennaForm.viento_supervivencia_kmh),
          notas: antennaForm.notas.trim(),
        };

        if (editingId !== null) {
          await updateAntenna(editingId, payload);
          notify(
            'success',
            `Antena '${payload.modelo}' (${payload.ganancia_dbi} dBi, Ø ${payload.diametro_m}m) actualizada correctamente.`
          );
        } else {
          await createAntenna(payload);
          notify('success', `Antena '${payload.modelo}' registrada en la base de datos.`);
        }
      }

      await initCatalog();
      setShowModal(false);
    } catch (err: any) {
      notify('error', err?.response?.data?.detail || 'Error al guardar en la base de datos.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number, modelo: string) => {
    if (!window.confirm(`¿Eliminar '${modelo}' permanentemente de la base de datos?`)) return;
    setBusy(true);
    try {
      if (activeTab === 'radios') {
        await deleteRadio(id);
      } else {
        await deleteAntenna(id);
      }
      await initCatalog();
      notify('success', `'${modelo}' eliminado del catálogo.`);
    } catch (err: any) {
      notify('error', err?.response?.data?.detail || 'Error al eliminar registro.');
    } finally {
      setBusy(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const res = await parseDatasheetPdf(file, activeTab, false);
      const items = res.items || [];
      setPdfPreviewItems(items);
      setSelectedPdfIndices(items.map((_: any, i: number) => i));
      setPdfTextPreview(res.text_preview || '');
      setPdfFilename(res.filename || file.name);
      notify(
        'success',
        `PDF '${file.name}' analizado: ${items.length} variante(s) detectada(s). Selecciona cuáles registrar o guárdalas todas.`
      );
    } catch (err: any) {
      notify('error', err?.response?.data?.detail || 'No se pudo analizar el PDF.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleLoadPreviewItemIntoModal = (item: any) => {
    setEditingId(null);
    if (activeTab === 'radios') {
      const rx = item.sensibilidad_rx_dbm || {};
      const p20 = extractMcsPair(rx['20'], -92.0, -53.0);
      const p40 = extractMcsPair(rx['40'], -89.0, -50.0);
      const p80 = extractMcsPair(rx['80'], -86.0, -47.0);
      const p160 = extractMcsPair(rx['160'], -83.0, -44.0);
      setRadioForm({
        fabricante: item.fabricante || 'Cambium Networks',
        modelo: item.modelo || '',
        frec_min_ghz: item.frec_min_ghz ?? 5.725,
        frec_max_ghz: item.frec_max_ghz ?? 7.125,
        tx_power_dbm: item.tx_power_dbm ?? 28.0,
        ganancia_integrada_dbi: item.ganancia_integrada_dbi ?? 0.0,
        throughput_gbps: item.throughput_gbps ?? 2.0,
        anchos_banda_str: (item.anchos_banda_mhz || [20, 40, 80, 160]).join(', '),
        mimo: item.mimo || '2x2',
        modulacion: item.modulacion || '4096-QAM',
        sens_20: p20.mcs_min,
        sens_20_max: p20.mcs_max,
        sens_40: p40.mcs_min,
        sens_40_max: p40.mcs_max,
        sens_80: p80.mcs_min,
        sens_80_max: p80.mcs_max,
        sens_160: p160.mcs_min,
        sens_160_max: p160.mcs_max,
        notas: item.notas || '',
      });
    } else {
      setAntennaForm({
        fabricante: item.fabricante || 'ALGcom',
        modelo: item.modelo || '',
        ganancia_dbi: item.ganancia_dbi ?? 30.0,
        ganancia_low_dbi: item.ganancia_low_dbi ?? item.ganancia_dbi ?? 30.0,
        ganancia_mid_dbi: item.ganancia_mid_dbi ?? item.ganancia_dbi ?? 30.0,
        ganancia_high_dbi: item.ganancia_high_dbi ?? item.ganancia_dbi ?? 30.0,
        beamwidth_deg: item.beamwidth_deg ?? 5.5,
        diametro_m: item.diametro_m ?? 0.6,
        frec_min_ghz: item.frec_min_ghz ?? 5.9,
        frec_max_ghz: item.frec_max_ghz ?? 7.125,
        polarizacion: item.polarizacion || 'Doble Polarización (V/H o +/-45°)',
        relacion_frente_espalda_db: item.relacion_frente_espalda_db ?? 50.0,
        aislamiento_puertos_db: item.aislamiento_puertos_db ?? 30.0,
        vswr: item.vswr || '1.6:1 max / 1.5:1 typ',
        tipo_conector: item.tipo_conector || 'SMA Hembra Reverso',
        blindaje_radomo: item.blindaje_radomo || 'Sí — Reflector Deep Dish',
        peso_kg: item.peso_kg ?? 6.0,
        viento_operacional_kmh: item.viento_operacional_kmh ?? 110.0,
        viento_supervivencia_kmh: item.viento_supervivencia_kmh ?? 200.0,
        notas: item.notas || '',
      });
    }
    setShowModal(true);
  };

  const handleConfirmPdfItems = async (onlySelected: boolean = true) => {
    const itemsToSave = onlySelected
      ? pdfPreviewItems.filter((_, idx) => selectedPdfIndices.includes(idx))
      : pdfPreviewItems;

    if (itemsToSave.length === 0) {
      notify('error', 'Selecciona al menos una variante de la tabla para registrar.');
      return;
    }

    setBusy(true);
    let saved = 0;
    try {
      for (const item of itemsToSave) {
        if (activeTab === 'radios') {
          try {
            await createRadio(item);
            saved++;
          } catch {
            const existing = radios.find((r) => r.modelo === item.modelo);
            if (existing) {
              await updateRadio(existing.id, item);
              saved++;
            }
          }
        } else {
          try {
            await createAntenna(item);
            saved++;
          } catch {
            const existing = antennas.find((a) => a.modelo === item.modelo);
            if (existing) {
              await updateAntenna(existing.id, item);
              saved++;
            }
          }
        }
      }
      await initCatalog();
      setPdfPreviewItems([]);
      setSelectedPdfIndices([]);
      notify('success', `${saved} equipo(s) del PDF '${pdfFilename}' guardados en la base de datos.`);
    } catch {
      notify('error', 'Error guardando equipos extraídos del PDF.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkSpreadsheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const res = await importBulkCatalog(file, activeTab);
      await initCatalog();
      notify(
        'success',
        `Lote '${res.filename}' procesado: ${res.agregados} nuevos y ${res.actualizados} actualizados (${res.total_procesados} total).`
      );
    } catch (err: any) {
      notify('error', err?.response?.data?.detail || 'Error al importar archivo Excel/CSV.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleRestoreBaseCatalog = async () => {
    setBusy(true);
    try {
      await seedCatalog();
      await initCatalog();
      notify('success', 'Catálogo base restaurado/sincronizado.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadTemplate = async (format: 'xlsx' | 'csv') => {
    try {
      const blob = await downloadCatalogTemplate(activeTab, format);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `plantilla_${activeTab}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      notify('error', `No se pudo descargar la plantilla .${format.toUpperCase()}.`);
    }
  };

  const togglePdfSelection = (idx: number) => {
    if (selectedPdfIndices.includes(idx)) {
      setSelectedPdfIndices(selectedPdfIndices.filter((i) => i !== idx));
    } else {
      setSelectedPdfIndices([...selectedPdfIndices, idx]);
    }
  };

  const toggleAllPdfSelections = () => {
    if (selectedPdfIndices.length === pdfPreviewItems.length) {
      setSelectedPdfIndices([]);
    } else {
      setSelectedPdfIndices(pdfPreviewItems.map((_, i) => i));
    }
  };

  const updatePdfItemField = (idx: number, field: string, value: any) => {
    const copy = [...pdfPreviewItems];
    copy[idx] = { ...copy[idx], [field]: value };
    setPdfPreviewItems(copy);
  };

  return {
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
    currentPage,
    setCurrentPage,
    pageSize,
    setPageSize,
    totalItems,
    totalPages,
    safePage,
    startIndex,
    endIndex,
    paginatedRadios,
    paginatedAntennas,
    getPageNumbers,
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
  };
}


import React, { useState, useEffect } from 'react';
import { useLinkStore } from '../store/useLinkStore';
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
} from '../services/api';
import { Antenna, Radio } from '../types';
import {
  FileText,
  FileSpreadsheet,
  Plus,
  Edit3,
  Trash2,
  Download,
  Upload,
  Search,
  CheckCircle2,
  AlertCircle,
  Radio as RadioIcon,
  Disc,
  X,
  Database,
  Sparkles,
  Layers,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';

interface UhpVariantPreset {
  code: string;
  modelo: string;
  diametro_m: number;
  ganancia_low_dbi: number;
  ganancia_mid_dbi: number;
  ganancia_high_dbi: number;
  beamwidth_deg: number;
  relacion_frente_espalda_db: number;
  peso_kg: number;
  vswr: string;
}

const ALGCOM_UHP6500_VARIANTS: UhpVariantPreset[] = [
  {
    code: '27-03',
    modelo: 'UHP-6500-27-03-DP',
    diametro_m: 0.3,
    ganancia_low_dbi: 25.0,
    ganancia_mid_dbi: 26.1,
    ganancia_high_dbi: 27.1,
    beamwidth_deg: 8.3,
    relacion_frente_espalda_db: 45.0,
    peso_kg: 3.2,
    vswr: '1.8:1 max / 1.6:1 typ',
  },
  {
    code: '31-06',
    modelo: 'UHP-6500-31-06-DP',
    diametro_m: 0.6,
    ganancia_low_dbi: 29.8,
    ganancia_mid_dbi: 31.0,
    ganancia_high_dbi: 31.5,
    beamwidth_deg: 4.2,
    relacion_frente_espalda_db: 52.0,
    peso_kg: 6.0,
    vswr: '1.6:1 max / 1.5:1 typ',
  },
  {
    code: '34-09',
    modelo: 'UHP-6500-34-09-DP',
    diametro_m: 0.9,
    ganancia_low_dbi: 32.6,
    ganancia_mid_dbi: 33.4,
    ganancia_high_dbi: 34.1,
    beamwidth_deg: 3.3,
    relacion_frente_espalda_db: 56.0,
    peso_kg: 15.5,
    vswr: '1.6:1 max / 1.5:1 typ',
  },
  {
    code: '36-12',
    modelo: 'UHP-6500-36-12-DP',
    diametro_m: 1.2,
    ganancia_low_dbi: 35.1,
    ganancia_mid_dbi: 36.0,
    ganancia_high_dbi: 36.5,
    beamwidth_deg: 2.3,
    relacion_frente_espalda_db: 60.0,
    peso_kg: 25.0,
    vswr: '1.6:1 max / 1.5:1 typ',
  },
  {
    code: '38-18',
    modelo: 'UHP-6500-38-18-DP',
    diametro_m: 1.8,
    ganancia_low_dbi: 38.1,
    ganancia_mid_dbi: 38.8,
    ganancia_high_dbi: 39.1,
    beamwidth_deg: 1.8,
    relacion_frente_espalda_db: 65.0,
    peso_kg: 70.2,
    vswr: '1.6:1 max / 1.5:1 typ',
  },
];

function extractMcsPair(
  entry: any,
  fallbackMin: number,
  fallbackMax: number
): { mcs_min: number; mcs_max: number } {
  if (entry === undefined || entry === null) {
    return { mcs_min: fallbackMin, mcs_max: fallbackMax };
  }
  if (typeof entry === 'number' && Number.isFinite(entry)) {
    return { mcs_min: entry, mcs_max: Math.round((entry + 39.0) * 10) / 10 };
  }
  if (typeof entry === 'object') {
    const minRaw = Number(entry.mcs_min ?? entry.mcs?.MCS0 ?? fallbackMin);
    const maxRaw = Number(entry.mcs_max ?? entry.mcs?.MCS13 ?? fallbackMax);
    return {
      mcs_min: Number.isFinite(minRaw) ? minRaw : fallbackMin,
      mcs_max: Number.isFinite(maxRaw) ? maxRaw : fallbackMax,
    };
  }
  const parsed = Number(entry);
  if (Number.isFinite(parsed)) {
    return { mcs_min: parsed, mcs_max: Math.round((parsed + 39.0) * 10) / 10 };
  }
  return { mcs_min: fallbackMin, mcs_max: fallbackMax };
}

function formatRxSensitivityEntry(bw: string, entry: any): string {
  if (entry === undefined || entry === null) return `${bw}MHz:—`;
  if (typeof entry === 'number') return `${bw}MHz:${entry}`;
  if (typeof entry === 'object') {
    const mn = entry.mcs_min ?? entry.mcs?.MCS0;
    const mx = entry.mcs_max ?? entry.mcs?.MCS13;
    if (mn !== undefined && mx !== undefined) {
      return `${bw}MHz:${mn}/${mx}`;
    }
    if (mn !== undefined) return `${bw}MHz:${mn}`;
  }
  return `${bw}MHz:${String(entry)}`;
}

export const CatalogManager: React.FC = () => {
  const { radios, antennas, initCatalog } = useLinkStore();

  const [activeTab, setActiveTab] = useState<'radios' | 'antennas'>('radios');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  // Estado para previsualización de PDF analizado con pdfplumber
  const [pdfPreviewItems, setPdfPreviewItems] = useState<any[]>([]);
  const [selectedPdfIndices, setSelectedPdfIndices] = useState<number[]>([]);
  const [pdfTextPreview, setPdfTextPreview] = useState<string>('');
  const [pdfFilename, setPdfFilename] = useState<string>('');

  // Estado para el Modal de Formulario Manual (Crear / Editar)
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Estado del formulario de Radio (Potencia hasta +28 dBm y curva MCS0..MCS13 con 160 MHz base = -83 dBm)
  const [radioForm, setRadioForm] = useState({
    fabricante: 'Cambium Networks',
    modelo: '',
    frec_min_ghz: 5.725,
    frec_max_ghz: 7.125,
    tx_power_dbm: 28.0,
    ganancia_integrada_dbi: 0.0,
    throughput_gbps: 2.0,
    anchos_banda_str: '20, 40, 80, 160',
    mimo: '2x2',
    modulacion: '4096-QAM',
    sens_20: -92.0,
    sens_20_max: -53.0,
    sens_40: -89.0,
    sens_40_max: -50.0,
    sens_80: -86.0,
    sens_80_max: -47.0,
    sens_160: -83.0,
    sens_160_max: -44.0,
    notas: '',
  });

  // Estado del formulario de Antena
  const [antennaForm, setAntennaForm] = useState({
    fabricante: 'ALGcom',
    modelo: '',
    ganancia_dbi: 36.5,
    ganancia_low_dbi: 35.1,
    ganancia_mid_dbi: 36.0,
    ganancia_high_dbi: 36.5,
    beamwidth_deg: 2.3,
    diametro_m: 1.2,
    frec_min_ghz: 5.9,
    frec_max_ghz: 7.125,
    polarizacion: 'Doble Polarización (V/H o +/-45°)',
    relacion_frente_espalda_db: 60.0,
    aislamiento_puertos_db: 30.0,
    vswr: '1.6:1 max / 1.5:1 typ',
    tipo_conector: 'SMA Hembra Reverso',
    blindaje_radomo: 'Sí — Reflector Deep Dish',
    peso_kg: 25.0,
    viento_operacional_kmh: 110.0,
    viento_supervivencia_kmh: 200.0,
    notas: '',
  });

  const notify = (type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    setTimeout(() => setStatusMessage(null), 6000);
  };

  // Paginación
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Reiniciar a la primera página cuando cambie la pestaña, búsqueda o tamaño de página
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchTerm, pageSize]);

  // Filtrar catálogo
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

  // Abrir modal para Crear Radio
  const handleOpenNewRadio = () => {
    setEditingId(null);
    setRadioForm({
      fabricante: 'Cambium Networks',
      modelo: '',
      frec_min_ghz: 5.725,
      frec_max_ghz: 7.125,
      tx_power_dbm: 28.0,
      ganancia_integrada_dbi: 0.0,
      throughput_gbps: 2.0,
      anchos_banda_str: '20, 40, 80, 160',
      mimo: '2x2',
      modulacion: '4096-QAM',
      sens_20: -92.0,
      sens_20_max: -53.0,
      sens_40: -89.0,
      sens_40_max: -50.0,
      sens_80: -86.0,
      sens_80_max: -47.0,
      sens_160: -83.0,
      sens_160_max: -44.0,
      notas: '',
    });
    setShowModal(true);
  };

  // Abrir modal para Editar Radio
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

  // Abrir modal para Crear Antena
  const handleOpenNewAntenna = () => {
    setEditingId(null);
    setAntennaForm({
      fabricante: 'ALGcom',
      modelo: '',
      ganancia_dbi: 36.5,
      ganancia_low_dbi: 35.1,
      ganancia_mid_dbi: 36.0,
      ganancia_high_dbi: 36.5,
      beamwidth_deg: 2.3,
      diametro_m: 1.2,
      frec_min_ghz: 5.9,
      frec_max_ghz: 7.125,
      polarizacion: 'Doble Polarización (V/H o +/-45°)',
      relacion_frente_espalda_db: 60.0,
      aislamiento_puertos_db: 30.0,
      vswr: '1.6:1 max / 1.5:1 typ',
      tipo_conector: 'SMA Hembra Reverso',
      blindaje_radomo: 'Sí — Reflector Deep Dish',
      peso_kg: 25.0,
      viento_operacional_kmh: 110.0,
      viento_supervivencia_kmh: 200.0,
      notas: '',
    });
    setShowModal(true);
  };

  // Abrir modal para Editar Antena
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

  // Aplicar variante de tabla multicolumna UHP-6500 en el formulario de Antena
  const handleApplyUhp6500Variant = (v: UhpVariantPreset) => {
    setAntennaForm({
      ...antennaForm,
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
    });
  };

  // Registrar las 5 variantes de la familia UHP-6500 como registros independientes en la tabla antennas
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

      // Si estábamos editando un registro incompleto tipo "ALGcom_UHP-6500_DS", eliminarlo tras expandir la familia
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

  // Guardar formulario manual (Radio o Antena)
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
          notify('success', `Radio '${payload.modelo}' actualizado correctamente (+${payload.tx_power_dbm} dBm, 160MHz: ${radioForm.sens_160} dBm).`);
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
          notify('success', `Antena '${payload.modelo}' (${payload.ganancia_dbi} dBi, Ø ${payload.diametro_m}m) actualizada correctamente.`);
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

  // Eliminar equipo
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

  // Analizar PDF con pdfplumber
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

  // Cargar un ítem de la previsualización PDF directamente en el modal de edición detallada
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

  // Guardar referencias seleccionadas extraídas del PDF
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
    } catch (err: any) {
      notify('error', 'Error guardando equipos extraídos del PDF.');
    } finally {
      setBusy(false);
    }
  };

  // Importación masiva Excel / CSV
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

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-sm dark:shadow-2xl flex flex-col gap-5 transition-colors duration-150">
      {/* CABECERA DEL MÓDULO DE BIBLIOTECA E INGESTA MULTIFORMATO */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-600 dark:text-sky-400" />
            <span>Biblioteca RF e Ingesta Multiformato de Datasheets</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Analizador estructurado de tablas PDF (<code className="text-blue-700 dark:text-sky-300 bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded font-mono font-semibold">pdfplumber</code>), carga masiva por lotes Excel/CSV (<code className="text-emerald-700 dark:text-emerald-300 bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded font-mono font-semibold">pandas/openpyxl</code>) y gestión manual de radios y antenas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Switch Radios vs Antenas */}
          <div className="flex bg-slate-200/90 dark:bg-slate-950 p-1 rounded-xl border border-slate-300 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setActiveTab('radios');
                setPdfPreviewItems([]);
                setSelectedPdfIndices([]);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                activeTab === 'radios'
                  ? 'bg-blue-600 dark:bg-sky-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <RadioIcon className="w-3.5 h-3.5" />
              <span>Radios ({radios.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('antennas');
                setPdfPreviewItems([]);
                setSelectedPdfIndices([]);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                activeTab === 'antennas'
                  ? 'bg-blue-600 dark:bg-sky-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Disc className="w-3.5 h-3.5" />
              <span>Antenas ({antennas.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              setBusy(true);
              try {
                await seedCatalog();
                await initCatalog();
                notify('success', 'Catálogo base restaurado/sincronizado.');
              } finally {
                setBusy(false);
              }
            }}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-medium cursor-pointer transition-colors"
          >
            Restaurar Base
          </button>
        </div>
      </div>

      {/* NOTIFICACIÓN DE ESTADO */}
      {statusMessage && (
        <div
          className={`p-3 rounded-xl border flex items-center justify-between text-xs font-medium ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-700 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3 TARJETAS DE INGESTA MULTIFORMATO: 1. PDF, 2. EXCEL/CSV, 3. FORMULARIO MANUAL */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. IMPORTADOR PDF (pdfplumber) */}
        <div className="bg-slate-50/80 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all">
          <div>
            <div className="flex items-center gap-2 text-blue-700 dark:text-sky-400 font-bold text-xs uppercase tracking-wider mb-1">
              <FileText className="w-4 h-4" />
              <span>1. Importador PDF (pdfplumber)</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              Analizador estructurado de tablas multicolumna para leer datasheets originales de fabricantes (Mimosa, Cambium, Ubiquiti, SAF, ALGcom).
            </p>
          </div>
          <label className="w-full py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm">
            <Upload className="w-3.5 h-3.5" />
            <span>
              Subir Datasheet PDF ({activeTab === 'radios' ? 'Radio' : 'Antena'})
            </span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={handlePdfUpload}
              disabled={busy}
              className="hidden"
            />
          </label>
        </div>

        {/* 2. IMPORTADOR EXCEL / CSV (50+ referencias de golpe) */}
        <div className="bg-slate-50/80 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all">
          <div>
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-xs uppercase tracking-wider mb-1">
              <FileSpreadsheet className="w-4 h-4" />
              <span>2. Lote Masivo Excel / CSV</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              Descarga la plantilla oficial, ingresa 50+ referencias de golpe en Excel o CSV y súbelas directamente a la base de datos.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  try {
                    const blob = await downloadCatalogTemplate(activeTab, 'xlsx');
                    const url = window.URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `plantilla_${activeTab}.xlsx`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    window.URL.revokeObjectURL(url);
                  } catch {
                    notify('error', 'No se pudo descargar la plantilla .XLSX.');
                  }
                }}
                className="py-1.5 px-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-transparent shadow-sm"
              >
                <Download className="w-3 h-3" />
                <span>Plantilla .XLSX</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  try {
                    const blob = await downloadCatalogTemplate(activeTab, 'csv');
                    const url = window.URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `plantilla_${activeTab}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    window.URL.revokeObjectURL(url);
                  } catch {
                    notify('error', 'No se pudo descargar la plantilla .CSV.');
                  }
                }}
                className="py-1.5 px-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-transparent shadow-sm"
              >
                <Download className="w-3 h-3" />
                <span>Plantilla .CSV</span>
              </button>
            </div>
            <label className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm">
              <Upload className="w-3.5 h-3.5" />
              <span>Subir Lote Excel / CSV</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleBulkSpreadsheetUpload}
                disabled={busy}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* 3. FORMULARIO MANUAL (Modal CRUD) */}
        <div className="bg-slate-50/80 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all">
          <div>
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold text-xs uppercase tracking-wider mb-1">
              <Sparkles className="w-4 h-4" />
              <span>3. Formulario Técnico Manual</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              Agrega o edita manualmente cualquier parámetro técnico de radios (curva MCS, sensibilidad RX) o antenas (ganancia, blindaje, CPE).
            </p>
          </div>
          <button
            type="button"
            onClick={activeTab === 'radios' ? handleOpenNewRadio : handleOpenNewAntenna}
            className="w-full py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>
              {activeTab === 'radios' ? 'Agregar Radio Manualmente' : 'Agregar Antena Manualmente'}
            </span>
          </button>
        </div>
      </div>

      {/* PANEL DE PREVISUALIZACIÓN Y SELECCIÓN DE VARIANTES DE PDF ANALIZADO */}
      {pdfPreviewItems.length > 0 && (
        <div className="bg-blue-50/60 dark:bg-sky-950/30 border border-blue-200 dark:border-sky-700/70 rounded-xl p-4 flex flex-col gap-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-blue-800 dark:text-sky-300 uppercase">
                🔍 Previsualización de Extracción PDF ({pdfFilename}) — {pdfPreviewItems.length} variante(s) detectada(s)
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Selecciona qué variante(s) de la tabla deseas registrar con sus valores específicos (diámetro, ganancia, apertura) o regístralas todas como equipos independientes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {pdfPreviewItems.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedPdfIndices.length === pdfPreviewItems.length) {
                      setSelectedPdfIndices([]);
                    } else {
                      setSelectedPdfIndices(pdfPreviewItems.map((_, i) => i));
                    }
                  }}
                  className="px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 rounded-lg text-xs font-medium cursor-pointer transition-colors border border-transparent shadow-sm"
                >
                  {selectedPdfIndices.length === pdfPreviewItems.length
                    ? 'Deseleccionar Todas'
                    : 'Seleccionar Todas'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPdfPreviewItems([]);
                  setSelectedPdfIndices([]);
                }}
                className="px-3 py-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-medium cursor-pointer transition-colors"
              >
                Descartar
              </button>
              {selectedPdfIndices.length > 0 && selectedPdfIndices.length < pdfPreviewItems.length && (
                <button
                  type="button"
                  onClick={() => handleConfirmPdfItems(true)}
                  disabled={busy}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer shadow-sm transition-colors"
                >
                  Guardar Seleccionadas ({selectedPdfIndices.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => handleConfirmPdfItems(false)}
                disabled={busy}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer shadow-sm transition-colors"
              >
                Guardar Todas en BD ({pdfPreviewItems.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {pdfPreviewItems.map((item, idx) => {
              const isSelected = selectedPdfIndices.includes(idx);
              return (
                <div
                  key={idx}
                  className={`bg-white dark:bg-slate-950 border rounded-xl p-3 flex flex-col gap-2 text-xs transition-all shadow-sm ${
                    isSelected
                      ? 'border-blue-500 dark:border-sky-500/80 ring-1 ring-blue-500/30 dark:ring-sky-500/30 shadow-md'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-blue-800 dark:text-sky-300">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedPdfIndices([...selectedPdfIndices, idx]);
                          } else {
                            setSelectedPdfIndices(selectedPdfIndices.filter((i) => i !== idx));
                          }
                        }}
                        className="rounded border-slate-300 dark:border-slate-600 text-blue-600 dark:text-sky-500 focus:ring-blue-500"
                      />
                      <span className="font-mono">{item.modelo || `Variante ${idx + 1}`}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleLoadPreviewItemIntoModal(item)}
                      className="px-2 py-0.5 bg-slate-50 dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-sky-900/70 text-blue-700 dark:text-sky-300 border border-slate-200 dark:border-sky-800/60 rounded text-[10px] font-semibold cursor-pointer transition-colors"
                    >
                      Editar / Usar Variante
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Fabricante</label>
                      <input
                        type="text"
                        value={item.fabricante || ''}
                        onChange={(e) => {
                          const copy = [...pdfPreviewItems];
                          copy[idx] = { ...copy[idx], fabricante: e.target.value };
                          setPdfPreviewItems(copy);
                        }}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Modelo</label>
                      <input
                        type="text"
                        value={item.modelo || ''}
                        onChange={(e) => {
                          const copy = [...pdfPreviewItems];
                          copy[idx] = { ...copy[idx], modelo: e.target.value };
                          setPdfPreviewItems(copy);
                        }}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100 font-bold"
                      />
                    </div>
                    {activeTab === 'radios' ? (
                      <>
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Potencia TX (dBm)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={item.tx_power_dbm ?? 28}
                            onChange={(e) => {
                              const copy = [...pdfPreviewItems];
                              copy[idx] = { ...copy[idx], tx_power_dbm: parseFloat(e.target.value) };
                              setPdfPreviewItems(copy);
                            }}
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-amber-700 dark:text-amber-300 font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Throughput (Gbps)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={item.throughput_gbps ?? 2.0}
                            onChange={(e) => {
                              const copy = [...pdfPreviewItems];
                              copy[idx] = { ...copy[idx], throughput_gbps: parseFloat(e.target.value) };
                              setPdfPreviewItems(copy);
                            }}
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100 font-mono"
                          />
                        </div>
                        <div className="col-span-2 text-[10px] font-mono text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-slate-900/90 px-2 py-1 rounded border border-emerald-200 dark:border-slate-800">
                          RX MCS:{' '}
                          {item.sensibilidad_rx_dbm
                            ? Object.entries(item.sensibilidad_rx_dbm)
                                .map(([bw, s]) => formatRxSensitivityEntry(bw, s))
                                .join(' | ')
                            : 'Estándar'}
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Ganancia Alta/Nom. (dBi)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={item.ganancia_dbi ?? 30}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              const copy = [...pdfPreviewItems];
                              copy[idx] = {
                                ...copy[idx],
                                ganancia_dbi: val,
                                ganancia_high_dbi: val,
                              };
                              setPdfPreviewItems(copy);
                            }}
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-amber-700 dark:text-amber-300 font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Diámetro (m)</label>
                          <input
                            type="number"
                            step="0.05"
                            value={item.diametro_m ?? 0.6}
                            onChange={(e) => {
                              const copy = [...pdfPreviewItems];
                              copy[idx] = { ...copy[idx], diametro_m: parseFloat(e.target.value) };
                              setPdfPreviewItems(copy);
                            }}
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100 font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Beamwidth -3dB (°)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={item.beamwidth_deg ?? 5.5}
                            onChange={(e) => {
                              const copy = [...pdfPreviewItems];
                              copy[idx] = { ...copy[idx], beamwidth_deg: parseFloat(e.target.value) };
                              setPdfPreviewItems(copy);
                            }}
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100 font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">Frente/Espalda (dB)</label>
                          <input
                            type="number"
                            step="1"
                            value={item.relacion_frente_espalda_db ?? 50}
                            onChange={(e) => {
                              const copy = [...pdfPreviewItems];
                              copy[idx] = {
                                ...copy[idx],
                                relacion_frente_espalda_db: parseFloat(e.target.value),
                              };
                              setPdfPreviewItems(copy);
                            }}
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-slate-100 font-mono"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {pdfTextPreview && (
            <details className="text-[11px] text-slate-600 dark:text-slate-400">
              <summary className="cursor-pointer hover:text-slate-900 dark:hover:text-slate-200">
                Ver texto crudo extraído por pdfplumber
              </summary>
              <pre className="mt-2 p-2.5 bg-white dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800 max-h-36 overflow-y-auto whitespace-pre-wrap font-mono text-[10px] text-slate-600 dark:text-slate-400">
                {pdfTextPreview}
              </pre>
            </details>
          )}
        </div>
      )}

      {/* BARRA DE BÚSQUEDA Y TABLA DE CONTROL DE EQUIPOS */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={`Buscar en ${activeTab === 'radios' ? 'radios' : 'antenas'} por marca o modelo...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
            />
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            {totalItems === 0
              ? '0 registros'
              : `Mostrando ${startIndex + 1} - ${endIndex} de ${totalItems} registro(s)`}
          </span>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto bg-white dark:bg-slate-950/60 shadow-sm">
          {activeTab === 'radios' ? (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-200/80 dark:bg-slate-950 text-[11px] text-slate-700 dark:text-slate-400 uppercase font-semibold border-b border-slate-300 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Fabricante</th>
                  <th className="py-2.5 px-3">Modelo</th>
                  <th className="py-2.5 px-2 text-right">Banda (GHz)</th>
                  <th className="py-2.5 px-2 text-right">Potencia TX</th>
                  <th className="py-2.5 px-2 text-right">Throughput</th>
                  <th className="py-2.5 px-2">Canales (MHz)</th>
                  <th className="py-2.5 px-2">Modulación</th>
                  <th className="py-2.5 px-2">Sensibilidad RX MCS (dBm)</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
                {paginatedRadios.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500 font-mono">
                      No se encontraron equipos de radio
                    </td>
                  </tr>
                ) : (
                  paginatedRadios.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 text-slate-800 dark:text-slate-200 transition-colors">
                      <td className="py-2.5 px-3 text-slate-900 dark:text-slate-300 font-semibold">{r.fabricante}</td>
                      <td className="py-2.5 px-3 font-bold text-blue-700 dark:text-sky-400 font-mono">{r.modelo}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                        {r.frec_min_ghz ?? '?'} – {r.frec_max_ghz ?? '?'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-amber-700 dark:text-amber-300 font-bold">
                        +{r.tx_power_dbm ?? 28} dBm
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                        {r.throughput_gbps ?? '?'} Gbps
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {(r.anchos_banda_mhz || []).join(', ')}
                      </td>
                      <td className="py-2.5 px-2 text-[11px] text-slate-700 dark:text-slate-300 font-medium">
                        {r.modulacion || '4096-QAM'}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[10px] text-slate-600 dark:text-slate-400">
                        {r.sensibilidad_rx_dbm
                          ? Object.entries(r.sensibilidad_rx_dbm)
                              .map(([bw, s]) => formatRxSensitivityEntry(bw, s))
                              .join(' | ')
                          : 'Estándar'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditRadio(r)}
                            className="p-1.5 bg-slate-100 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-sky-900 text-blue-700 dark:text-sky-300 border border-slate-200 dark:border-transparent rounded-lg cursor-pointer transition-colors shadow-sm"
                            title="Editar radio"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(r.id, r.modelo)}
                            className="p-1.5 bg-slate-100 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 border border-slate-200 dark:border-transparent rounded-lg cursor-pointer transition-colors shadow-sm"
                            title="Eliminar radio"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-200/80 dark:bg-slate-950 text-[11px] text-slate-700 dark:text-slate-400 uppercase font-semibold border-b border-slate-300 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Fabricante</th>
                  <th className="py-2.5 px-3">Modelo</th>
                  <th className="py-2.5 px-2 text-right">Ganancia</th>
                  <th className="py-2.5 px-2 text-right">Beamwidth</th>
                  <th className="py-2.5 px-2 text-right">Diámetro</th>
                  <th className="py-2.5 px-2 text-right">Banda (GHz)</th>
                  <th className="py-2.5 px-2">Polarización</th>
                  <th className="py-2.5 px-2">Blindaje / Radomo</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
                {paginatedAntennas.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500 font-mono">
                      No se encontraron antenas directivas
                    </td>
                  </tr>
                ) : (
                  paginatedAntennas.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 text-slate-800 dark:text-slate-200 transition-colors">
                      <td className="py-2.5 px-3 text-slate-900 dark:text-slate-300 font-semibold">{a.fabricante}</td>
                      <td className="py-2.5 px-3 font-bold text-emerald-700 dark:text-emerald-400 font-mono">{a.modelo}</td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold text-amber-700 dark:text-amber-300">
                        {a.ganancia_dbi} dBi
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                        {a.beamwidth_deg ? `${a.beamwidth_deg}°` : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                        {a.diametro_m ? `${a.diametro_m} m` : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                        {a.frec_min_ghz ?? '?'} – {a.frec_max_ghz ?? '?'}
                      </td>
                      <td className="py-2.5 px-2 text-[11px] text-slate-700 dark:text-slate-300">
                        {a.polarizacion || 'Doble'}
                      </td>
                      <td className="py-2.5 px-2 text-[11px] text-slate-600 dark:text-slate-400">
                        {a.blindaje_radomo || 'Estándar'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditAntenna(a)}
                            className="p-1.5 bg-slate-100 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-sky-900 text-blue-700 dark:text-sky-300 border border-slate-200 dark:border-transparent rounded-lg cursor-pointer transition-colors shadow-sm"
                            title="Editar antena"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(a.id, a.modelo)}
                            className="p-1.5 bg-slate-100 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 border border-slate-200 dark:border-transparent rounded-lg cursor-pointer transition-colors shadow-sm"
                            title="Eliminar antena"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* BARRA DE PAGINACIÓN */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-2.5 bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-700 dark:text-slate-300">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="font-mono text-slate-500 dark:text-slate-400">
              {totalItems === 0
                ? '0 registros'
                : `Mostrando ${startIndex + 1} - ${endIndex} de ${totalItems} registro(s)`}
            </span>

            <div className="flex items-center gap-2">
              <span className="text-slate-500">Filas por página:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs rounded-lg px-2.5 py-1 focus:border-blue-500 focus:outline-none cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage(1)}
                disabled={safePage <= 1}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shadow-sm"
                title="Primera página"
              >
                <ChevronsLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shadow-sm"
                title="Página anterior"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1 mx-1">
                {getPageNumbers(safePage, totalPages).map((pageNum, idx) =>
                  pageNum === '...' ? (
                    <span key={`ellipsis-${idx}`} className="px-1.5 text-slate-500 font-mono">
                      …
                    </span>
                  ) : (
                    <button
                      key={`page-${pageNum}`}
                      type="button"
                      onClick={() => setCurrentPage(pageNum as number)}
                      className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer ${
                        safePage === pageNum
                          ? 'bg-blue-600 dark:bg-sky-600 text-white shadow-sm font-bold'
                          : 'bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {pageNum}
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shadow-sm"
                title="Página siguiente"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage(totalPages)}
                disabled={safePage >= totalPages}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shadow-sm"
                title="Última página"
              >
                <ChevronsRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* MODAL DE FORMULARIO MANUAL (AGREGAR / EDITAR RADIO O ANTENA) */}
      {showModal && (
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/60 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                {editingId !== null ? '✏️ Editar' : '➕ Registrar'}{' '}
                {activeTab === 'radios' ? 'Equipo de Radio' : 'Antena Directiva'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 cursor-pointer transition-colors"
                title="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveManual} className="p-5 overflow-y-auto flex flex-col gap-4 text-xs bg-slate-100/40 dark:bg-slate-900">
              {activeTab === 'radios' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Fabricante *</label>
                    <input
                      required
                      type="text"
                      value={radioForm.fabricante}
                      onChange={(e) => setRadioForm({ ...radioForm, fabricante: e.target.value })}
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Modelo del Radio *</label>
                    <input
                      required
                      type="text"
                      value={radioForm.modelo}
                      onChange={(e) => setRadioForm({ ...radioForm, modelo: e.target.value })}
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-bold focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Frecuencia Mín. (GHz)</label>
                    <input
                      type="number"
                      step="0.005"
                      value={radioForm.frec_min_ghz}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, frec_min_ghz: parseFloat(e.target.value) })
                      }
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Frecuencia Máx. (GHz)</label>
                    <input
                      type="number"
                      step="0.005"
                      value={radioForm.frec_max_ghz}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, frec_max_ghz: parseFloat(e.target.value) })
                      }
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">
                      Potencia TX Máx. (dBm) <span className="text-amber-700 dark:text-amber-400 font-mono font-semibold">(ej. +28 dBm)</span>
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={45}
                      value={radioForm.tx_power_dbm}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, tx_power_dbm: parseFloat(e.target.value) })
                      }
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-amber-700 dark:text-amber-300 font-mono font-bold focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Ganancia Integrada (dBi)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={radioForm.ganancia_integrada_dbi}
                      onChange={(e) =>
                        setRadioForm({
                          ...radioForm,
                          ganancia_integrada_dbi: parseFloat(e.target.value),
                        })
                      }
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Throughput Máx. (Gbps)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={radioForm.throughput_gbps}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, throughput_gbps: parseFloat(e.target.value) })
                      }
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Anchos de Canal (MHz, sep. por coma)</label>
                    <input
                      type="text"
                      value={radioForm.anchos_banda_str}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, anchos_banda_str: e.target.value })
                      }
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Configuración MIMO</label>
                    <input
                      type="text"
                      value={radioForm.mimo}
                      onChange={(e) => setRadioForm({ ...radioForm, mimo: e.target.value })}
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Modulación Máxima</label>
                    <input
                      type="text"
                      value={radioForm.modulacion}
                      onChange={(e) => setRadioForm({ ...radioForm, modulacion: e.target.value })}
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>

                  {/* Matriz de Sensibilidad RX por Ancho de Canal y Rango MCS (ITU-R P.530) */}
                  <div className="sm:col-span-2 bg-slate-50 dark:bg-slate-950 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col gap-2.5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 block">
                          Matriz de Sensibilidad Umbral RX (dBm) por Ancho de Canal y Modulación MCS (ITU-R P.530)
                        </span>
                        <span className="text-[10px] text-slate-600 dark:text-slate-400">
                          Define <code className="text-blue-700 dark:text-sky-300 bg-white dark:bg-slate-900 px-1 py-0.5 rounded border border-slate-200 dark:border-slate-800 font-mono">mcs_min</code> (MCS 0/1 base) y <code className="text-amber-700 dark:text-amber-300 bg-white dark:bg-slate-900 px-1 py-0.5 rounded border border-slate-200 dark:border-slate-800 font-mono">mcs_max</code> (MCS 12/13 4096-QAM) para interpolar toda la curva MCS 0 a MCS 13.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setRadioForm({
                            ...radioForm,
                            modelo: radioForm.modelo === 'ePMP 4600' ? 'ePMP Force 4600C' : radioForm.modelo,
                            tx_power_dbm: 28.0,
                            modulacion: '4096-QAM',
                            sens_20: -92.0,
                            sens_20_max: -53.0,
                            sens_40: -89.0,
                            sens_40_max: -50.0,
                            sens_80: -86.0,
                            sens_80_max: -47.0,
                            sens_160: -83.0,
                            sens_160_max: -44.0,
                          })
                        }
                        className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 dark:bg-sky-950 dark:hover:bg-sky-900 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-sky-700/70 rounded-lg text-[10px] font-semibold cursor-pointer transition-colors shadow-sm"
                      >
                        Aplicar Perfil Force 4600C (+28 dBm / -83 dBm @ 160MHz)
                      </button>
                    </div>

                    {/* Fila MCS Mín (MCS 0 / Base) */}
                    <div>
                      <span className="text-[10px] font-semibold text-blue-800 dark:text-sky-300 block mb-1">
                        Umbral Base MCS 0 / MCS 1 (<code className="text-blue-700 dark:text-sky-400">mcs_min</code> en dBm — Sensibilidad Base)
                      </span>
                      <div className="grid grid-cols-4 gap-2">
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">20 MHz (MCS 0)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={radioForm.sens_20}
                            onChange={(e) =>
                              setRadioForm({ ...radioForm, sens_20: parseFloat(e.target.value) })
                            }
                            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">40 MHz (MCS 0)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={radioForm.sens_40}
                            onChange={(e) =>
                              setRadioForm({ ...radioForm, sens_40: parseFloat(e.target.value) })
                            }
                            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">80 MHz (MCS 0)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={radioForm.sens_80}
                            onChange={(e) =>
                              setRadioForm({ ...radioForm, sens_80: parseFloat(e.target.value) })
                            }
                            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold block">160 MHz (MCS 0)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={radioForm.sens_160}
                            onChange={(e) =>
                              setRadioForm({ ...radioForm, sens_160: parseFloat(e.target.value) })
                            }
                            className="w-full bg-emerald-50 dark:bg-slate-900 border border-emerald-300 dark:border-emerald-600/80 rounded px-2 py-1 font-mono text-emerald-800 dark:text-emerald-300 font-bold focus:border-emerald-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Fila MCS Máx (MCS 12/13 / 4096-QAM) */}
                    <div>
                      <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300 block mb-1">
                        Umbral Modulación Máxima MCS 12 / MCS 13 (<code className="text-amber-700 dark:text-amber-400">mcs_max</code> en dBm — 4096-QAM 5/6)
                      </span>
                      <div className="grid grid-cols-4 gap-2">
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">20 MHz (MCS 13)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={radioForm.sens_20_max}
                            onChange={(e) =>
                              setRadioForm({ ...radioForm, sens_20_max: parseFloat(e.target.value) })
                            }
                            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono text-amber-800 dark:text-amber-200 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">40 MHz (MCS 13)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={radioForm.sens_40_max}
                            onChange={(e) =>
                              setRadioForm({ ...radioForm, sens_40_max: parseFloat(e.target.value) })
                            }
                            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono text-amber-800 dark:text-amber-200 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-slate-400 block font-medium">80 MHz (MCS 13)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={radioForm.sens_80_max}
                            onChange={(e) =>
                              setRadioForm({ ...radioForm, sens_80_max: parseFloat(e.target.value) })
                            }
                            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 font-mono text-amber-800 dark:text-amber-200 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-amber-800 dark:text-amber-300 font-bold block">160 MHz (MCS 13)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={radioForm.sens_160_max}
                            onChange={(e) =>
                              setRadioForm({ ...radioForm, sens_160_max: parseFloat(e.target.value) })
                            }
                            className="w-full bg-amber-50 dark:bg-slate-900 border border-amber-300 dark:border-amber-600/80 rounded px-2 py-1 font-mono text-amber-800 dark:text-amber-300 font-bold focus:border-amber-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Notas Técnicas</label>
                    <input
                      type="text"
                      value={radioForm.notas}
                      onChange={(e) => setRadioForm({ ...radioForm, notas: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {/* Selector rápido de Variante de Tabla Multicolumna (Familia ALGcom UHP-6500) */}
                  <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-sky-800/70 rounded-xl p-3 flex flex-col gap-2 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-blue-800 dark:text-sky-300 font-bold text-[11px]">
                        <Layers className="w-3.5 h-3.5" />
                        <span>Selector de Variante de Tabla Multicolumna (Familia ALGcom UHP-6500)</span>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleRegisterAllUhp6500Variants}
                        className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-[10px] font-bold cursor-pointer shadow-sm transition-colors"
                      >
                        Registrar las 5 Variantes en BD
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-600 dark:text-slate-400">
                      Selecciona cuál columna de la familia deseas aplicar en este registro (diámetro, ganancia y apertura reales) o registra toda la familia:
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                      {ALGCOM_UHP6500_VARIANTS.map((v) => {
                        const isCurrent = antennaForm.modelo === v.modelo;
                        return (
                          <button
                            key={v.code}
                            type="button"
                            onClick={() => handleApplyUhp6500Variant(v)}
                            className={`p-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                              isCurrent
                                ? 'bg-blue-100 dark:bg-sky-900/60 border-blue-500 dark:border-sky-400 text-blue-900 dark:text-white shadow-sm'
                                : 'bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <div className="font-mono font-bold text-[10px] text-blue-700 dark:text-sky-300">{v.code}-DP</div>
                            <div className="text-[10px] text-amber-700 dark:text-amber-300 font-mono font-semibold">
                              {v.ganancia_high_dbi} dBi · {v.diametro_m}m
                            </div>
                            <div className="text-[9px] text-slate-500 dark:text-slate-400 font-mono">
                              Haz {v.beamwidth_deg}° · F/B {v.relacion_frente_espalda_db}dB
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Fabricante *</label>
                      <input
                        required
                        type="text"
                        value={antennaForm.fabricante}
                        onChange={(e) =>
                          setAntennaForm({ ...antennaForm, fabricante: e.target.value })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Modelo de la Antena *</label>
                      <input
                        required
                        type="text"
                        value={antennaForm.modelo}
                        onChange={(e) => setAntennaForm({ ...antennaForm, modelo: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-bold focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Ganancia Nominal / Alta (dBi) *</label>
                      <input
                        required
                        type="number"
                        step="0.1"
                        value={antennaForm.ganancia_dbi}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setAntennaForm({
                            ...antennaForm,
                            ganancia_dbi: val,
                            ganancia_high_dbi: val,
                          });
                        }}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-amber-700 dark:text-amber-300 font-mono font-bold focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Ganancia Frec. Media (dBi)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={antennaForm.ganancia_mid_dbi}
                        onChange={(e) =>
                          setAntennaForm({
                            ...antennaForm,
                            ganancia_mid_dbi: parseFloat(e.target.value),
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Ganancia Frec. Baja (dBi)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={antennaForm.ganancia_low_dbi}
                        onChange={(e) =>
                          setAntennaForm({
                            ...antennaForm,
                            ganancia_low_dbi: parseFloat(e.target.value),
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Beamwidth -3 dB (°)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={antennaForm.beamwidth_deg}
                        onChange={(e) =>
                          setAntennaForm({
                            ...antennaForm,
                            beamwidth_deg: parseFloat(e.target.value),
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Diámetro Plato (m)</label>
                      <input
                        type="number"
                        step="0.05"
                        value={antennaForm.diametro_m}
                        onChange={(e) =>
                          setAntennaForm({ ...antennaForm, diametro_m: parseFloat(e.target.value) })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Frente/Espalda (dB)</label>
                      <input
                        type="number"
                        step="1"
                        value={antennaForm.relacion_frente_espalda_db}
                        onChange={(e) =>
                          setAntennaForm({
                            ...antennaForm,
                            relacion_frente_espalda_db: parseFloat(e.target.value),
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Frec. Mín (GHz)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={antennaForm.frec_min_ghz}
                        onChange={(e) =>
                          setAntennaForm({
                            ...antennaForm,
                            frec_min_ghz: parseFloat(e.target.value),
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Frec. Máx (GHz)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={antennaForm.frec_max_ghz}
                        onChange={(e) =>
                          setAntennaForm({
                            ...antennaForm,
                            frec_max_ghz: parseFloat(e.target.value),
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 font-mono focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Polarización</label>
                      <input
                        type="text"
                        value={antennaForm.polarizacion}
                        onChange={(e) =>
                          setAntennaForm({ ...antennaForm, polarizacion: e.target.value })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Conector RF</label>
                      <input
                        type="text"
                        value={antennaForm.tipo_conector}
                        onChange={(e) =>
                          setAntennaForm({ ...antennaForm, tipo_conector: e.target.value })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Blindaje / Radomo</label>
                      <input
                        type="text"
                        value={antennaForm.blindaje_radomo}
                        onChange={(e) =>
                          setAntennaForm({ ...antennaForm, blindaje_radomo: e.target.value })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-slate-700 dark:text-slate-400 font-medium block mb-1">Notas Técnicas</label>
                      <input
                        type="text"
                        value={antennaForm.notas}
                        onChange={(e) => setAntennaForm({ ...antennaForm, notas: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-medium cursor-pointer border border-slate-300 dark:border-slate-700 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer shadow-sm transition-colors"
                >
                  {editingId !== null ? 'Guardar Cambios' : 'Crear Registro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState } from 'react';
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
} from 'lucide-react';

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
  const [pdfTextPreview, setPdfTextPreview] = useState<string>('');
  const [pdfFilename, setPdfFilename] = useState<string>('');

  // Estado para el Modal de Formulario Manual (Crear / Editar)
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Estado del formulario de Radio
  const [radioForm, setRadioForm] = useState({
    fabricante: 'Mimosa Networks',
    modelo: '',
    frec_min_ghz: 5.15,
    frec_max_ghz: 6.425,
    tx_power_dbm: 24.0,
    ganancia_integrada_dbi: 0.0,
    throughput_gbps: 1.5,
    anchos_banda_str: '20, 40, 80, 160',
    mimo: '2x2',
    modulacion: '1024-QAM',
    sens_20: -94.0,
    sens_40: -91.0,
    sens_80: -88.0,
    sens_160: -85.0,
    notas: '',
  });

  // Estado del formulario de Antena
  const [antennaForm, setAntennaForm] = useState({
    fabricante: 'ALGcom',
    modelo: '',
    ganancia_dbi: 30.0,
    ganancia_low_dbi: 28.5,
    ganancia_mid_dbi: 29.5,
    ganancia_high_dbi: 30.5,
    beamwidth_deg: 5.5,
    diametro_m: 0.6,
    frec_min_ghz: 4.9,
    frec_max_ghz: 6.425,
    polarizacion: 'Doble (V/H o +/-45°)',
    relacion_frente_espalda_db: 50.0,
    aislamiento_puertos_db: 30.0,
    vswr: '1.6:1',
    tipo_conector: 'N Hembra',
    blindaje_radomo: 'Sí — Reflector Deep Dish',
    peso_kg: 6.0,
    viento_operacional_kmh: 110.0,
    viento_supervivencia_kmh: 200.0,
    notas: '',
  });

  const notify = (type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    setTimeout(() => setStatusMessage(null), 5000);
  };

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

  // Abrir modal para Crear Radio
  const handleOpenNewRadio = () => {
    setEditingId(null);
    setRadioForm({
      fabricante: 'Mimosa Networks',
      modelo: '',
      frec_min_ghz: 5.15,
      frec_max_ghz: 6.425,
      tx_power_dbm: 24.0,
      ganancia_integrada_dbi: 0.0,
      throughput_gbps: 1.5,
      anchos_banda_str: '20, 40, 80, 160',
      mimo: '2x2',
      modulacion: '1024-QAM',
      sens_20: -94.0,
      sens_40: -91.0,
      sens_80: -88.0,
      sens_160: -85.0,
      notas: '',
    });
    setShowModal(true);
  };

  // Abrir modal para Editar Radio
  const handleOpenEditRadio = (r: Radio) => {
    setEditingId(r.id);
    const rx = r.sensibilidad_rx_dbm || {};
    setRadioForm({
      fabricante: r.fabricante || '',
      modelo: r.modelo || '',
      frec_min_ghz: r.frec_min_ghz ?? 5.15,
      frec_max_ghz: r.frec_max_ghz ?? 6.425,
      tx_power_dbm: r.tx_power_dbm ?? 24.0,
      ganancia_integrada_dbi: r.ganancia_integrada_dbi ?? 0.0,
      throughput_gbps: r.throughput_gbps ?? 1.5,
      anchos_banda_str: (r.anchos_banda_mhz || [20, 40, 80, 160]).join(', '),
      mimo: r.mimo || '2x2',
      modulacion: r.modulacion || '1024-QAM',
      sens_20: Number(rx['20'] ?? -94.0),
      sens_40: Number(rx['40'] ?? -91.0),
      sens_80: Number(rx['80'] ?? -88.0),
      sens_160: Number(rx['160'] ?? -85.0),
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
      ganancia_dbi: 30.0,
      ganancia_low_dbi: 28.5,
      ganancia_mid_dbi: 29.5,
      ganancia_high_dbi: 30.5,
      beamwidth_deg: 5.5,
      diametro_m: 0.6,
      frec_min_ghz: 4.9,
      frec_max_ghz: 6.425,
      polarizacion: 'Doble (V/H o +/-45°)',
      relacion_frente_espalda_db: 50.0,
      aislamiento_puertos_db: 30.0,
      vswr: '1.6:1',
      tipo_conector: 'N Hembra',
      blindaje_radomo: 'Sí — Reflector Deep Dish',
      peso_kg: 6.0,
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
      fabricante: a.fabricante || '',
      modelo: a.modelo || '',
      ganancia_dbi: a.ganancia_dbi ?? 30.0,
      ganancia_low_dbi: a.ganancia_low_dbi ?? a.ganancia_dbi ?? 30.0,
      ganancia_mid_dbi: a.ganancia_mid_dbi ?? a.ganancia_dbi ?? 30.0,
      ganancia_high_dbi: a.ganancia_high_dbi ?? a.ganancia_dbi ?? 30.0,
      beamwidth_deg: a.beamwidth_deg ?? 5.5,
      diametro_m: a.diametro_m ?? 0.6,
      frec_min_ghz: a.frec_min_ghz ?? 4.9,
      frec_max_ghz: a.frec_max_ghz ?? 6.425,
      polarizacion: a.polarizacion || 'Doble Polarización',
      relacion_frente_espalda_db: a.relacion_frente_espalda_db ?? 45.0,
      aislamiento_puertos_db: a.aislamiento_puertos_db ?? 30.0,
      vswr: a.vswr || '1.6:1',
      tipo_conector: a.tipo_conector || 'N Hembra',
      blindaje_radomo: a.blindaje_radomo || 'Sí',
      peso_kg: a.peso_kg ?? 6.0,
      viento_operacional_kmh: a.viento_operacional_kmh ?? 110.0,
      viento_supervivencia_kmh: a.viento_supervivencia_kmh ?? 200.0,
      notas: a.notas || '',
    });
    setShowModal(true);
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
          anchos_banda_mhz: bws.length > 0 ? bws : [20, 40, 80],
          mimo: radioForm.mimo.trim(),
          modulacion: radioForm.modulacion.trim(),
          sensibilidad_rx_dbm: {
            '20': Number(radioForm.sens_20),
            '40': Number(radioForm.sens_40),
            '80': Number(radioForm.sens_80),
            '160': Number(radioForm.sens_160),
          },
          notas: radioForm.notas.trim(),
        };

        if (editingId !== null) {
          await updateRadio(editingId, payload);
          notify('success', `Radio '${payload.modelo}' actualizado correctamente.`);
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
          notify('success', `Antena '${payload.modelo}' actualizada correctamente.`);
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
      setPdfPreviewItems(res.items || []);
      setPdfTextPreview(res.text_preview || '');
      setPdfFilename(res.filename || file.name);
      notify(
        'success',
        `PDF '${file.name}' analizado con pdfplumber: ${res.items?.length || 0} referencia(s) detectada(s). Revisa y confirma para guardar.`
      );
    } catch (err: any) {
      notify('error', err?.response?.data?.detail || 'No se pudo analizar el PDF.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  // Guardar referencias extraídas del PDF
  const handleConfirmPdfItems = async () => {
    if (pdfPreviewItems.length === 0) return;
    setBusy(true);
    let saved = 0;
    try {
      for (const item of pdfPreviewItems) {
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
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-2xl flex flex-col gap-5">
      {/* CABECERA DEL MÓDULO DE BIBLIOTECA E INGESTA MULTIFORMATO */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Database className="w-5 h-5 text-sky-400" />
            <span>Biblioteca RF e Ingesta Multiformato de Datasheets</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Analizador estructurado de tablas PDF (<code className="text-sky-300">pdfplumber</code>), carga masiva por lotes Excel/CSV (<code className="text-emerald-300">pandas/openpyxl</code>) y gestión manual de radios y antenas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Switch Radios vs Antenas */}
          <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setActiveTab('radios');
                setPdfPreviewItems([]);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                activeTab === 'radios'
                  ? 'bg-sky-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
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
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                activeTab === 'antennas'
                  ? 'bg-sky-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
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
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl text-xs font-medium cursor-pointer"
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
              ? 'bg-emerald-950/60 border-emerald-700 text-emerald-200'
              : 'bg-rose-950/60 border-rose-700 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3 TARJETAS DE INGESTA MULTIFORMATO: 1. PDF, 2. EXCEL/CSV, 3. FORMULARIO MANUAL */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. IMPORTADOR PDF (pdfplumber) */}
        <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sky-400 font-bold text-xs uppercase tracking-wider mb-1">
              <FileText className="w-4 h-4" />
              <span>1. Importador PDF (pdfplumber)</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Analizador estructurado de tablas para leer datasheets originales de fabricantes (Mimosa, Cambium, Ubiquiti, SAF, ALGcom).
            </p>
          </div>
          <label className="w-full py-2 px-3 bg-sky-600 hover:bg-sky-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow">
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
        <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-wider mb-1">
              <FileSpreadsheet className="w-4 h-4" />
              <span>2. Lote Masivo Excel / CSV</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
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
                className="py-1.5 px-2 bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-800/70 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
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
                className="py-1.5 px-2 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>Plantilla .CSV</span>
              </button>
            </div>
            <label className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow">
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
        <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider mb-1">
              <Sparkles className="w-4 h-4" />
              <span>3. Formulario Técnico Manual</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Agrega o edita manualmente cualquier parámetro técnico de radios (curva MCS, sensibilidad RX) o antenas (ganancia, blindaje, CPE).
            </p>
          </div>
          <button
            type="button"
            onClick={activeTab === 'radios' ? handleOpenNewRadio : handleOpenNewAntenna}
            className="w-full py-2 px-3 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow"
          >
            <Plus className="w-4 h-4" />
            <span>
              {activeTab === 'radios' ? 'Agregar Radio Manualmente' : 'Agregar Antena Manualmente'}
            </span>
          </button>
        </div>
      </div>

      {/* PANEL DE PREVISUALIZACIÓN Y EDICIÓN RÁPIDA DE PDF ANALIZADO */}
      {pdfPreviewItems.length > 0 && (
        <div className="bg-sky-950/30 border border-sky-700/70 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-sky-300 uppercase">
                🔍 Previsualización de Extracción PDF ({pdfFilename}) — {pdfPreviewItems.length} equipo(s)
              </h4>
              <p className="text-[11px] text-slate-400">
                Puedes ajustar cualquier valor detectado antes de confirmar su guardado en la base de datos.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPdfPreviewItems([])}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs cursor-pointer"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={handleConfirmPdfItems}
                disabled={busy}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold cursor-pointer shadow"
              >
                Guardar en Base de Datos ({pdfPreviewItems.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pdfPreviewItems.map((item, idx) => (
              <div
                key={idx}
                className="bg-slate-950 border border-slate-800 rounded-xl p-3 grid grid-cols-2 gap-2 text-xs"
              >
                <div>
                  <label className="text-[10px] text-slate-400 block">Fabricante</label>
                  <input
                    type="text"
                    value={item.fabricante || ''}
                    onChange={(e) => {
                      const copy = [...pdfPreviewItems];
                      copy[idx] = { ...copy[idx], fabricante: e.target.value };
                      setPdfPreviewItems(copy);
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block">Modelo</label>
                  <input
                    type="text"
                    value={item.modelo || ''}
                    onChange={(e) => {
                      const copy = [...pdfPreviewItems];
                      copy[idx] = { ...copy[idx], modelo: e.target.value };
                      setPdfPreviewItems(copy);
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 font-bold"
                  />
                </div>
                {activeTab === 'radios' ? (
                  <>
                    <div>
                      <label className="text-[10px] text-slate-400 block">Potencia TX (dBm)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={item.tx_power_dbm ?? 24}
                        onChange={(e) => {
                          const copy = [...pdfPreviewItems];
                          copy[idx] = { ...copy[idx], tx_power_dbm: parseFloat(e.target.value) };
                          setPdfPreviewItems(copy);
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block">Throughput (Gbps)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={item.throughput_gbps ?? 1.5}
                        onChange={(e) => {
                          const copy = [...pdfPreviewItems];
                          copy[idx] = { ...copy[idx], throughput_gbps: parseFloat(e.target.value) };
                          setPdfPreviewItems(copy);
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 font-mono"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="text-[10px] text-slate-400 block">Ganancia (dBi)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={item.ganancia_dbi ?? 30}
                        onChange={(e) => {
                          const copy = [...pdfPreviewItems];
                          copy[idx] = { ...copy[idx], ganancia_dbi: parseFloat(e.target.value) };
                          setPdfPreviewItems(copy);
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block">Beamwidth (°)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={item.beamwidth_deg ?? 5.5}
                        onChange={(e) => {
                          const copy = [...pdfPreviewItems];
                          copy[idx] = { ...copy[idx], beamwidth_deg: parseFloat(e.target.value) };
                          setPdfPreviewItems(copy);
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 font-mono"
                      />
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>

          {pdfTextPreview && (
            <details className="text-[11px] text-slate-400">
              <summary className="cursor-pointer hover:text-slate-200">
                Ver texto crudo extraído por pdfplumber
              </summary>
              <pre className="mt-2 p-2.5 bg-slate-950 rounded border border-slate-800 max-h-36 overflow-y-auto whitespace-pre-wrap font-mono text-[10px] text-slate-400">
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
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={`Buscar en ${activeTab === 'radios' ? 'radios' : 'antenas'} por marca o modelo...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <span className="text-xs text-slate-400 font-mono">
            Mostrando {activeTab === 'radios' ? filteredRadios.length : filteredAntennas.length} registro(s)
          </span>
        </div>

        <div className="border border-slate-800 rounded-xl overflow-x-auto bg-slate-950/60">
          {activeTab === 'radios' ? (
            <table className="w-full text-left text-xs text-slate-200 border-collapse">
              <thead className="bg-slate-950 text-[11px] text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Fabricante</th>
                  <th className="py-2.5 px-3">Modelo</th>
                  <th className="py-2.5 px-2 text-right">Banda (GHz)</th>
                  <th className="py-2.5 px-2 text-right">Potencia TX</th>
                  <th className="py-2.5 px-2 text-right">Throughput</th>
                  <th className="py-2.5 px-2">Canales (MHz)</th>
                  <th className="py-2.5 px-2">Modulación</th>
                  <th className="py-2.5 px-2">Sensibilidad RX (dBm)</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredRadios.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 text-slate-300 font-medium">{r.fabricante}</td>
                    <td className="py-2.5 px-3 font-bold text-sky-400 font-mono">{r.modelo}</td>
                    <td className="py-2.5 px-2 text-right font-mono">
                      {r.frec_min_ghz ?? '?'} – {r.frec_max_ghz ?? '?'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-amber-300">
                      {r.tx_power_dbm ?? 24} dBm
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-emerald-400">
                      {r.throughput_gbps ?? '?'} Gbps
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-300">
                      {(r.anchos_banda_mhz || []).join(', ')}
                    </td>
                    <td className="py-2.5 px-2 text-[11px] text-slate-300">
                      {r.modulacion || '1024-QAM'}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[10px] text-slate-400">
                      {r.sensibilidad_rx_dbm
                        ? Object.entries(r.sensibilidad_rx_dbm)
                            .map(([bw, s]) => `${bw}MHz:${s}`)
                            .join(' | ')
                        : 'Estándar'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditRadio(r)}
                          className="p-1.5 bg-slate-800 hover:bg-sky-900 text-sky-300 rounded-lg cursor-pointer transition-colors"
                          title="Editar radio"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id, r.modelo)}
                          className="p-1.5 bg-slate-800 hover:bg-rose-900 text-rose-300 rounded-lg cursor-pointer transition-colors"
                          title="Eliminar radio"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs text-slate-200 border-collapse">
              <thead className="bg-slate-950 text-[11px] text-slate-400 uppercase border-b border-slate-800">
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
              <tbody className="divide-y divide-slate-800/60">
                {filteredAntennas.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 text-slate-300 font-medium">{a.fabricante}</td>
                    <td className="py-2.5 px-3 font-bold text-emerald-400 font-mono">{a.modelo}</td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-amber-300">
                      {a.ganancia_dbi} dBi
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono">
                      {a.beamwidth_deg ? `${a.beamwidth_deg}°` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono">
                      {a.diametro_m ? `${a.diametro_m} m` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono">
                      {a.frec_min_ghz ?? '?'} – {a.frec_max_ghz ?? '?'}
                    </td>
                    <td className="py-2.5 px-2 text-[11px] text-slate-300">
                      {a.polarizacion || 'Doble'}
                    </td>
                    <td className="py-2.5 px-2 text-[11px] text-slate-400">
                      {a.blindaje_radomo || 'Estándar'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditAntenna(a)}
                          className="p-1.5 bg-slate-800 hover:bg-sky-900 text-sky-300 rounded-lg cursor-pointer transition-colors"
                          title="Editar antena"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(a.id, a.modelo)}
                          className="p-1.5 bg-slate-800 hover:bg-rose-900 text-rose-300 rounded-lg cursor-pointer transition-colors"
                          title="Eliminar antena"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* MODAL DE FORMULARIO MANUAL (AGREGAR / EDITAR RADIO O ANTENA) */}
      {showModal && (
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-slate-100 text-sm">
                {editingId !== null ? '✏️ Editar' : '➕ Registrar'}{' '}
                {activeTab === 'radios' ? 'Equipo de Radio' : 'Antena Directiva'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveManual} className="p-5 overflow-y-auto flex flex-col gap-4 text-xs">
              {activeTab === 'radios' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1">Fabricante *</label>
                    <input
                      required
                      type="text"
                      value={radioForm.fabricante}
                      onChange={(e) => setRadioForm({ ...radioForm, fabricante: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Modelo del Radio *</label>
                    <input
                      required
                      type="text"
                      value={radioForm.modelo}
                      onChange={(e) => setRadioForm({ ...radioForm, modelo: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Frecuencia Mín. (GHz)</label>
                    <input
                      type="number"
                      step="0.005"
                      value={radioForm.frec_min_ghz}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, frec_min_ghz: parseFloat(e.target.value) })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Frecuencia Máx. (GHz)</label>
                    <input
                      type="number"
                      step="0.005"
                      value={radioForm.frec_max_ghz}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, frec_max_ghz: parseFloat(e.target.value) })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Potencia TX Máx. (dBm)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={radioForm.tx_power_dbm}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, tx_power_dbm: parseFloat(e.target.value) })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Ganancia Integrada (dBi)</label>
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
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Throughput Máx. (Gbps)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={radioForm.throughput_gbps}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, throughput_gbps: parseFloat(e.target.value) })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Anchos de Canal (MHz, sep. por coma)</label>
                    <input
                      type="text"
                      value={radioForm.anchos_banda_str}
                      onChange={(e) =>
                        setRadioForm({ ...radioForm, anchos_banda_str: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Configuración MIMO</label>
                    <input
                      type="text"
                      value={radioForm.mimo}
                      onChange={(e) => setRadioForm({ ...radioForm, mimo: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Modulación Máxima</label>
                    <input
                      type="text"
                      value={radioForm.modulacion}
                      onChange={(e) => setRadioForm({ ...radioForm, modulacion: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                    />
                  </div>

                  {/* Matriz de Sensibilidad RX por Ancho de Canal */}
                  <div className="sm:col-span-2 bg-slate-950 p-3 rounded-xl border border-slate-800">
                    <span className="text-[11px] font-bold text-emerald-400 block mb-2">
                      Matriz de Sensibilidad Umbral RX (dBm) por Ancho de Canal
                    </span>
                    <div className="grid grid-cols-4 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-400 block">20 MHz</label>
                        <input
                          type="number"
                          step="0.5"
                          value={radioForm.sens_20}
                          onChange={(e) =>
                            setRadioForm({ ...radioForm, sens_20: parseFloat(e.target.value) })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block">40 MHz</label>
                        <input
                          type="number"
                          step="0.5"
                          value={radioForm.sens_40}
                          onChange={(e) =>
                            setRadioForm({ ...radioForm, sens_40: parseFloat(e.target.value) })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block">80 MHz</label>
                        <input
                          type="number"
                          step="0.5"
                          value={radioForm.sens_80}
                          onChange={(e) =>
                            setRadioForm({ ...radioForm, sens_80: parseFloat(e.target.value) })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block">160 MHz</label>
                        <input
                          type="number"
                          step="0.5"
                          value={radioForm.sens_160}
                          onChange={(e) =>
                            setRadioForm({ ...radioForm, sens_160: parseFloat(e.target.value) })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-slate-400 block mb-1">Notas Técnicas</label>
                    <input
                      type="text"
                      value={radioForm.notas}
                      onChange={(e) => setRadioForm({ ...radioForm, notas: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1">Fabricante *</label>
                    <input
                      required
                      type="text"
                      value={antennaForm.fabricante}
                      onChange={(e) =>
                        setAntennaForm({ ...antennaForm, fabricante: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-slate-400 block mb-1">Modelo de la Antena *</label>
                    <input
                      required
                      type="text"
                      value={antennaForm.modelo}
                      onChange={(e) => setAntennaForm({ ...antennaForm, modelo: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Ganancia Nominal (dBi) *</label>
                    <input
                      required
                      type="number"
                      step="0.1"
                      value={antennaForm.ganancia_dbi}
                      onChange={(e) =>
                        setAntennaForm({
                          ...antennaForm,
                          ganancia_dbi: parseFloat(e.target.value),
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-amber-300 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Beamwidth -3 dB (°)</label>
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
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Diámetro Plato (m)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={antennaForm.diametro_m}
                      onChange={(e) =>
                        setAntennaForm({ ...antennaForm, diametro_m: parseFloat(e.target.value) })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Frec. Mín (GHz)</label>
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
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Frec. Máx (GHz)</label>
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
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Frente/Espalda (dB)</label>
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
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Polarización</label>
                    <input
                      type="text"
                      value={antennaForm.polarizacion}
                      onChange={(e) =>
                        setAntennaForm({ ...antennaForm, polarizacion: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Conector RF</label>
                    <input
                      type="text"
                      value={antennaForm.tipo_conector}
                      onChange={(e) =>
                        setAntennaForm({ ...antennaForm, tipo_conector: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Blindaje / Radomo</label>
                    <input
                      type="text"
                      value={antennaForm.blindaje_radomo}
                      onChange={(e) =>
                        setAntennaForm({ ...antennaForm, blindaje_radomo: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="text-slate-400 block mb-1">Notas Técnicas</label>
                    <input
                      type="text"
                      value={antennaForm.notas}
                      onChange={(e) => setAntennaForm({ ...antennaForm, notas: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl font-bold cursor-pointer shadow"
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

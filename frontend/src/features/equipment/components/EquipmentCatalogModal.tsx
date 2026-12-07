import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Lock, Radio as RadioIcon, Search, SatelliteDish, X } from 'lucide-react';
import { Badge, Button, Input, Modal, Select } from '../../../components/ui';
import { useAuthStore } from '../../../store/useAuthStore';
import { RADIO_PERMISSIONS } from '../../../config/suiteConfig';
import { Antenna, Radio } from '../../../types';
import { resolveAntennaGainDbi } from '../../../utils/rfUtils';

export type EquipmentCatalogKind = 'radio' | 'antenna';

export interface EquipmentCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  kind: EquipmentCatalogKind;
  title: string;
  selectedId: number | null;
  radios: Radio[];
  antennas: Antenna[];
  freqGhz?: number;
  onSelect: (id: number) => void;
}

const ALL_BRANDS = '__ALL__';

// Modal interactivo de selección de radios o antenas con tabla comparativa, filtro por marca y buscador global.
export const EquipmentCatalogModal: React.FC<EquipmentCatalogModalProps> = ({
  isOpen,
  onClose,
  kind,
  title,
  selectedId,
  radios,
  antennas,
  freqGhz,
  onSelect,
}) => {
  const canManageCatalog = useAuthStore((s) =>
    s.hasPermission(RADIO_PERMISSIONS.CATALOG_MANAGE)
  );
  const [selectedBrand, setSelectedBrand] = useState<string>(ALL_BRANDS);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedBrand(ALL_BRANDS);
    setSearchQuery('');
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [isOpen, kind]);

  const brandOptions = useMemo(() => {
    const counts = new Map<string, number>();
    const sourceList = kind === 'radio' ? radios : antennas;
    for (const item of sourceList) {
      const brand = (item.fabricante || 'Genérico').trim() || 'Genérico';
      counts.set(brand, (counts.get(brand) ?? 0) + 1);
    }

    const sortedBrands = Array.from(counts.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], 'es')
    );

    return [
      { value: ALL_BRANDS, label: `Todas las marcas (${sourceList.length})` },
      ...sortedBrands.map(([brand, count]) => ({
        value: brand,
        label: `${brand} (${count})`,
      })),
    ];
  }, [kind, radios, antennas]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredRadios = useMemo(() => {
    if (kind !== 'radio') return [];
    return radios.filter((r) => {
      const brand = (r.fabricante || 'Genérico').trim() || 'Genérico';
      if (selectedBrand !== ALL_BRANDS && brand !== selectedBrand) {
        return false;
      }
      if (!normalizedQuery) return true;
      const haystack = [
        r.fabricante,
        r.modelo,
        r.modulacion,
        r.mimo,
        r.frec_min_ghz,
        r.frec_max_ghz,
        r.tx_power_dbm,
        r.throughput_gbps ? `${r.throughput_gbps} gbps` : '',
        r.anchos_banda_mhz?.join(' '),
        r.notas,
      ]
        .filter((v) => v !== null && v !== undefined && v !== '')
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [kind, radios, selectedBrand, normalizedQuery]);

  const filteredAntennas = useMemo(() => {
    if (kind !== 'antenna') return [];
    return antennas.filter((a) => {
      const brand = (a.fabricante || 'Genérico').trim() || 'Genérico';
      if (selectedBrand !== ALL_BRANDS && brand !== selectedBrand) {
        return false;
      }
      if (!normalizedQuery) return true;
      const haystack = [
        a.fabricante,
        a.modelo,
        `${a.ganancia_dbi} dbi`,
        a.diametro_m ? `${a.diametro_m}m` : '',
        a.polarizacion,
        a.frec_min_ghz,
        a.frec_max_ghz,
        a.tipo_conector,
        a.notas,
      ]
        .filter((v) => v !== null && v !== undefined && v !== '')
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [kind, antennas, selectedBrand, normalizedQuery]);

  const totalCount = kind === 'radio' ? radios.length : antennas.length;
  const visibleCount = kind === 'radio' ? filteredRadios.length : filteredAntennas.length;

  const handlePick = (id: number) => {
    onSelect(id);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-5xl"
      title={title}
      subtitle={`Catálogo RF · Mostrando ${visibleCount} de ${totalCount} ${
        kind === 'radio' ? 'radios' : 'antenas'
      }`}
      icon={
        <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-sky-400">
          {kind === 'radio' ? (
            <RadioIcon className="w-4 h-4" />
          ) : (
            <SatelliteDish className="w-4 h-4" />
          )}
        </div>
      }
      bodyClassName="p-4 sm:p-5 flex flex-col gap-3.5 bg-slate-100/50 dark:bg-slate-900 overflow-hidden"
    >
      {!canManageCatalog && (
        <div className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-200">
          <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            Modo solo lectura — Catálogo gestionado por administración. Puedes consultar y elegir
            equipos para tu simulación.
          </span>
        </div>
      )}

      {/* Barra de filtros: Fabricante/Marca + Buscador Global en tiempo real */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 shrink-0 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
        <Select
          containerClassName="sm:col-span-4"
          label="Filtrar por Fabricante / Marca"
          options={brandOptions}
          value={selectedBrand}
          onChange={(e) => setSelectedBrand(e.target.value)}
        />

        <Input
          ref={searchInputRef}
          containerClassName="sm:col-span-8"
          label="Buscador Global en Tiempo Real"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            kind === 'radio'
              ? 'Buscar por marca, modelo, frecuencia, modulación, MIMO o throughput...'
              : 'Buscar por marca, modelo, ganancia (dBi), diámetro, polarización o banda...'
          }
          leftElement={<Search className="w-4 h-4 text-slate-400" />}
          rightElement={
            searchQuery ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setSearchQuery('')}
                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                title="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            ) : undefined
          }
        />
      </div>

      {/* Tabla comparativa interactiva */}
      <div className="flex-1 min-h-0 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl overflow-y-auto overflow-x-auto max-h-[58vh] shadow-sm">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-300 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
            {kind === 'radio' ? (
              <tr>
                <th className="py-2.5 px-3">Marca</th>
                <th className="py-2.5 px-3">Modelo</th>
                <th className="py-2.5 px-2 text-center">Banda (GHz)</th>
                <th className="py-2.5 px-2 text-right">TX Máx</th>
                <th className="py-2.5 px-2">MIMO / Modulación</th>
                <th className="py-2.5 px-2">Capacidad / Canales</th>
                <th className="py-2.5 px-3 text-right">Selección</th>
              </tr>
            ) : (
              <tr>
                <th className="py-2.5 px-3">Marca</th>
                <th className="py-2.5 px-3">Modelo</th>
                <th className="py-2.5 px-2 text-right">Ganancia</th>
                <th className="py-2.5 px-2 text-center">Banda (GHz)</th>
                <th className="py-2.5 px-2 text-center">Diámetro / Haz</th>
                <th className="py-2.5 px-2">Polarización</th>
                <th className="py-2.5 px-3 text-right">Selección</th>
              </tr>
            )}
          </thead>

          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70 text-slate-700 dark:text-slate-200">
            {visibleCount === 0 && (
              <tr>
                <td colSpan={7} className="py-10 px-4 text-center text-slate-500 dark:text-slate-400">
                  No se encontraron equipos que coincidan con el filtro aplicado.
                </td>
              </tr>
            )}

            {kind === 'radio' &&
              filteredRadios.map((radio) => {
                const isSelected = radio.id === selectedId;
                return (
                  <tr
                    key={radio.id}
                    onClick={() => handlePick(radio.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/80 dark:bg-sky-950/45 font-medium'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/45'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {radio.fabricante}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 dark:text-slate-100">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold">{radio.modelo}</span>
                        {isSelected && (
                          <Badge variant="info" size="xs">
                            Activo
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap">
                      {radio.frec_min_ghz ?? '?'} – {radio.frec_max_ghz ?? '?'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold text-blue-700 dark:text-sky-400 whitespace-nowrap">
                      {radio.tx_power_dbm != null ? `+${radio.tx_power_dbm} dBm` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-[11px]">
                      {[radio.mimo, radio.modulacion].filter(Boolean).join(' • ') || '—'}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {radio.throughput_gbps ? `${radio.throughput_gbps} Gbps` : ''}
                      {radio.throughput_gbps && radio.anchos_banda_mhz?.length ? ' · ' : ''}
                      {radio.anchos_banda_mhz?.length ? `${radio.anchos_banda_mhz.join('/')} MHz` : ''}
                      {!radio.throughput_gbps && !radio.anchos_banda_mhz?.length ? '—' : ''}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <Button
                        type="button"
                        variant={isSelected ? 'primary' : 'secondary'}
                        size="xs"
                        leftIcon={isSelected ? <Check className="w-3 h-3" /> : undefined}
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePick(radio.id);
                        }}
                      >
                        {isSelected ? 'Seleccionado' : 'Elegir'}
                      </Button>
                    </td>
                  </tr>
                );
              })}

            {kind === 'antenna' &&
              filteredAntennas.map((antenna) => {
                const isSelected = antenna.id === selectedId;
                const gainDisplay =
                  freqGhz && freqGhz > 0
                    ? resolveAntennaGainDbi(antenna, freqGhz, antenna.ganancia_dbi)
                    : antenna.ganancia_dbi;
                const showOpGain =
                  freqGhz && Math.abs(gainDisplay - antenna.ganancia_dbi) >= 0.05;

                return (
                  <tr
                    key={antenna.id}
                    onClick={() => handlePick(antenna.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/80 dark:bg-sky-950/45 font-medium'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/45'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {antenna.fabricante}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 dark:text-slate-100">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold">{antenna.modelo}</span>
                        {isSelected && (
                          <Badge variant="info" size="xs">
                            Activo
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {antenna.ganancia_dbi.toFixed(1)} dBi
                      {showOpGain && (
                        <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                          @{freqGhz?.toFixed(2)}G: {gainDisplay.toFixed(1)} dBi
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap">
                      {antenna.frec_min_ghz ?? '?'} – {antenna.frec_max_ghz ?? '?'}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap">
                      {[
                        antenna.diametro_m ? `${antenna.diametro_m} m` : null,
                        antenna.beamwidth_deg ? `${antenna.beamwidth_deg}°` : null,
                      ]
                        .filter(Boolean)
                        .join(' / ') || '—'}
                    </td>
                    <td className="py-2.5 px-2 text-[11px]">
                      {antenna.polarizacion || 'Dual-Pol'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <Button
                        type="button"
                        variant={isSelected ? 'primary' : 'secondary'}
                        size="xs"
                        leftIcon={isSelected ? <Check className="w-3 h-3" /> : undefined}
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePick(antenna.id);
                        }}
                      >
                        {isSelected ? 'Seleccionada' : 'Elegir'}
                      </Button>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </Modal>
  );
};

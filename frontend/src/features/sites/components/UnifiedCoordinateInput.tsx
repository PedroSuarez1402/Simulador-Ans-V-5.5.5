import React, { useEffect, useState } from 'react';
import { Input } from '../../../components/ui';
import { formatCoordinatePair, parseCoordinatePair } from '../../../utils/coordinateParser';

interface UnifiedCoordinateInputProps {
  lat: number | null | undefined;
  lon: number | null | undefined;
  onApplyCoords: (lat: number | null, lon: number | null) => void;
  label?: string;
  placeholder?: string;
  containerClassName?: string;
  className?: string;
}

// Campo unificado de coordenadas "Lat, Lon" con soporte decimal, DMS y pegado inteligente
export const UnifiedCoordinateInput: React.FC<UnifiedCoordinateInputProps> = ({
  lat,
  lon,
  onApplyCoords,
  label = 'Coordenadas (Lat, Lon)',
  placeholder = 'Ej: 1.12758, -77.3135 o 5°46\'22"N, 72°52\'56"W',
  containerClassName = '',
  className = 'py-1',
}) => {
  const formattedStore = formatCoordinatePair(lat, lon);
  const [draft, setDraft] = useState(formattedStore);
  const [isFocused, setIsFocused] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!isFocused) {
      setDraft(formattedStore);
      setErrorMsg(undefined);
    }
  }, [formattedStore, isFocused]);

  const commitValue = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setErrorMsg(undefined);
      onApplyCoords(null, null);
      setDraft('');
      return;
    }

    try {
      const parsed = parseCoordinatePair(trimmed);
      setErrorMsg(undefined);
      onApplyCoords(parsed.lat, parsed.lon);
      setDraft(`${parsed.lat}, ${parsed.lon}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Formato inválido. Usa "lat, lon" o DMS.');
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedText = e.clipboardData?.getData('text') || '';
    if (!pastedText.trim()) return;

    try {
      const parsed = parseCoordinatePair(pastedText);
      e.preventDefault();
      setErrorMsg(undefined);
      onApplyCoords(parsed.lat, parsed.lon);
      setDraft(`${parsed.lat}, ${parsed.lon}`);
    } catch {
      // Si el texto pegado es parcial (ej. solo latitud), permitir pegado nativo para editar antes de confirmar
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitValue(draft);
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setDraft(formattedStore);
      setErrorMsg(undefined);
      e.currentTarget.blur();
    }
  };

  return (
    <Input
      type="text"
      mono
      label={label}
      value={draft}
      placeholder={placeholder}
      error={errorMsg}
      containerClassName={containerClassName}
      className={className}
      onFocus={() => setIsFocused(true)}
      onChange={(e) => {
        setDraft(e.target.value);
        if (errorMsg) setErrorMsg(undefined);
      }}
      onPaste={handlePaste}
      onBlur={() => {
        setIsFocused(false);
        if (draft !== formattedStore) {
          commitValue(draft);
        } else {
          setErrorMsg(undefined);
        }
      }}
      onKeyDown={handleKeyDown}
    />
  );
};

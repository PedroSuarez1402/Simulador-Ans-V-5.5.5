/**
 * Analizador automático de coordenadas geográficas
 * Soporta formatos:
 * - Decimal: 5.535280, -73.367780
 * - DMS Google Earth: 5°46'22.476"N, 72°52'56.856"W
 * - LinkPlanner / Espaciado: 5 46 22.48 N, 72 52 56.86 W
 */

export function parseCoordinate(coordStr: string): number {
  let text = String(coordStr || '').trim().toUpperCase();
  if (!text) throw new Error('Coordenada vacía');

  // Detectar hemisferio
  let hemisphere = '';
  const hemiMatch = text.match(/([NSEW])$/);
  if (hemiMatch) {
    hemisphere = hemiMatch[1];
    text = text.substring(0, hemiMatch.index).trim();
  } else {
    // A veces el hemisferio está al inicio (ej: N 5°46'...)
    const startHemi = text.match(/^([NSEW])\s*/);
    if (startHemi) {
      hemisphere = startHemi[1];
      text = text.substring(startHemi[0].length).trim();
    }
  }

  // Reemplazar símbolos °, ', ", segundos y dobles espacios
  const cleaned = text
    .replace(/[°º]/g, ' ')
    .replace(/['’´]/g, ' ')
    .replace(/["”]/g, ' ')
    .replace(/,/g, '.')
    .replace(/\s+/g, ' ')
    .trim();

  const parts = cleaned.split(' ').map((p) => parseFloat(p)).filter((n) => !isNaN(n));

  if (parts.length === 0) {
    throw new Error(`No se pudo interpretar el número en: "${coordStr}"`);
  }

  let decimal = 0;
  if (parts.length === 1) {
    // Formato decimal directo
    decimal = parts[0];
  } else if (parts.length === 2) {
    // Grados y Minutos decimales (DD MM.MMM')
    const deg = Math.abs(parts[0]);
    const min = parts[1];
    decimal = deg + min / 60.0;
    if (parts[0] < 0) decimal = -decimal;
  } else if (parts.length >= 3) {
    // Grados, Minutos y Segundos (DD MM SS.SSS)
    const deg = Math.abs(parts[0]);
    const min = parts[1];
    const sec = parts[2];
    decimal = deg + min / 60.0 + sec / 3600.0;
    if (parts[0] < 0) decimal = -decimal;
  }

  // Aplicar hemisferio
  if (hemisphere === 'S' || hemisphere === 'W') {
    decimal = -Math.abs(decimal);
  } else if (hemisphere === 'N' || hemisphere === 'E') {
    decimal = Math.abs(decimal);
  }

  return Number(decimal.toFixed(6));
}

export function formatCoordinatePair(
  lat: number | null | undefined,
  lon: number | null | undefined
): string {
  if (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    typeof lon === 'number' &&
    Number.isFinite(lon)
  ) {
    return `${lat}, ${lon}`;
  }
  return '';
}

export function parseCoordinatePair(rawText: string): { lat: number; lon: number } {
  const text = String(rawText || '').trim();
  if (!text) throw new Error('Por favor ingresa o pega un texto con coordenadas.');

  // Si tiene separador claro (; o coma entre números/hemisferios)
  let chunks: string[] = [];

  if (text.includes(';')) {
    chunks = text.split(';').map((s) => s.trim()).filter(Boolean);
  } else if (text.includes(',')) {
    // Verificar si es "lat, lon" simple o con hemisferio
    const commaParts = text.split(',').map((s) => s.trim()).filter(Boolean);
    if (commaParts.length === 2) {
      chunks = commaParts;
    }
  }

  // Si no se dividió por separadores comunes, buscar patrones DMS con hemisferios
  if (chunks.length < 2) {
    const dmsRegex = /([0-9°º'"’´”\s\.\-,]+[NSEW])/gi;
    const matches = text.match(dmsRegex);
    if (matches && matches.length >= 2) {
      chunks = [matches[0].trim(), matches[1].trim()];
    }
  }

  // Soporte para par decimal separado únicamente por espacios (ej. "1.12758 -77.3135")
  if (chunks.length < 2) {
    const spaceDecimalMatch = text.match(
      /^([+-]?\d+(?:[.,]\d+)?)\s+([+-]?\d+(?:[.,]\d+)?)$/
    );
    if (spaceDecimalMatch) {
      chunks = [spaceDecimalMatch[1].trim(), spaceDecimalMatch[2].trim()];
    }
  }

  // Fallback: separación por salto de línea o tabulación
  if (chunks.length < 2) {
    const spaceParts = text.split(/[\r\n\t]+/).map((s) => s.trim()).filter(Boolean);
    if (spaceParts.length >= 2) {
      chunks = spaceParts;
    }
  }

  if (chunks.length < 2) {
    throw new Error(
      'No se pudieron separar la Latitud y Longitud. Asegúrate de incluir ambas separadas por coma o hemisferio (ej: 5.53528, -73.36778 o 5°46\'22"N, 72°52\'56"W).'
    );
  }

  const lat = parseCoordinate(chunks[0]);
  const lon = parseCoordinate(chunks[1]);

  if (lat < -90 || lat > 90) {
    throw new Error(`Latitud fuera de rango (-90 a 90): ${lat}`);
  }
  if (lon < -180 || lon > 180) {
    throw new Error(`Longitud fuera de rango (-180 a 180): ${lon}`);
  }

  return { lat, lon };
}

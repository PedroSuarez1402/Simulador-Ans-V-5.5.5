/**
 * Utilidades para parsear y formatear coordenadas en formato decimal o sexagesimal (DMS)
 * copiado directamente desde Google Earth o GPS.
 */

export function parseSingleCoordinate(val: string): number {
  let text = String(val || '').trim().toUpperCase();
  text = text.replace(/°/g, ' ').replace(/'/g, ' ').replace(/"/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();

  let hemi = '';
  const hemiMatch = text.match(/([NSEW])$/);
  if (hemiMatch) {
    hemi = hemiMatch[1];
    text = text.substring(0, hemiMatch.index).trim();
  }

  const nums = text.match(/[-+]?\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) {
    throw new Error(`Coordenada no válida: ${val}`);
  }

  let result = 0;
  if (nums.length === 1) {
    result = parseFloat(nums[0]);
  } else {
    const deg = Math.abs(parseFloat(nums[0]));
    const min = nums.length > 1 ? parseFloat(nums[1]) : 0;
    const sec = nums.length > 2 ? parseFloat(nums[2]) : 0;
    result = deg + min / 60.0 + sec / 3600.0;
    if (parseFloat(nums[0]) < 0) {
      result *= -1;
    }
  }

  if (hemi === 'S' || hemi === 'W') {
    result = -Math.abs(result);
  } else if (hemi === 'N' || hemi === 'E') {
    result = Math.abs(result);
  }

  return result;
}

export function parseCoordinatePair(input: string): { lat: number; lon: number } {
  let text = String(input || '').trim().replace(/;/g, ',');

  // Caso 1: Decimal simple separado por coma "lat, lon"
  const clean = text.replace(/°/g, '').replace(/º/g, '');
  const parts = clean.split(',').map((p) => p.trim()).filter(Boolean);

  if (parts.length === 2) {
    try {
      const lat = parseSingleCoordinate(parts[0]);
      const lon = parseSingleCoordinate(parts[1]);
      if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
      }
    } catch {
      // Intentar con regex DMS
    }
  }

  // Caso 2: Google Earth DMS con hemisferio "5°46'22.476\"N, 72°52'56.856\"W"
  const dmsMatches = text.toUpperCase().match(/([^,]+?[NSEW])\s*(?:,|$)/g);
  if (dmsMatches && dmsMatches.length >= 2) {
    const lat = parseSingleCoordinate(dmsMatches[0]);
    const lon = parseSingleCoordinate(dmsMatches[1]);
    if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
    }
  }

  throw new Error("Formato no reconocido. Ingresa decimal (ej. 4.917140, -73.942130) o copia de Google Earth (ej. 5°46'22.476\"N, 72°52'56.856\"W)");
}

export function formatCoords(lat: number, lon: number): string {
  return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
}

import { CloudDesignPayload } from '../types/cloudProjectTypes';

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.keys(value as Record<string, unknown>)
      .sort()
      .forEach((k) => {
        const v = (value as Record<string, unknown>)[k];
        if (v !== undefined) out[k] = stableSortValue(v);
      });
    return out;
  }
  return value;
}

/** Genera una huella determinista de la configuración pura para detectar cambios sin guardar. */
export function computeDesignFingerprint(payload: CloudDesignPayload): string {
  return JSON.stringify(stableSortValue(payload));
}

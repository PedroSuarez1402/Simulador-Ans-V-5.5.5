import React from 'react';
import { MousePointer, Sparkles } from 'lucide-react';

// Aviso flotante temporal que confirma la ubicación de un nodo o un deshacer
export const MapToast: React.FC<{ message: string | null }> = ({ message }) => {
  if (!message) return null;
  return (
    <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[1500] bg-slate-900/95 text-white border border-blue-500/80 px-3.5 py-1.5 rounded-full shadow-xl backdrop-blur-md text-xs font-semibold flex items-center gap-2">
      <Sparkles className="w-3.5 h-3.5 text-sky-400" />
      <span>{message}</span>
    </div>
  );
};

// Pista inferior que explica cómo interactuar con el mapa según la topología
export const MapHint: React.FC<{ isPmp: boolean }> = ({ isPmp }) => (
  <div className="absolute bottom-2 left-2 z-[1000] bg-white/95 dark:bg-slate-950/85 backdrop-blur-sm px-2.5 py-1 rounded border border-gray-200 dark:border-slate-800 text-[10px] text-gray-700 dark:text-slate-400 flex items-center gap-1.5 pointer-events-none shadow-xs">
    <MousePointer className="w-3 h-3 text-amber-500 dark:text-amber-400" />
    <span>
      {isPmp ? (
        <>
          Haz clic en cualquier línea radial o pin CPE para inspeccionar su perfil, o{' '}
          <strong>arrastra</strong> los pines
        </>
      ) : (
        <>
          Clic con la <strong>rueda central</strong> para ubicar nodos en el mapa o{' '}
          <strong>arrastra</strong> los pines
        </>
      )}
    </span>
  </div>
);


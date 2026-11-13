import React from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui';

interface NodePopupContentProps {
  title: string;
  titleColor: string;
  subtitle: React.ReactNode;
  lat: number;
  lon: number;
  heightLabel: string;
  heightM: number;
  footnote?: string;
  children?: React.ReactNode;
  removeLabel?: string;
  onRemove?: () => void;
}

// Contenido común de los popups de nodos: coordenadas, altura y botón de eliminar
export const NodePopupContent: React.FC<NodePopupContentProps> = ({
  title,
  titleColor,
  subtitle,
  lat,
  lon,
  heightLabel,
  heightM,
  footnote,
  children,
  removeLabel,
  onRemove,
}) => (
  <div className="text-slate-900 text-xs p-1">
    <strong style={{ color: titleColor }} className="font-bold block text-sm">
      {title}
    </strong>
    <span className="text-[10px] text-slate-500 uppercase font-semibold block">{subtitle}</span>
    <div className="mt-1 font-mono text-[11px]">Lat: {lat.toFixed(6)}°</div>
    <div className="font-mono text-[11px]">Lon: {lon.toFixed(6)}°</div>
    <div className="text-[11px]">
      {heightLabel}: <strong>{heightM} m</strong>
    </div>
    {footnote && <div className="text-[10px] text-slate-500 italic mt-1">{footnote}</div>}
    {children}
    {onRemove && removeLabel && (
      <Button
        variant="danger"
        size="xs"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        leftIcon={<Trash2 className="w-3.5 h-3.5" />}
        title={removeLabel}
        className="mt-2 w-full"
      >
        {removeLabel}
      </Button>
    )}
  </div>
);


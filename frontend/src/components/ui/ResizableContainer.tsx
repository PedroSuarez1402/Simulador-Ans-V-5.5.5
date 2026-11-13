import React, { useRef, useCallback, useEffect } from 'react';

export interface ResizableContainerProps {
  children: React.ReactNode;
  defaultHeight?: number;
  minHeight?: number;
  maxHeight?: number;
  fillParent?: boolean;
  className?: string;
  handleClassName?: string;
  onResizeEnd?: (newHeight: number) => void;
}

/**
 * Contenedor redimensionable verticalmente de alto rendimiento (Átomo UI).
 *
 * Regla de Rendimiento Crítica: Modifica directamente el style.height del elemento
 * del DOM durante los eventos de arrastre (onMouseMove / onTouchMove) evitando
 * re-renders de React para no congelar lienzos pesados como Plotly (WebGL/SVG)
 * y mapas interactivos Leaflet.
 */
export const ResizableContainer: React.FC<ResizableContainerProps> = ({
  children,
  defaultHeight = 440,
  minHeight = 240,
  maxHeight = 950,
  fillParent = false,
  className = '',
  handleClassName = '',
  onResizeEnd,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const startYRef = useRef(0);
  const startHeightRef = useRef(0);
  const cleanupListenersRef = useRef<(() => void) | null>(null);

  // Limpieza defensiva en caso de desmontaje durante un arrastre
  useEffect(() => {
    return () => {
      if (cleanupListenersRef.current) {
        cleanupListenersRef.current();
      }
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, []);

  const handleDragStart = useCallback(
    (clientY: number) => {
      if (!containerRef.current) return;

      isDraggingRef.current = true;
      startYRef.current = clientY;
      startHeightRef.current = containerRef.current.getBoundingClientRect().height;

      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';

      const handleMove = (currentY: number) => {
        if (!isDraggingRef.current || !containerRef.current) return;
        const deltaY = currentY - startYRef.current;
        const targetHeight = Math.min(
          maxHeight,
          Math.max(minHeight, startHeightRef.current + deltaY)
        );
        // Manipulación directa del DOM para mantener 60 FPS sin disparar el ciclo de React
        containerRef.current.style.height = `${targetHeight}px`;
      };

      const handleEnd = () => {
        if (!isDraggingRef.current) return;
        isDraggingRef.current = false;

        document.body.style.cursor = '';
        document.body.style.userSelect = '';

        if (cleanupListenersRef.current) {
          cleanupListenersRef.current();
          cleanupListenersRef.current = null;
        }

        if (containerRef.current) {
          const finalHeight = Math.round(
            containerRef.current.getBoundingClientRect().height
          );
          onResizeEnd?.(finalHeight);
        }

        // Retardo / debounce para que librerías complejas (Plotly, Leaflet) adapten su proyección
        setTimeout(() => {
          window.dispatchEvent(new Event('resize'));
        }, 50);
      };

      // Controladores de eventos para Ratón
      const onMouseMove = (e: MouseEvent) => handleMove(e.clientY);
      const onMouseUp = () => handleEnd();

      // Controladores de eventos para Pantallas Táctiles
      const onTouchMove = (e: TouchEvent) => {
        if (e.touches.length === 1) {
          handleMove(e.touches[0].clientY);
        }
      };
      const onTouchEnd = () => handleEnd();

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      window.addEventListener('touchend', onTouchEnd);
      window.addEventListener('touchcancel', onTouchEnd);

      cleanupListenersRef.current = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', onTouchEnd);
        window.removeEventListener('touchcancel', onTouchEnd);
      };
    },
    [minHeight, maxHeight, onResizeEnd]
  );

  const onMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return; // Solo clic principal / izquierdo
      e.preventDefault();
      e.stopPropagation();
      handleDragStart(e.clientY);
    },
    [handleDragStart]
  );

  const onTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length !== 1) return;
      handleDragStart(e.touches[0].clientY);
    },
    [handleDragStart]
  );

  return (
    <div
      ref={containerRef}
      style={{ height: fillParent ? '100%' : `${defaultHeight}px` }}
      className={`relative flex flex-col ${className}`}
    >
      {/* Contenedor del contenido principal */}
      <div className="flex-1 min-h-0 w-full relative">
        {children}
      </div>

      {/* Handle de arrastre inferior (Resizer) */}
      {!fillParent && (
        <div
          onMouseDown={onMouseDown}
          onTouchStart={onTouchStart}
          className={`group relative w-full h-2.5 cursor-row-resize select-none flex items-center justify-center transition-colors bg-slate-100 hover:bg-blue-500/15 dark:bg-slate-900/90 dark:hover:bg-sky-500/20 border-t border-gray-200/80 dark:border-slate-800 shrink-0 ${handleClassName}`}
          title="Arrastra verticalmente para ajustar la altura"
          role="separator"
          aria-orientation="horizontal"
        >
          <div className="w-12 h-1 rounded-full bg-slate-300 dark:bg-slate-700 group-hover:bg-blue-600 dark:group-hover:bg-sky-400 group-active:bg-blue-700 dark:group-active:bg-sky-300 transition-colors pointer-events-none" />
        </div>
      )}
    </div>
  );
};

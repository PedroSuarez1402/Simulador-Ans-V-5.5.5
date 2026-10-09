import sys
from pathlib import Path

# Asegurar que backend/ tenga prioridad absoluta sobre la raíz para que app sea el paquete
_backend_dir = Path(__file__).resolve().parent.parent
_root_dir = _backend_dir.parent

if str(_root_dir) not in sys.path:
    sys.path.append(str(_root_dir))
if str(_backend_dir) in sys.path:
    sys.path.remove(str(_backend_dir))
sys.path.insert(0, str(_backend_dir))

import sys
import time
import webbrowser
import subprocess
from pathlib import Path
from urllib.request import urlopen
from urllib.error import URLError

BASE = Path(__file__).resolve().parent
APP = BASE / "app.py"
URL = "http://127.0.0.1:8501"

def fail(message):
    print("\nERROR: " + message)
    raise SystemExit(1)

# Detectar intérprete: 1) Python portable local o superior, 2) Entorno virtual .venv, 3) Intérprete actual
PORTABLE_PYTHON = BASE / "python" / "python.exe"
PARENT_PORTABLE_PYTHON = BASE.parent / "python" / "python.exe"
VENV_PYTHON = BASE / ".venv" / "Scripts" / "python.exe"

if PORTABLE_PYTHON.exists():
    PYTHON = PORTABLE_PYTHON
elif PARENT_PORTABLE_PYTHON.exists():
    PYTHON = PARENT_PORTABLE_PYTHON
elif VENV_PYTHON.exists():
    PYTHON = VENV_PYTHON
elif sys.executable:
    PYTHON = Path(sys.executable)
else:
    fail("No se encontro un interprete de Python valido.")

if not APP.exists():
    fail(f"No se encontro app.py: {APP}")

cmd = [
    str(PYTHON),
    "-m",
    "streamlit",
    "run",
    str(APP),
    "--server.headless=true",
    "--browser.gatherUsageStats=false",
    "--server.address=127.0.0.1",
    "--server.port=8501",
]

print("ANSLINKS PTP")
print("Python portable detectada.")
print("Iniciando servidor Streamlit...")
print("URL: " + URL)

try:
    process = subprocess.Popen(cmd, cwd=str(BASE))
except Exception as exc:
    fail(f"No se pudo ejecutar Streamlit: {exc}")

ready = False

for _ in range(60):
    if process.poll() is not None:
        fail(f"Streamlit se cerro durante el arranque. Codigo: {process.returncode}")

    try:
        with urlopen(URL, timeout=1) as response:
            if response.status < 500:
                ready = True
                break
    except (URLError, TimeoutError, OSError):
        pass

    time.sleep(0.5)

if not ready:
    process.terminate()
    fail("Streamlit no respondio en 30 segundos.")

print("Servidor listo. Abriendo navegador...")
webbrowser.open(URL, new=2)

print("ANSLINKS esta ejecutandose.")
print("No cierres esta ventana mientras uses la aplicacion.")

try:
    process.wait()
except KeyboardInterrupt:
    print("\nCerrando ANSLINKS...")
    process.terminate()

    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()

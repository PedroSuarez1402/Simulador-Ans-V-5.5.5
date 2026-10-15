ANSLINKS V5.9.9

Cambios principales:
1. El perfil de terreno se genera automáticamente al crear/cambiar de PTP y cuando se cambian coordenadas. Si el PTP ya tiene un perfil guardado y sus coordenadas no cambiaron, se reutiliza sin volver a consultar Google Elevation.
2. Nuevo botón “Extender desde B” para encadenar PTP: A-B -> B-C -> C-D. El extremo B del PTP actual pasa a ser el A del nuevo PTP, incluyendo radio y antena.
3. Un proyecto puede contener múltiples PTP y ahora existe una vista 3D consolidada con todos los PTP.
4. El parser de coordenadas acepta decimal y coordenadas copiadas directamente desde Google Earth en DMS.
5. La exportación KMZ de la pestaña 7 consolida TODOS los PTP del proyecto en un único KMZ, con carpetas independientes por PTP.
6. Se conserva la restauración de radios/antenas por identidad fabricante+modelo y los snapshots del proyecto.

Google Maps API Key:
Se puede colocar en data/google_maps_api_key.txt para que el perfil y el 3D funcionen automáticamente. La clave no está escrita dentro de app.py.

IMPORTANTE: la clave de Google es un secreto. Restringe la API Key en Google Cloud a las APIs necesarias (Elevation API y Map Tiles API/Photorealistic 3D Tiles) antes de distribuir el programa a terceros.

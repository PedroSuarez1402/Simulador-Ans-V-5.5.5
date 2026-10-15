INTEGRACION GOOGLE 3D VALIDADA

La prueba independiente confirmo que Google Photorealistic 3D Tiles carga correctamente con CesiumJS 1.136 usando:
Cesium.GoogleMaps.defaultApiKey = API_KEY
const tileset = await Cesium.createGooglePhotorealistic3DTileset({ key: API_KEY, onlyUsingWithGoogleGeocoder: true });

Esta misma ruta esta integrada en app.py.

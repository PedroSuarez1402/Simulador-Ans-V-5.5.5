import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

print('--- Test 1: Seed catalog ---')
res_seed = client.post('/api/v1/catalog/seed')
print('Seed response:', res_seed.status_code, res_seed.json())
assert res_seed.status_code == 200
assert res_seed.json()['status'] == 'ok'

print('\n--- Test 2: List Radios ---')
res_radios = client.get('/api/v1/radios/')
print(f"List radios count: {len(res_radios.json())}")
for r in res_radios.json():
    print(f"  - {r['fabricante']} {r['modelo']} ({r.get('frec_min_ghz')} - {r.get('frec_max_ghz')} GHz)")
assert res_radios.status_code == 200
assert len(res_radios.json()) >= 4

print('\n--- Test 3: Create Radio ---')
new_radio = {
    'fabricante': 'Ubiquiti',
    'modelo': 'airFiber 5XHD',
    'frec_min_ghz': 4.8,
    'frec_max_ghz': 6.2,
    'tx_power_dbm': 29.0,
    'ganancia_integrada_dbi': 0.0,
    'throughput_gbps': 1.0,
    'anchos_banda_mhz': [20, 40, 50, 100],
    'mimo': '2x2',
    'modulacion': '4096-QAM',
    'notas': 'Radio de alta eficiencia espectral'
}
res_create_radio = client.post('/api/v1/radios/', json=new_radio)
print('Create radio:', res_create_radio.status_code, res_create_radio.json()['modelo'], 'ID:', res_create_radio.json()['id'])
assert res_create_radio.status_code == 201
radio_id = res_create_radio.json()['id']

print('\n--- Test 4: Get Radio by ID ---')
res_get_radio = client.get(f'/api/v1/radios/{radio_id}')
assert res_get_radio.status_code == 200
assert res_get_radio.json()['modelo'] == 'airFiber 5XHD'
print('Get radio OK:', res_get_radio.json()['modelo'])

print('\n--- Test 5: Update Radio ---')
update_radio = {'tx_power_dbm': 30.5, 'notas': 'Potencia actualizada en campo'}
res_update_radio = client.put(f'/api/v1/radios/{radio_id}', json=update_radio)
assert res_update_radio.status_code == 200
assert res_update_radio.json()['tx_power_dbm'] == 30.5
print('Update radio OK, new tx_power:', res_update_radio.json()['tx_power_dbm'])

print('\n--- Test 6: Delete Radio ---')
res_delete_radio = client.delete(f'/api/v1/radios/{radio_id}')
assert res_delete_radio.status_code == 200
print('Delete radio OK:', res_delete_radio.json())

# Verify 404 after delete
res_get_deleted = client.get(f'/api/v1/radios/{radio_id}')
assert res_get_deleted.status_code == 404
print('Verified 404 on deleted radio.')

print('\n--- Test 7: List Antennas ---')
res_antennas = client.get('/api/v1/antennas/')
print(f"List antennas count: {len(res_antennas.json())}")
for a in res_antennas.json()[:3]:
    print(f"  - {a['fabricante']} {a['modelo']} ({a.get('ganancia_dbi')} dBi)")
assert res_antennas.status_code == 200
assert len(res_antennas.json()) >= 9

print('\n--- Test 8: Create Antenna ---')
new_ant = {
    'fabricante': 'Ubiquiti',
    'modelo': 'RocketDish 5G30-S45',
    'ganancia_dbi': 30.0,
    'beamwidth_deg': 5.8,
    'diametro_m': 0.65,
    'frec_min_ghz': 5.1,
    'frec_max_ghz': 5.8,
    'polarizacion': 'Dual-slant 45°'
}
res_create_ant = client.post('/api/v1/antennas/', json=new_ant)
print('Create antenna:', res_create_ant.status_code, res_create_ant.json()['modelo'], 'ID:', res_create_ant.json()['id'])
assert res_create_ant.status_code == 201
ant_id = res_create_ant.json()['id']

print('\n--- Test 9: Get Antenna by ID ---')
res_get_ant = client.get(f'/api/v1/antennas/{ant_id}')
assert res_get_ant.status_code == 200
assert res_get_ant.json()['modelo'] == 'RocketDish 5G30-S45'
print('Get antenna OK:', res_get_ant.json()['modelo'])

print('\n--- Test 10: Update Antenna ---')
update_ant = {'ganancia_dbi': 31.0}
res_update_ant = client.put(f'/api/v1/antennas/{ant_id}', json=update_ant)
assert res_update_ant.status_code == 200
assert res_update_ant.json()['ganancia_dbi'] == 31.0
print('Update antenna OK, new gain:', res_update_ant.json()['ganancia_dbi'])

print('\n--- Test 11: Delete Antenna ---')
res_delete_ant = client.delete(f'/api/v1/antennas/{ant_id}')
assert res_delete_ant.status_code == 200
print('Delete antenna OK:', res_delete_ant.json())

# Verify 404 after delete
res_get_deleted_ant = client.get(f'/api/v1/antennas/{ant_id}')
assert res_get_deleted_ant.status_code == 404
print('Verified 404 on deleted antenna.')

print('\n--- Test 12: Catalog Summary ---')
res_summary = client.get('/api/v1/catalog/summary')
assert res_summary.status_code == 200
print('Catalog summary:', res_summary.json())

print('\n>>> ALL CRUD TESTS PASSED 100% SUCCESSFULLY! <<<')

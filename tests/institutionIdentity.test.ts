import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_OFFICIAL_DIOCESE_NAME,
  DEFAULT_OFFICIAL_INSTITUTION_NAME,
  isUnitLabelAsInstitutionName,
  resolveOfficialDioceseName,
  resolveOfficialInstitutionName,
  sanitizeInstitutionSettings,
} from '../src/lib/institutionIdentity';

test('isUnitLabelAsInstitutionName detects unit/polo labels mistakenly stored as institution name', () => {
  assert.equal(isUnitLabelAsInstitutionName('Matriz - Itapegica'), true);
  assert.equal(isUnitLabelAsInstitutionName('MATRIZ - ITAPEGICA'), true);
  assert.equal(isUnitLabelAsInstitutionName('Sede / Matriz'), true);
  assert.equal(isUnitLabelAsInstitutionName('Filial - Centro'), true);
  assert.equal(isUnitLabelAsInstitutionName('Polo - Cumbica'), true);
  assert.equal(isUnitLabelAsInstitutionName(''), true);
  assert.equal(isUnitLabelAsInstitutionName('Unidade Norte', ['Unidade Norte']), true);

  assert.equal(isUnitLabelAsInstitutionName('Escola Diocesana de Ministérios'), false);
  assert.equal(isUnitLabelAsInstitutionName('Escola Teológica Diocesana'), false);
});

test('resolveOfficialInstitutionName always returns official institution name instead of unit label', () => {
  assert.equal(
    resolveOfficialInstitutionName({ name: 'Matriz - Itapegica' }),
    DEFAULT_OFFICIAL_INSTITUTION_NAME
  );
  assert.equal(
    resolveOfficialInstitutionName({ name: 'Escola Diocesana de Ministérios' }),
    'Escola Diocesana de Ministérios'
  );
  assert.equal(
    resolveOfficialInstitutionName({ name: 'Escola Diocesana de Teologia São Paulo' }),
    'Escola Diocesana de Teologia São Paulo'
  );
  assert.equal(
    resolveOfficialInstitutionName(null),
    DEFAULT_OFFICIAL_INSTITUTION_NAME
  );
});

test('sanitizeInstitutionSettings preserves other fields and heals corrupted unit name without extra keys', () => {
  const input = {
    id: '1',
    name: 'Matriz - Itapegica',
    subtitle: 'Pe. José Fernando de Brito',
    city_uf: 'Guarulhos/SP',
  };
  const sanitized = sanitizeInstitutionSettings(input);
  assert.equal(sanitized.name, DEFAULT_OFFICIAL_INSTITUTION_NAME);
  assert.equal(sanitized.subtitle, 'Pe. José Fernando de Brito');
  assert.equal(sanitized.city_uf, 'Guarulhos/SP');
  assert.deepEqual(Object.keys(sanitized).sort(), ['city_uf', 'id', 'name', 'subtitle']);
});

test('resolveOfficialDioceseName resolves diocese cleanly from diocese_name, city_uf, or fallback', () => {
  assert.equal(resolveOfficialDioceseName({ city_uf: 'Guarulhos - SP' }), 'DIOCESE DE GUARULHOS');
  assert.equal(resolveOfficialDioceseName({ city_uf: 'Guarulhos/SP' }), 'DIOCESE DE GUARULHOS');
  assert.equal(resolveOfficialDioceseName({ city: 'Diocese de Guarulhos' }), 'DIOCESE DE GUARULHOS');
  assert.equal(resolveOfficialDioceseName({ diocese_name: 'Mogi das Cruzes' }), 'DIOCESE DE MOGI DAS CRUZES');
  assert.equal(resolveOfficialDioceseName({ diocese_name: 'Diocese de São Miguel Paulista' }), 'DIOCESE DE SÃO MIGUEL PAULISTA');
  assert.equal(resolveOfficialDioceseName(null), DEFAULT_OFFICIAL_DIOCESE_NAME);
});

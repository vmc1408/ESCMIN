/**
 * Testes Unitários: Padronização de Matrícula (RA) no formato 000000/AAAA
 * Executado via tsx: npx tsx tests/registrationNumberNormalization.test.ts
 */

import {
  normalizeRegistrationNumber,
  formatRegistrationNumber,
  getRegistrationYear,
  registrationNumbersMatch,
  matchesStudentSearch,
  calculateStudentSearchRank
} from '../src/lib/utils';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ FALHA: ${message}`);
    process.exit(1);
  }
  console.log(`✅ SUCESSO: ${message}`);
}

console.log('--- TESTES DE PADRONIZAÇÃO DE RA (000000/AAAA) ---\n');

assert(normalizeRegistrationNumber('0025442026') === '002544/2026', 'Converte 10 dígitos contínuos para 002544/2026');
assert(normalizeRegistrationNumber('2536/2026') === '002536/2026', 'Preenche zeros à esquerda em 2536/2026 -> 002536/2026');
assert(normalizeRegistrationNumber('2536 / 2026') === '002536/2026', 'Remove espaços extras ao redor da barra');
assert(normalizeRegistrationNumber('002536/2026') === '002536/2026', 'Mantém formato canônico 002536/2026 inalterado');
assert(normalizeRegistrationNumber('2026002544') === '002544/2026', 'Converte formato invertido AAAA000000 -> 002544/2026');
assert(normalizeRegistrationNumber('25362026') === '002536/2026', 'Converte 8 dígitos sem zeros à esquerda -> 002536/2026');
assert(formatRegistrationNumber('0025442026') === '002544/2026', 'formatRegistrationNumber retorna 002544/2026');
assert(formatRegistrationNumber('') === '---', 'formatRegistrationNumber retorna fallback para vazio');

assert(getRegistrationYear('0025442026') === '2026', 'Extrai ano de 10 dígitos contínuos');
assert(getRegistrationYear('2536/2026') === '2026', 'Extrai ano de RA com barra');

assert(registrationNumbersMatch('002536/2026', '0025362026') === true, 'Reconhece igualdade entre com barra e sem barra');
assert(registrationNumbersMatch('002536/2026', '2536/2026') === true, 'Reconhece igualdade entre 002536/2026 e 2536/2026');
assert(registrationNumbersMatch('002536/2026', '002544/2026') === false, 'Distingue RAs diferentes');

const studentWithSlash = { name: 'Darciano Aparecido Martins', registration_number: '002536/2026' };
const studentLegacy = { name: 'Francis Aluno de Teste', registration_number: '0025442026' };

assert(matchesStudentSearch(studentWithSlash, '002536/2026') === true, 'Busca exata com barra');
assert(matchesStudentSearch(studentWithSlash, '2536/2026') === true, 'Busca sem zeros à esquerda com barra');
assert(matchesStudentSearch(studentWithSlash, '0025362026') === true, 'Busca sem barra encontra registro com barra');
assert(matchesStudentSearch(studentWithSlash, '2536') === true, 'Busca parcial pelo sequencial');
assert(matchesStudentSearch(studentLegacy, '002544/2026') === true, 'Busca com barra encontra registro legado sem barra');
assert(matchesStudentSearch(studentLegacy, '2544/2026') === true, 'Busca resumida com barra encontra registro legado');
assert(calculateStudentSearchRank(studentWithSlash, '0025362026') === 4, 'Ranking exato de RA sem barra == 4');
assert(calculateStudentSearchRank(studentLegacy, '002544/2026') === 4, 'Ranking exato de RA com barra em registro legado == 4');

console.log('\n🎉 TODOS OS TESTES DE PADRONIZAÇÃO PASSARAM!');

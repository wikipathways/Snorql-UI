/**
 * Tests for short names (dcterms:title) in the results table, and for what keeps the full IRI:
 * the link, its tooltip, the results filter and the CSV download.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const configCode = fs.readFileSync(path.join(__dirname, '../assets/js/config.js'), 'utf8');
const snorqlCode = fs.readFileSync(path.join(__dirname, '../assets/js/snorql.js'), 'utf8');

const DCTERMS = 'http://purl.org/dc/terms/';
const WP = 'http://vocabularies.wikipathways.org/wp#';
const GPML = 'http://vocabularies.wikipathways.org/gpml#';

function load(namespaces) {
  const jq = jest.fn(() => ({ on: jest.fn(), val: jest.fn(), length: 0 }));
  const sb = {
    window: { SNORQL_CONFIG: null },
    document: document,
    console: console,
    $: jq,
    jQuery: jq,
    alert: jest.fn(),
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    Mustache: { escape: (t) => t, render: (t) => t }
  };
  vm.createContext(sb);
  vm.runInContext(configCode, sb);
  if (namespaces) sb.window.SNORQL_CONFIG.namespaces = namespaces;
  vm.runInContext(snorqlCode, sb);
  return sb;
}

const uri = (value) => ({ type: 'uri', value });
const lit = (value) => ({ type: 'literal', value });

describe('toQName with the WikiPathways config', () => {
  const sb = load();

  test.each([
    [DCTERMS + 'title', 'dcterms:title'],
    ['http://purl.org/dc/elements/1.1/title', 'dc:title'],
    [WP + 'Pathway', 'wp:Pathway'],
    [GPML + 'Anchor', 'gpml:Anchor'],
    [WP + 'Curation:Reactome_Approved', 'cur:Reactome_Approved']
  ])('%s -> %s', (iri, name) => {
    expect(sb.toQName(iri)).toBe(name);
  });

  test('an IRI without a configured namespace has no short name', () => {
    expect(sb.toQName('https://identifiers.org/aop/12')).toBeNull();
  });

  test('the prefix itself is not mistaken for an IRI', () => {
    expect(sb.toQName('dcterms')).toBeNull();
  });
});

describe('toQName, matching and local names', () => {
  test.each([
    ['short namespace first', { wd: 'http://e.org/entity/', wds: 'http://e.org/entity/statement/' }],
    ['long namespace first', { wds: 'http://e.org/entity/statement/', wd: 'http://e.org/entity/' }]
  ])('the longest namespace wins, %s', (_, namespaces) => {
    const sb = load(namespaces);
    expect(sb.toQName('http://e.org/entity/statement/Q1-A')).toBe('wds:Q1-A');
    expect(sb.toQName('http://e.org/entity/Q1')).toBe('wd:Q1');
  });

  test.each([
    ['nothing left', ''],
    ['a hash', 'chebi#has_part'],
    ['a slash', 'a/b'],
    ['a query string', 'a?b=1'],
    ['a percent sign', 'a%20b'],
    ['a dot at the end', 'a.'],
    ['a hyphen at the start', '-a']
  ])('stays in full with %s', (_, rest) => {
    expect(load({ obo: 'http://purl.obolibrary.org/obo/' }).toQName('http://purl.obolibrary.org/obo/' + rest)).toBeNull();
  });

  test.each(['CHEBI_15377', '651', '50-00-0', 'v1.2', 'x'])('%s is a plain local name', (name) => {
    expect(load({ ex: 'http://e.org/' }).toQName('http://e.org/' + name)).toBe('ex:' + name);
  });

  test('a config without namespaces shows full IRIs', () => {
    const sb = load();
    sb.window.SNORQL_CONFIG.namespaces = undefined;
    expect(sb.toQName(DCTERMS + 'title')).toBeNull();
  });
});

describe('toQNameOrURI', () => {
  test('gives the short name, or the IRI in angle brackets', () => {
    const sb = load();
    expect(sb.toQNameOrURI('http://www.w3.org/2001/XMLSchema#date')).toBe('xsd:date');
    expect(sb.toQNameOrURI('http://e.org/x')).toBe('<http://e.org/x>');
  });
});

describe('the results table', () => {
  const json = () => ({
    head: { vars: ['p', 'o'] },
    results: {
      bindings: [
        { p: uri(WP + 'organismName'), o: lit('Homo sapiens') },
        { p: uri(DCTERMS + 'title'), o: lit('Apoptosis') },
        { p: uri('https://identifiers.org/aop/12'), o: lit('AOP') }
      ]
    }
  });

  test('a cell shows the short name; its link and tooltip have the full IRI', () => {
    const table = load().jsonToHTML(json());
    const links = Array.from(table.querySelectorAll('td .uri a'));
    expect(links.map((a) => a.textContent)).toEqual(['wp:organismName', 'dcterms:title', 'https://identifiers.org/aop/12']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([WP + 'organismName', DCTERMS + 'title', 'https://identifiers.org/aop/12']);
    expect(links.map((a) => a.title)).toEqual([WP + 'organismName', DCTERMS + 'title', 'https://identifiers.org/aop/12']);
  });

  test.each([
    ['the short name', 'dcterms:title', 1],
    ['the full IRI', DCTERMS + 'title', 1],
    ['part of the full IRI', 'purl.org/dc', 1],
    ['part of an IRI without a short name', 'identifiers.org', 1],
    ['two words, one from the IRI', 'vocabularies homo', 1],
    ['something absent', 'purl.org/pav', 0]
  ])('the filter finds %s', (_, term, count) => {
    const sb = load();
    expect(sb.filterResultRows(sb.jsonToHTML(json()), term)).toBe(count);
  });

  test('a word does not match across the short name and the IRI', () => {
    const sb = load();
    expect(sb.filterResultRows(sb.jsonToHTML(json()), 'dcterms:titlehttp')).toBe(0);
  });

  test('sorting follows the text on screen', () => {
    const sb = load();
    const table = sb.jsonToHTML(json());
    sb.sortResultTable(table, 0, false);
    expect(Array.from(table.tBodies[0].rows).map((r) => r.cells[0].textContent))
      .toEqual(['dcterms:title', 'https://identifiers.org/aop/12', 'wp:organismName']);
  });

  test('the CSV download has the full IRI', () => {
    let href = null;
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      href = this.getAttribute('href');
    });
    load().exportCSV(json(), 'x.csv');
    click.mockRestore();
    const csv = decodeURIComponent(href);
    expect(csv).toContain('"' + DCTERMS + 'title"');
    expect(csv).not.toContain('dcterms:');
  });
});

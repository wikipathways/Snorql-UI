/**
 * Tests for ASK queries: the response has a `boolean` instead of `head.vars` and `results`.
 * Same harness as results-filter.test.js (snorql.js against jsdom's real document).
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const configCode = fs.readFileSync(path.join(__dirname, '../assets/js/config.js'), 'utf8');
const snorqlCode = fs.readFileSync(path.join(__dirname, '../assets/js/snorql.js'), 'utf8');

let sb;
let button;

beforeEach(() => {
  document.body.innerHTML = '<div id="result"><span></span></div>';
  button = { prop: jest.fn(() => button), val: jest.fn(() => button), on: jest.fn(), length: 0 };
  const jq = jest.fn(() => button);
  sb = {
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
  vm.runInContext(snorqlCode, sb);
});

// What Virtuoso answers, plus the time sparql.js adds.
function ask(answer) {
  return { head: { link: [] }, boolean: answer, executionTime: 0.2 };
}

function csvOf(json) {
  let href = null;
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    href = this.getAttribute('href');
  });
  sb.exportCSV(json, 'x.csv');
  click.mockRestore();
  return decodeURIComponent(href.replace('data:text/csv;charset=utf8,', ''));
}

describe('displayResult with an ASK response', () => {
  test.each([true, false])('shows %s and the time, and replaces the spinner', (answer) => {
    sb.showQuerySpinner();
    sb.displayResult(ask(answer), 'SPARQL results');

    const result = document.getElementById('result');
    expect(result.querySelector('.ask-result').textContent).toBe(String(answer));
    expect(result.querySelector('h3').textContent).toBe('SPARQL results (in 0.2 seconds)');
    expect(result.querySelector('.query-spinner')).toBeNull();
    expect(result.querySelector('table')).toBeNull();
    expect(button.prop).toHaveBeenLastCalledWith('disabled', false);
  });

  test('a SELECT response still gets a table and a result count', () => {
    sb.displayResult({
      head: { vars: ['x'] },
      results: { bindings: [{ x: { type: 'literal', value: '1' } }] },
      executionTime: 0.1
    }, 'SPARQL results');
    const result = document.getElementById('result');
    expect(result.querySelector('h3').textContent).toBe('SPARQL results (1 results in 0.1 seconds)');
    expect(result.querySelectorAll('#queryresults tbody tr')).toHaveLength(1);
    expect(result.querySelector('.ask-result')).toBeNull();
  });

  test('a SELECT without rows still says so', () => {
    sb.displayResult({ head: { vars: ['x'] }, results: { bindings: [] }, executionTime: 0.1 }, 'SPARQL results');
    expect(document.querySelector('#result .empty').textContent).toBe('[no results]');
  });
});

describe('exportCSV with an ASK response', () => {
  test.each([true, false])('writes one column with %s', (answer) => {
    expect(csvOf(ask(answer))).toBe('"boolean"\n"' + answer + '"\n');
  });

  test('a SELECT response is written as before', () => {
    expect(csvOf({
      head: { vars: ['a', 'b'] },
      results: { bindings: [{ a: { type: 'uri', value: 'http://purl.org/dc/terms/title' } }] }
    })).toBe('"a","b"\n"http://purl.org/dc/terms/title",\n');
  });
});

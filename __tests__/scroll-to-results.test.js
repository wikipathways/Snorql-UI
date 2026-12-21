/**
 * Tests for bringing the results into view after a query, and for the footer that
 * follows the results instead of being fixed to the window.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

let sb;
let box;
let fullScreen;
let reducedMotion;

const rows = { head: { vars: ['x'] }, results: { bindings: [{ x: { type: 'literal', value: '1' } }] }, executionTime: 0.1 };

function place(top, bottom) {
  box.getBoundingClientRect = () => ({ top, bottom });
}

beforeEach(() => {
  document.body.innerHTML = '<div id="result"></div>';
  box = document.getElementById('result');
  box.scrollIntoView = jest.fn();
  place(801, 1351);
  fullScreen = false;
  reducedMotion = false;
  const el = { prop: jest.fn(() => el), val: jest.fn(() => el), on: jest.fn(), length: 0 };
  const jq = jest.fn(() => el);
  sb = {
    window: { SNORQL_CONFIG: null, innerHeight: 850, matchMedia: () => ({ matches: reducedMotion }) },
    document: document,
    console: console,
    $: jq,
    jQuery: jq,
    alert: jest.fn(),
    editor: { getOption: (name) => name === 'fullScreen' && fullScreen },
    LabelNames: { describeProblems: () => ({ message: 'Unknown name', hint: 'Did you mean x?' }) },
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    Mustache: { escape: (t) => t, render: (t) => t }
  };
  vm.createContext(sb);
  vm.runInContext(read('assets/js/config.js'), sb);
  vm.runInContext(read('assets/js/snorql.js'), sb);
});

describe('scrolling to the results', () => {
  test.each([
    ['rows', () => sb.displayResult(rows, 'SPARQL results')],
    ['an ASK answer', () => sb.displayResult({ head: {}, boolean: true, executionTime: 0.1 }, 'SPARQL results')],
    ['no rows', () => sb.displayResult({ head: { vars: ['x'] }, results: { bindings: [] } }, 'SPARQL results')],
    ['an error', () => sb.onFailure({ status: 400, responseText: 'Syntax error' })],
    ['a term-name warning', () => sb.showLabelNameProblems([{}])]
  ])('%s: scrolls once, with the content in place', (_, show) => {
    box.scrollIntoView.mockImplementation(() => expect(box.textContent).not.toBe(''));
    show();
    expect(box.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(box.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });

  test('the spinner does not scroll', () => {
    sb.showQuerySpinner();
    expect(box.scrollIntoView).not.toHaveBeenCalled();
  });

  test('a box that is completely on screen stays where it is', () => {
    place(100, 650);
    sb.displayResult(rows, 'SPARQL results');
    expect(box.scrollIntoView).not.toHaveBeenCalled();
  });

  test.each([['the bottom', 500, 1050], ['the top', -20, 530]])('scrolls when %s is cut off', (_, top, bottom) => {
    place(top, bottom);
    sb.displayResult(rows, 'SPARQL results');
    expect(box.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  test('no animation when the visitor asked for reduced motion', () => {
    reducedMotion = true;
    sb.displayResult(rows, 'SPARQL results');
    expect(box.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
  });
});

describe('a query run in fullscreen mode', () => {
  test('scrolls after leaving fullscreen, once', () => {
    fullScreen = true;
    sb.displayResult(rows, 'SPARQL results');
    expect(box.scrollIntoView).not.toHaveBeenCalled();
    fullScreen = false;
    sb.showFullscreenResult();
    sb.showFullscreenResult();
    expect(box.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  test('leaving fullscreen without having run a query does not scroll', () => {
    sb.showFullscreenResult();
    expect(box.scrollIntoView).not.toHaveBeenCalled();
  });
});

describe('footer', () => {
  test('is not fixed to the window, and fullscreen mode leaves it alone', () => {
    const page = new DOMParser().parseFromString(read('index.html'), 'text/html');
    expect(page.getElementById('footer').classList.contains('navbar-fixed-bottom')).toBe(false);
    expect(read('assets/js/script.js')).not.toMatch(/getElementById\("footer"\)/);
  });
});

/**
 * Tests for filtering the examples while typing. They run index.html's own markup with the
 * real jQuery, bootstrap-treeview, snorql.js and script.js, for both search fields.
 */

const fs = require('fs');
const path = require('path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const page = new DOMParser().parseFromString(read('index.html'), 'text/html');
page.querySelectorAll('script').forEach((s) => s.remove());

const TREE = [
  { text: 'Genes', nodes: [
    { text: 'Genes of a pathway', tags: ['WPQ036'], description: 'All gene products', searchText: 'keyword-x' },
    { text: 'Pathways of a gene', tags: ['WPQ037'] }
  ] },
  { text: 'Metabolites', nodes: [{ text: 'Metabolites per species', tags: ['WPQ040'] }] },
  { text: 'Loose example', tags: ['WPQ099'] }
];

let app;

beforeEach(() => {
  jest.useFakeTimers();
  document.body.innerHTML = page.body.innerHTML;
  const $ = require('../assets/js/jquery.min.js');
  $.fn.popover = jest.fn(function () { return this; });
  new Function('jQuery', 'window', 'document', read('assets/js/bootstrap-treeview.min.js'))($, window, document);
  // Run the ready handlers of script.js at once.
  $.fn.ready = function (fn) { fn.call(document, $); return this; };
  window.SNORQL_CONFIG = undefined;
  app = new Function('jQuery', '$', 'window', 'document', 'editor',
    read('assets/js/config.js') + read('assets/js/snorql.js') + read('assets/js/script.js') +
    '\nreturn { filterExamples, setTree: function (t) { _fullTreeData = t; } };'
  )($, $, window, document, { getDoc: () => ({ getValue: () => '', setValue: () => {} }), getOption: () => false });
});

afterEach(() => jest.useRealTimers());

const el = (id) => document.getElementById(id);
const items = (suffix) => Array.from(el('examples' + suffix).querySelectorAll('.list-group-item'))
  .map((li) => li.textContent.trim());
const ALL = ['Genes', 'Metabolites', 'Loose exampleWPQ099'];

function type(suffix, text) {
  el('input-search' + suffix).value = text;
  el('input-search' + suffix).dispatchEvent(new Event('input', { bubbles: true }));
}
function enter(suffix) {
  el('input-search' + suffix).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
}

describe.each([['the panel', ''], ['the window in fullscreen mode', '-fs']])('%s', (_, suffix) => {
  beforeEach(() => {
    app.setTree(JSON.parse(JSON.stringify(TREE)));
    app.filterExamples(suffix);
  });

  test('has no Search button, and starts with the full, closed tree', () => {
    expect(el('btn-search' + suffix)).toBeNull();
    expect(items(suffix)).toEqual(ALL);
    expect(el('btn-clear-search' + suffix).style.display).toBe('none');
  });

  test('filters shortly after typing and opens the folders with matches', () => {
    type(suffix, 'pathway');
    jest.advanceTimersByTime(149);
    expect(items(suffix)).toEqual(ALL);
    jest.advanceTimersByTime(1);
    expect(items(suffix)).toEqual(['Genes', 'Genes of a pathwayWPQ036', 'Pathways of a geneWPQ037']);
  });

  test('typing on restarts the delay', () => {
    type(suffix, 'gene');
    jest.advanceTimersByTime(100);
    type(suffix, 'genes of');
    jest.advanceTimersByTime(100);
    expect(items(suffix)).toEqual(ALL);
    jest.advanceTimersByTime(50);
    expect(items(suffix)).toEqual(['Genes', 'Genes of a pathwayWPQ036']);
  });

  test('Enter filters at once', () => {
    type(suffix, 'species');
    enter(suffix);
    expect(items(suffix)).toEqual(['Metabolites', 'Metabolites per speciesWPQ040']);
  });

  test.each([['the description', 'gene products'], ['the keywords', 'KEYWORD-X']])('also searches %s', (_what, text) => {
    type(suffix, text);
    enter(suffix);
    expect(items(suffix)).toEqual(['Genes', 'Genes of a pathwayWPQ036']);
  });

  test('a match outside a folder is shown', () => {
    type(suffix, 'loose');
    enter(suffix);
    expect(items(suffix)).toEqual(['Loose exampleWPQ099']);
  });

  test('the x clears the field, hides itself and restores the full tree', () => {
    type(suffix, 'species');
    enter(suffix);
    const clear = el('btn-clear-search' + suffix);
    expect(clear.style.display).not.toBe('none');
    clear.click();
    expect(el('input-search' + suffix).value).toBe('');
    expect(clear.style.display).toBe('none');
    expect(document.activeElement).toBe(el('input-search' + suffix));
    expect(items(suffix)).toEqual(ALL);
  });

  test.each([['nothing', ''], ['only spaces', '  ']])('a field with %s restores the full tree', (_what, text) => {
    type(suffix, 'species');
    enter(suffix);
    type(suffix, text);
    jest.advanceTimersByTime(150);
    expect(items(suffix)).toEqual(ALL);
  });

  test('says so when nothing matches, and recovers', () => {
    type(suffix, 'zzz');
    enter(suffix);
    expect(el('examples' + suffix).textContent).toBe('No examples match.');
    type(suffix, 'species');
    enter(suffix);
    expect(items(suffix)).toEqual(['Metabolites', 'Metabolites per speciesWPQ040']);
    type(suffix, '');
    enter(suffix);
    expect(items(suffix)).toEqual(ALL);
  });

  test('removes a description that is still on screen', () => {
    document.body.insertAdjacentHTML('beforeend', '<div class="popover">All gene products</div>');
    type(suffix, 'species');
    enter(suffix);
    expect(document.querySelector('.popover')).toBeNull();
  });

  test('leaves the other tree alone', () => {
    const other = suffix ? '' : '-fs';
    app.filterExamples(other);
    type(suffix, 'species');
    enter(suffix);
    expect(items(other)).toEqual(ALL);
  });
});

test('text typed before the list has loaded is applied when it arrives', () => {
  type('', 'species');
  jest.advanceTimersByTime(150);
  expect(items('')).toEqual([]);
  app.setTree(JSON.parse(JSON.stringify(TREE)));
  app.filterExamples('');
  expect(items('')).toEqual(['Metabolites', 'Metabolites per speciesWPQ040']);
});

/**
 * Tests for dataversion.js - the data release line under the endpoint box (#26).
 *
 * Same vm-sandbox harness as linkouts.test.js: the module runs against jsdom's real
 * document, and SPARQL.Service is replaced by a stub that records what it was asked
 * and lets each test answer the query.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'assets/js/dataversion.js'), 'utf8');

let DataVersion;
let mount;
let calls;

// Stub of SPARQL.Service: records the settings and keeps the callbacks so a test can
// answer (or fail) the query later.
function StubService(endpoint) {
  const call = { endpoint, headers: {}, method: null, output: null, query: null, cb: null };
  calls.push(call);
  this.setMethod = (m) => { call.method = m; };
  this.setRequestHeader = (h, v) => { call.headers[h] = v; };
  this.setOutput = (o) => { call.output = o; };
  this.query = (q, cb) => { call.query = q; call.cb = cb; };
}

function result(vars, row) {
  return { head: { vars }, results: { bindings: row ? [row] : [] } };
}

const config = (dv) => ({ dataVersion: dv });

beforeEach(() => {
  const sandbox = { document, URL, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  DataVersion = sandbox.DataVersion;
  document.body.innerHTML = '<div id="data-version" class="data-version"></div>';
  mount = document.getElementById('data-version');
  calls = [];
});

describe('readSettings', () => {
  test('off without a dataVersion block or with an empty query', () => {
    expect(DataVersion.readSettings({})).toBeNull();
    expect(DataVersion.readSettings(null)).toBeNull();
    expect(DataVersion.readSettings(config('SELECT'))).toBeNull();
    expect(DataVersion.readSettings(config({}))).toBeNull();
    expect(DataVersion.readSettings(config({ query: '   ' }))).toBeNull();
    expect(DataVersion.readSettings(config({ query: 42 }))).toBeNull();
  });

  test('defaults: first variable, "Data version" label, no link', () => {
    const s = DataVersion.readSettings(config({ query: 'SELECT ?v {}' }));
    expect(s.variable).toBeNull();
    expect(s.label).toBe('Data version');
    expect(s.urlVar).toBeNull();
  });

  test('an empty label is kept (value only)', () => {
    expect(DataVersion.readSettings(config({ query: 'SELECT ?v {}', label: '' })).label).toBe('');
  });
});

describe('pickVersion', () => {
  const s = (extra) => DataVersion.readSettings(config(Object.assign({ query: 'SELECT ?x {}' }, extra)));

  test('takes the named variable from the first row', () => {
    const r = result(['date', 'version'], {
      date: { type: 'literal', value: '2026-11-10' },
      version: { type: 'literal', value: '20261110' }
    });
    expect(DataVersion.pickVersion(r, s({ var: 'version' }))).toEqual({ value: '20261110', url: null });
  });

  test('without var it takes the first projected variable', () => {
    const r = result(['version'], { version: { type: 'literal', value: '2026.11.28' } });
    expect(DataVersion.pickVersion(r, s()).value).toBe('2026.11.28');
  });

  test('nothing to show: no rows, unbound variable, blank value, not a result', () => {
    expect(DataVersion.pickVersion(result(['version'], null), s())).toBeNull();
    expect(DataVersion.pickVersion(result(['version'], { other: { value: 'x' } }), s())).toBeNull();
    expect(DataVersion.pickVersion(result(['version'], { version: { value: '  ' } }), s())).toBeNull();
    expect(DataVersion.pickVersion(null, s())).toBeNull();
    expect(DataVersion.pickVersion({ boolean: true }, s())).toBeNull();
  });

  test('urlVar gives a link only for http(s)', () => {
    const row = (u) => result(['version', 'release'], {
      version: { type: 'literal', value: '20261110' },
      release: { type: 'uri', value: u }
    });
    const st = s({ var: 'version', urlVar: 'release' });
    expect(DataVersion.pickVersion(row('https://data.wikipathways.org/20261110/rdf/'), st).url)
      .toBe('https://data.wikipathways.org/20261110/rdf/');
    expect(DataVersion.pickVersion(row('javascript:alert(1)'), st).url).toBeNull();
    expect(DataVersion.pickVersion(row('data:text/html,<b>x</b>'), st).url).toBeNull();
    expect(DataVersion.pickVersion(row('urn:x:y'), st).url).toBeNull();
    // the value is still shown, just without a link
    expect(DataVersion.pickVersion(row('javascript:alert(1)'), st).value).toBe('20261110');
  });
});

describe('render', () => {
  const st = () => DataVersion.readSettings(config({ query: 'SELECT ?v {}' }));

  test('label and value as text', () => {
    DataVersion.render(mount, { value: '20261110', url: null }, st());
    expect(mount.textContent).toBe('Data version: 20261110');
    expect(mount.children.length).toBe(0);
  });

  test('HTML in the value stays text', () => {
    DataVersion.render(mount, { value: '<img src=x onerror=alert(1)>', url: null }, st());
    expect(mount.querySelector('img')).toBeNull();
    expect(mount.textContent).toBe('Data version: <img src=x onerror=alert(1)>');
  });

  test('a link opens in a new tab without an opener', () => {
    DataVersion.render(mount, { value: '20261110', url: 'https://data.wikipathways.org/20261110/rdf/' }, st());
    const a = mount.querySelector('a');
    expect(a.getAttribute('href')).toBe('https://data.wikipathways.org/20261110/rdf/');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a.textContent).toBe('20261110');
  });

  test('no label when label is ""', () => {
    const s = DataVersion.readSettings(config({ query: 'SELECT ?v {}', label: '' }));
    DataVersion.render(mount, { value: '2026.11.28', url: null }, s);
    expect(mount.textContent).toBe('2026.11.28');
  });

  test('null clears the line', () => {
    mount.textContent = 'old';
    DataVersion.render(mount, null, st());
    expect(mount.textContent).toBe('');
  });
});

describe('refresh', () => {
  const dv = { query: 'SELECT ?version {}', var: 'version' };
  const answer = (call, value) =>
    call.cb.success(result(['version'], { version: { type: 'literal', value } }));

  test('no request and an empty line when the feature is off', () => {
    mount.textContent = 'stale';
    DataVersion.refresh({}, 'https://example.org/sparql', mount, StubService);
    DataVersion.refresh(config({ query: '' }), 'https://example.org/sparql', mount, StubService);
    expect(calls.length).toBe(0);
    expect(mount.textContent).toBe('');
  });

  test('no request without an endpoint or a SPARQL service', () => {
    DataVersion.refresh(config(dv), '  ', mount, StubService);
    DataVersion.refresh(config(dv), 'https://example.org/sparql', mount, null);
    expect(calls.length).toBe(0);
  });

  test('queries the endpoint in the field with GET and JSON, then shows the value', () => {
    DataVersion.refresh(config(dv), ' https://example.org/sparql ', mount, StubService);
    expect(calls.length).toBe(1);
    expect(calls[0].endpoint).toBe('https://example.org/sparql');
    expect(calls[0].method).toBe('GET');
    expect(calls[0].output).toBe('json');
    expect(calls[0].headers.Accept).toBe('application/sparql-results+json');
    expect(calls[0].query).toBe('SELECT ?version {}');
    expect(mount.textContent).toBe('');
    answer(calls[0], '20261110');
    expect(mount.textContent).toBe('Data version: 20261110');
  });

  test('a failed query leaves the line empty and throws nothing', () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {});
    mount.textContent = 'stale';
    DataVersion.refresh(config(dv), 'https://example.org/sparql', mount, StubService);
    expect(() => calls[0].cb.failure({ status: 500 })).not.toThrow();
    expect(mount.textContent).toBe('');
    expect(debug).toHaveBeenCalledWith(expect.stringContaining('HTTP 500'));
    debug.mockRestore();
  });

  test('an unparseable response (null) leaves the line empty', () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {});
    DataVersion.refresh(config(dv), 'https://example.org/sparql', mount, StubService);
    calls[0].cb.success(null);
    expect(mount.textContent).toBe('');
    debug.mockRestore();
  });

  test('an answer for an older endpoint is dropped', () => {
    DataVersion.refresh(config(dv), 'https://old.example.org/sparql', mount, StubService);
    DataVersion.refresh(config(dv), 'https://new.example.org/sparql', mount, StubService);
    answer(calls[1], 'new');
    answer(calls[0], 'old');
    expect(mount.textContent).toBe('Data version: new');
  });

  test('a service that throws does not break the page', () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {});
    function Throwing() { throw new Error('boom'); }
    expect(() => DataVersion.refresh(config(dv), 'https://example.org/sparql', mount, Throwing)).not.toThrow();
    expect(mount.textContent).toBe('');
    debug.mockRestore();
  });
});

describe('wiring', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const snorql = fs.readFileSync(path.join(root, 'assets/js/snorql.js'), 'utf8');

  test('index.html has the mount under the endpoint field and loads the script after sparql.js and config.js', () => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const el = doc.getElementById('data-version');
    expect(el).not.toBeNull();
    expect(el.closest('form.navbar-form')).not.toBeNull();
    const srcs = Array.from(doc.querySelectorAll('script[src]')).map((s) => s.getAttribute('src'));
    const at = (name) => srcs.findIndex((s) => s.startsWith('assets/js/' + name + '?') || s === 'assets/js/' + name);
    expect(at('dataversion.js')).toBeGreaterThan(at('sparql.js'));
    expect(at('dataversion.js')).toBeGreaterThan(at('config.js'));
  });

  test('start() and changeEndpoint() refresh the line', () => {
    const body = (name) => {
      const i = snorql.indexOf('function ' + name + '(');
      return snorql.slice(i, snorql.indexOf('\n}\n', i));
    };
    expect(body('start')).toContain('refreshDataVersion()');
    expect(body('changeEndpoint')).toContain('refreshDataVersion()');
  });

  test('the browser hook reads the endpoint field and SPARQL.Service', () => {
    document.body.innerHTML =
      '<input id="endpoint" value="https://example.org/sparql"><div id="data-version"></div>';
    const sandbox = {
      document, URL, console,
      SPARQL: { Service: StubService },
      SNORQL_CONFIG: config({ query: 'SELECT ?version {}' })
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox);
    sandbox.window.refreshDataVersion();
    expect(calls.length).toBe(1);
    expect(calls[0].endpoint).toBe('https://example.org/sparql');
  });
});

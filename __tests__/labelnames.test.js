/**
 * Tests for labelnames.js - ontology terms written by name (AOPO:adverse_outcome_pathway)
 * and sent as their IDs (AOPO:0000062).
 *
 * Same vm-sandbox harness as dataversion.test.js: SPARQL.Service is a stub that records
 * the query and lets each test answer it.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'assets/js/labelnames.js'), 'utf8');

const NS = 'http://purl.obolibrary.org/obo/AOPO_';
const CONFIG = {
  labelPrefixes: {
    AOPO: {
      namespace: NS,
      idPattern: '^\\d{7}$',
      query: 'SELECT ?term ?label ?short WHERE { ?term rdfs:label ?label }'
    }
  }
};

const ROWS = [
  ['0000062', 'adverse outcome pathway'],
  ['0000105', 'key event'],
  ['0000107', 'key event relationship'],
  ['0100031', 'has key event'],
  ['0300010', 'WPHA/WNT endorsed'],
  ['0300040', 'adult, reproductively mature']
];

function result(rows) {
  return {
    head: { vars: ['term', 'label', 'short'] },
    results: {
      bindings: rows.map(([id, label, short]) => {
        const b = { term: { type: 'uri', value: NS + id }, label: { type: 'literal', value: label } };
        if (short) b.short = { type: 'literal', value: short };
        return b;
      })
    }
  };
}

let LN;
let sandbox;
let calls;

function StubService(endpoint) {
  const call = { endpoint, query: null, cb: null };
  calls.push(call);
  this.setMethod = () => {};
  this.setRequestHeader = () => {};
  this.setOutput = () => {};
  this.query = (q, cb) => { call.query = q; call.cb = cb; };
}

function fresh(config) {
  sandbox = { window: { SNORQL_CONFIG: config === undefined ? CONFIG : config }, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  LN = sandbox.LabelNames;
  calls = [];
}

function ready() {
  LN.load('https://example.org/sparql', StubService, sandbox.window.SNORQL_CONFIG);
  calls[calls.length - 1].cb.success(result(ROWS));
}

beforeEach(() => fresh());

describe('settings and names', () => {
  test('off without labelPrefixes, or with an entry lacking namespace or query', () => {
    expect(LN.readSettings({})).toBeNull();
    expect(LN.readSettings(null)).toBeNull();
    expect(LN.readSettings({ labelPrefixes: { AOPO: { namespace: NS } } })).toBeNull();
    expect(LN.readSettings({ labelPrefixes: { AOPO: { query: 'SELECT' } } })).toBeNull();
  });

  test('slug: lower case, other characters become one underscore', () => {
    expect(LN.slug('adverse outcome pathway')).toBe('adverse_outcome_pathway');
    expect(LN.slug('WPHA/WNT endorsed')).toBe('wpha_wnt_endorsed');
    expect(LN.slug('adult, reproductively mature')).toBe('adult_reproductively_mature');
    expect(LN.slug('Adverse-Outcome-Pathway')).toBe('adverse_outcome_pathway');
  });

  test('buildTable: a shared name is ambiguous, not silently one of the two', () => {
    const t = LN.buildTable(result([['0000001', 'high'], ['0000002', 'High']]), LN.readSettings(CONFIG).AOPO);
    expect(t.byName.high).toBeUndefined();
    expect(t.ambiguous.high).toEqual(['0000001', '0000002']);
  });

  test('buildTable: ?short wins as the shown name and also resolves', () => {
    const t = LN.buildTable(result([['0000062', 'adverse outcome pathway', 'AOP']]), LN.readSettings(CONFIG).AOPO);
    expect(t.byName.aop).toBe('0000062');
    expect(t.byName.adverse_outcome_pathway).toBe('0000062');
    expect(t.byId['0000062'].name).toBe('aop');
  });

  test('buildTable ignores terms outside the namespace', () => {
    const r = result(ROWS);
    r.results.bindings.push({ term: { value: 'http://example.org/other' }, label: { value: 'other' } });
    const t = LN.buildTable(r, LN.readSettings(CONFIG).AOPO);
    expect(t.byName.other).toBeUndefined();
  });
});

describe('rewrite', () => {
  beforeEach(ready);

  test('a name becomes the ID; an ID is left alone', () => {
    const out = LN.prepare('SELECT * WHERE { ?a a AOPO:adverse_outcome_pathway ; AOPO:0100031 ?ke }');
    expect(out.query).toBe('SELECT * WHERE { ?a a AOPO:0000062 ; AOPO:0100031 ?ke }');
    expect(out.problems).toEqual([]);
  });

  test('case, hyphens and a trailing dot or path', () => {
    const out = LN.prepare('{ ?a a AOPO:Adverse-Outcome-Pathway . ?a AOPO:has_key_event/AOPO:has_key_event ?x . ?k a AOPO:key_event.}');
    expect(out.query).toBe('{ ?a a AOPO:0000062 . ?a AOPO:0100031/AOPO:0100031 ?x . ?k a AOPO:0000105.}');
  });

  test('names in literals, IRIs and comments are left alone', () => {
    const q = 'SELECT * WHERE { # AOPO:no_such_name\n' +
      '  ?a ?p "AOPO:key_event" , \'AOPO:key_event\' , """AOPO:key_event""" .\n' +
      '  ?a ?q <http://example.org/AOPO:key_event> }';
    const out = LN.prepare(q);
    expect(out.query).toBe(q);
    expect(out.problems).toEqual([]);
  });

  test('a longer prefix ending in the same letters is not touched', () => {
    const out = LN.prepare('{ ?a myAOPO:key_event ?b . ?a x:AOPO:key_event ?c }');
    expect(out.query).toBe('{ ?a myAOPO:key_event ?b . ?a x:AOPO:key_event ?c }');
  });

  test('an unknown name is reported with suggestions and left in place', () => {
    const out = LN.prepare('{ ?a a AOPO:adverse_outcom_pathway . ?b a AOPO:adverse_outcom_pathway }');
    expect(out.query).toContain('AOPO:adverse_outcom_pathway');
    expect(out.problems).toHaveLength(1);
    expect(out.problems[0].kind).toBe('unknown');
    expect(out.problems[0].suggestions[0]).toBe('adverse_outcome_pathway');
    const text = LN.describeProblems(out.problems);
    expect(text.message).toMatch(/not sent/);
    expect(text.hint).toMatch(/Did you mean AOPO:adverse_outcome_pathway/);
  });

  test('a prefix the query declares with another namespace is not rewritten', () => {
    const q = 'PREFIX AOPO: <http://example.org/mine#>\nSELECT * WHERE { ?a a AOPO:key_event }';
    expect(LN.prepare(q)).toEqual({ query: q, problems: [] });
  });

  test('the same namespace declared inline is still rewritten', () => {
    const q = 'PREFIX AOPO: <' + NS + '>\nSELECT * WHERE { ?a a AOPO:key_event }';
    expect(LN.prepare(q).query).toBe('PREFIX AOPO: <' + NS + '>\nSELECT * WHERE { ?a a AOPO:0000105 }');
  });

  test('labels with punctuation resolve through their slug', () => {
    expect(LN.prepare('{ ?x ?p AOPO:wpha_wnt_endorsed, AOPO:adult_reproductively_mature }').query)
      .toBe('{ ?x ?p AOPO:0300010, AOPO:0300040 }');
  });
});

describe('feature off', () => {
  test('no labelPrefixes: the query comes back byte-identical, nothing is loaded', () => {
    fresh({});
    const q = 'SELECT * WHERE { ?a a AOPO:adverse_outcome_pathway }';
    LN.load('https://example.org/sparql', StubService, {});
    expect(calls).toHaveLength(0);
    expect(LN.prepare(q)).toEqual({ query: q, problems: [] });
    expect(LN.mustWait(q)).toBe(false);
  });
});

describe('loading', () => {
  test('a query with names waits while the list loads, then resolves', () => {
    LN.load('https://example.org/sparql', StubService, CONFIG);
    expect(calls[0].query).toMatch(/rdfs:label/);
    expect(LN.mustWait('{ ?a a AOPO:key_event }')).toBe(true);
    expect(LN.mustWait('{ ?a a AOPO:0000105 }')).toBe(false);
    let ran = false;
    LN.whenReady(() => { ran = true; });
    expect(ran).toBe(false);
    calls[0].cb.success(result(ROWS));
    expect(ran).toBe(true);
    expect(LN.prepare('{ ?a a AOPO:key_event }').query).toBe('{ ?a a AOPO:0000105 }');
  });

  test('a failed load reports the name as unavailable instead of sending it', () => {
    LN.load('https://example.org/sparql', StubService, CONFIG);
    calls[0].cb.failure({ status: 500 });
    expect(LN.status()).toBe('failed');
    const out = LN.prepare('{ ?a a AOPO:key_event }');
    expect(out.problems[0].kind).toBe('unavailable');
  });

  test('an answer from the previous endpoint is dropped', () => {
    LN.load('https://old.example.org/sparql', StubService, CONFIG);
    LN.load('https://new.example.org/sparql', StubService, CONFIG);
    calls[0].cb.success(result([['0000105', 'something else']]));
    expect(LN.status()).toBe('loading');
    calls[1].cb.success(result(ROWS));
    expect(LN.prepare('{ ?a a AOPO:key_event }').query).toBe('{ ?a a AOPO:0000105 }');
  });
});

describe('editor help', () => {
  beforeEach(ready);

  test('lookupAt: label for an ID, ID for a name, null elsewhere', () => {
    const line = '?a a AOPO:0000062 ; AOPO:has_key_event ?ke ; AOPO:nope ?x';
    expect(LN.lookupAt(line, 8)).toMatchObject({ id: '0000062', label: 'adverse outcome pathway' });
    expect(LN.lookupAt(line, 25)).toMatchObject({ id: '0100031', label: 'has key event' });
    expect(LN.lookupAt(line, 48)).toMatchObject({ id: null, local: 'nope' });
    expect(LN.lookupAt(line, 1)).toBeNull();
  });

  test('completions after "AOPO:" list names, those starting with the typed text first', () => {
    const c = LN.completions('?a a AOPO:key');
    expect(c.prefix).toBe('AOPO');
    expect(c.from).toBe('?a a AOPO:'.length);
    expect(c.list.map((x) => x.text)).toEqual(['key_event', 'key_event_relationship', 'has_key_event']);
    expect(LN.completions('?a a dc:ti')).toBeNull();
    expect(LN.completions('?a a myAOPO:ke')).toBeNull();
  });
});

describe('snorql.js sends the IDs', () => {
  const snorqlCode = fs.readFileSync(path.join(root, 'assets/js/snorql.js'), 'utf8');
  const configCode = fs.readFileSync(path.join(root, 'assets/js/config.js'), 'utf8');

  function engine(labelPrefixes) {
    const sb = {
      window: {},
      document: {
        createElement: () => ({ appendChild: () => {}, setAttribute: () => {}, addEventListener: () => {} }),
        createTextNode: (t) => ({ _text: String(t) }),
        getElementById: () => null,
        getElementsByTagName: () => []
      },
      jQuery: () => ({ on: () => {}, off: () => {}, html: () => {}, text: () => {}, append: () => {}, after: () => {}, prop: () => ({ val: () => {} }), length: 0 }),
      console,
      setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {}
    };
    sb.$ = sb.jQuery;
    vm.createContext(sb);
    vm.runInContext(configCode, sb);
    if (labelPrefixes) sb.window.SNORQL_CONFIG.labelPrefixes = labelPrefixes;
    vm.runInContext(code, sb);
    vm.runInContext(snorqlCode, sb);
    return sb;
  }

  test('prepareQueryForSend rewrites names when configured', () => {
    const sb = engine(CONFIG.labelPrefixes);
    sb.LabelNames.load('https://example.org/sparql', StubService, sb.window.SNORQL_CONFIG);
    calls[calls.length - 1].cb.success(result(ROWS));
    const out = vm.runInContext('prepareQueryForSend("SELECT * WHERE { ?a a AOPO:adverse_outcome_pathway }")', sb);
    expect(out).toMatch(/\?a a AOPO:0000062 }$/);
  });

  test('without labelPrefixes prepareQueryForSend is unchanged', () => {
    const sb = engine(null);
    const out = vm.runInContext('prepareQueryForSend("SELECT * WHERE { ?a a AOPO:adverse_outcome_pathway }")', sb);
    expect(out).toBe('SELECT * WHERE { ?a a AOPO:adverse_outcome_pathway }');
  });

  test('doQuery does not send a query with an unknown name', () => {
    const sb = engine(CONFIG.labelPrefixes);
    sb.LabelNames.load('https://example.org/sparql', StubService, sb.window.SNORQL_CONFIG);
    calls[calls.length - 1].cb.success(result(ROWS));
    const sent = [];
    sb.SPARQL = { Service: function () { this.setMethod = () => {}; this.setRequestHeader = () => {}; this.setOutput = () => {}; this.addDefaultGraph = () => {}; this.query = (q) => sent.push(q); } };
    const shown = [];
    sb.setResult = (node) => shown.push(node);
    vm.runInContext('doQuery("https://example.org/sparql", "SELECT * WHERE { ?a a AOPO:adverse_outcom_pathway }", function(){})', sb);
    expect(sent).toHaveLength(0);
    expect(shown).toHaveLength(1);
    vm.runInContext('doQuery("https://example.org/sparql", "SELECT * WHERE { ?a a AOPO:adverse_outcome_pathway }", function(){})', sb);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/AOPO:0000062/);
  });
});

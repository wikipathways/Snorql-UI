/**
 * labelnames.js - write ontology terms by name instead of by numeric ID.
 *
 * Ontologies such as the OBO ones give their terms opaque IDs (AOPO:0000062). With this
 * feature a query may say AOPO:adverse_outcome_pathway instead; the editor replaces the
 * name with the ID just before the query is sent. The query in the editor and in links
 * keeps what was typed. Nothing changes on the endpoint, so a name only works here:
 * copied out of the editor, a name would be a valid but non-existent IRI and match nothing.
 *
 * Configured with window.SNORQL_CONFIG.labelPrefixes, one entry per prefix:
 *   labelPrefixes: {
 *     AOPO: {
 *       namespace: "http://purl.obolibrary.org/obo/AOPO_",
 *       idPattern: "^\\d{7}$",   // local names that are IDs already; they are left alone
 *       query: "SELECT ?term ?label ?short WHERE { ... }"
 *     }
 *   }
 * The query runs against the endpoint in the endpoint field. It must bind ?term (an IRI
 * in the namespace) and ?label, and may bind ?short (a curated short name such as
 * oboInOwl:shorthand, which wins over the label). A name is the label in lower case with
 * every run of other characters turned into "_": "adverse outcome pathway" becomes
 * adverse_outcome_pathway. Typing it in another case, or with "-", works too.
 *
 * A name the list does not have stops the query with a message and suggestions, so a typo
 * does not come back as an empty result. Names inside string literals, <IRIs> and
 * comments are left alone, and so is a prefix the query declares itself with a different
 * namespace.
 *
 * Absent or empty labelPrefixes: the feature is off and queries are sent unchanged.
 */
(function () {
    'use strict';

    var NAME_CHARS = 'A-Za-z0-9_-';

    // { PREFIX: { prefix, namespace, idPattern, query } }, or null when off.
    function readSettings(config) {
        var lp = config && config.labelPrefixes;
        if (!lp || typeof lp !== 'object') return null;
        var out = {};
        var any = false;
        Object.keys(lp).forEach(function (prefix) {
            var s = lp[prefix];
            if (!/^[A-Za-z][\w-]*$/.test(prefix)) return;
            if (!s || typeof s.namespace !== 'string' || s.namespace === '') return;
            if (typeof s.query !== 'string' || s.query.trim() === '') return;
            var idPattern = null;
            if (typeof s.idPattern === 'string' && s.idPattern !== '') {
                try { idPattern = new RegExp(s.idPattern); } catch (e) { idPattern = null; }
            }
            out[prefix] = { prefix: prefix, namespace: s.namespace, idPattern: idPattern, query: s.query };
            any = true;
        });
        return any ? out : null;
    }

    function slug(text) {
        return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    }

    // Lookup tables for one prefix from SPARQL JSON results:
    // byName { name: id }, byId { id: { label, name } }, ambiguous { name: [ids] }.
    function buildTable(result, settings) {
        var table = { byName: {}, byId: {}, ambiguous: {} };
        var rows = result && result.results && result.results.bindings;
        if (!Array.isArray(rows)) return table;
        var ns = settings.namespace;
        function add(name, id) {
            if (!name) return;
            var have = table.byName[name];
            if (have === undefined) { table.byName[name] = id; return; }
            if (have === id) return;
            table.ambiguous[name] = (table.ambiguous[name] || [have]).concat([id]);
        }
        rows.forEach(function (row) {
            var term = row.term && row.term.value;
            if (typeof term !== 'string' || term.indexOf(ns) !== 0) return;
            var id = term.slice(ns.length);
            if (!id) return;
            var label = row.label && typeof row.label.value === 'string' ? row.label.value : '';
            var short = row.short && typeof row.short.value === 'string' ? slug(row.short.value) : '';
            var name = short || slug(label);
            if (!table.byId[id]) table.byId[id] = { label: label, name: name };
            add(short, id);
            add(slug(label), id);
        });
        Object.keys(table.ambiguous).forEach(function (name) { delete table.byName[name]; });
        return table;
    }

    // The query with string literals, <IRIs> and # comments blanked out (same length,
    // newlines kept), so offsets in the result point into the original query.
    function maskQuery(query) {
        var blank = function (s) { return s.replace(/[^\n]/g, ' '); };
        var out = '';
        var i = 0;
        var n = query.length;
        while (i < n) {
            var c = query[i];
            if (query.substr(i, 3) === '"""' || query.substr(i, 3) === "'''") {
                var q3 = query.substr(i, 3);
                var end3 = query.indexOf(q3, i + 3);
                end3 = end3 === -1 ? n : end3 + 3;
                out += blank(query.slice(i, end3));
                i = end3;
            } else if (c === '"' || c === "'") {
                var j = i + 1;
                while (j < n && query[j] !== c && query[j] !== '\n') j += (query[j] === '\\' ? 2 : 1);
                j = Math.min(j + 1, n);
                out += blank(query.slice(i, j));
                i = j;
            } else if (c === '<') {
                var m = /^<[^<>"{}|^`\\\s]*>/.exec(query.slice(i));
                if (m) { out += blank(m[0]); i += m[0].length; } else { out += c; i++; }
            } else if (c === '#') {
                var nl = query.indexOf('\n', i);
                nl = nl === -1 ? n : nl;
                out += blank(query.slice(i, nl));
                i = nl;
            } else {
                out += c;
                i++;
            }
        }
        return out;
    }

    // Prefixes the query declares itself: { prefix: namespace }.
    function declaredPrefixes(masked, query) {
        var out = {};
        // The IRI is blanked in `masked`, so it is read from `query` at the same offset.
        var re = /(^|[^\w])PREFIX\s+([A-Za-z][\w-]*)?:/gi;
        var m;
        while ((m = re.exec(masked)) !== null) {
            var iri = /^\s*<([^<>"{}|^`\\\s]*)>/.exec(query.slice(m.index + m[0].length));
            if (iri) out[m[2] || ''] = iri[1];
        }
        return out;
    }

    // Every PREFIX:name in the query that is a name, not an ID:
    // [{ prefix, local, start, end }], in order. Only prefixes in `settings`, and not
    // those the query declares with a different namespace.
    function findNames(query, settings) {
        var found = [];
        if (!settings || typeof query !== 'string' || query === '') return found;
        var masked = maskQuery(query);
        var declared = declaredPrefixes(masked, query);
        Object.keys(settings).forEach(function (prefix) {
            var s = settings[prefix];
            if (declared[prefix] !== undefined && declared[prefix] !== s.namespace) return;
            var esc = prefix;  // readSettings allows only letters, digits, _ and -: nothing to escape
            var re = new RegExp('(^|[^A-Za-z0-9_:.-])(' + esc + '):([' + NAME_CHARS + ']+)', 'g');
            var m;
            while ((m = re.exec(masked)) !== null) {
                var local = m[3];
                var start = m.index + m[1].length;
                if (s.idPattern && s.idPattern.test(local)) continue;
                found.push({ prefix: prefix, local: local, start: start, end: start + prefix.length + 1 + local.length });
            }
        });
        found.sort(function (a, b) { return a.start - b.start; });
        return found;
    }

    function editDistance(a, b) {
        var prev = [];
        var cur;
        for (var j = 0; j <= b.length; j++) prev[j] = j;
        for (var i = 1; i <= a.length; i++) {
            cur = [i];
            for (var k = 1; k <= b.length; k++) {
                cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
            }
            prev = cur;
        }
        return prev[b.length];
    }

    // Up to three known names close to `name`: those containing it first, then by edit distance.
    function suggest(name, table) {
        var names = Object.keys(table.byName);
        var scored = names.map(function (n) {
            var d = editDistance(name, n);
            if (n.indexOf(name) !== -1 || name.indexOf(n) !== -1) d = Math.min(d, 1);
            return { n: n, d: d };
        }).filter(function (x) { return x.d <= Math.max(3, Math.floor(name.length / 3)); });
        scored.sort(function (a, b) { return a.d - b.d || (a.n < b.n ? -1 : 1); });
        return scored.slice(0, 3).map(function (x) { return x.n; });
    }

    // Replace the names in `query` with IDs from `tables` ({ prefix: table }).
    // Returns { query, problems }, where problems are
    // { prefix, name, kind: 'unknown' | 'ambiguous' | 'unavailable', suggestions, ids }.
    // A name with a problem is left as it is.
    function rewrite(query, settings, tables) {
        var found = findNames(query, settings);
        if (found.length === 0) return { query: query, problems: [] };
        var problems = [];
        var seen = {};
        var out = '';
        var pos = 0;
        found.forEach(function (f) {
            var table = tables && tables[f.prefix];
            var name = slug(f.local);
            var id = table ? table.byName[name] : undefined;
            out += query.slice(pos, f.start);
            if (id !== undefined) {
                out += f.prefix + ':' + id;
            } else {
                out += query.slice(f.start, f.end);
                var key = f.prefix + ':' + name;
                if (!seen[key]) {
                    seen[key] = true;
                    var p = { prefix: f.prefix, name: f.local, kind: 'unknown', suggestions: [], ids: [] };
                    if (!table) p.kind = 'unavailable';
                    else if (table.ambiguous[name]) { p.kind = 'ambiguous'; p.ids = table.ambiguous[name]; }
                    else p.suggestions = suggest(name, table);
                    problems.push(p);
                }
            }
            pos = f.end;
        });
        out += query.slice(pos);
        return { query: out, problems: problems };
    }

    // ---- state in the page: the tables for the endpoint in the endpoint field ----

    var tables = {};        // prefix -> table
    var status = 'idle';    // idle | loading | ready | failed
    var waiting = [];       // callbacks for whenReady()
    var loadSeq = 0;

    function settingsFromPage() {
        return readSettings(typeof window !== 'undefined' ? window.SNORQL_CONFIG : null);
    }

    function finish(seq, newStatus) {
        if (seq !== loadSeq) return;
        status = newStatus;
        var cbs = waiting;
        waiting = [];
        cbs.forEach(function (cb) { try { cb(); } catch (e) { /* keep going */ } });
    }

    // (Re)load the tables from `endpoint`. Called on page load and on endpoint change.
    function load(endpoint, SparqlService, config) {
        var settings = readSettings(config !== undefined ? config : (typeof window !== 'undefined' ? window.SNORQL_CONFIG : null));
        var seq = ++loadSeq;
        tables = {};
        if (!settings || typeof SparqlService !== 'function' ||
            typeof endpoint !== 'string' || endpoint.trim() === '') {
            status = settings ? 'failed' : 'idle';
            finish(seq, status);
            return;
        }
        status = 'loading';
        var prefixes = Object.keys(settings);
        var left = prefixes.length;
        var anyFailed = false;
        prefixes.forEach(function (prefix) {
            var done = function (table) {
                if (seq !== loadSeq) return;
                if (table) tables[prefix] = table; else anyFailed = true;
                if (--left === 0) finish(seq, anyFailed && Object.keys(tables).length === 0 ? 'failed' : 'ready');
            };
            try {
                var service = new SparqlService(endpoint.trim());
                service.setMethod('GET');
                service.setRequestHeader('Accept', 'application/sparql-results+json');
                service.setOutput('json');
                service.query(settings[prefix].query, {
                    success: function (result) { done(buildTable(result, settings[prefix])); },
                    failure: function () { done(null); }
                });
            } catch (e) {
                done(null);
            }
        });
    }

    function whenReady(cb) {
        if (status === 'loading') waiting.push(cb); else cb();
    }

    // True when the query uses names and the tables are still loading: wait before sending.
    function mustWait(query) {
        if (status !== 'loading') return false;
        return findNames(query, settingsFromPage()).length > 0;
    }

    // The query to send, with names replaced: { query, problems }.
    function prepare(query) {
        var settings = settingsFromPage();
        if (!settings) return { query: query, problems: [] };
        return rewrite(query, settings, tables);
    }

    // Plain-text message for prepare()'s problems: { message, hint }.
    function describeProblems(problems) {
        var lines = problems.map(function (p) {
            var t = p.prefix + ':' + p.name;
            if (p.kind === 'unavailable') return t + ': the list of ' + p.prefix + ' names could not be loaded from the endpoint.';
            if (p.kind === 'ambiguous') return t + ' names more than one term (' + p.ids.map(function (id) { return p.prefix + ':' + id; }).join(', ') + '); use the ID.';
            return t + ' is not a known ' + p.prefix + ' name.' +
                (p.suggestions.length ? ' Did you mean ' + p.suggestions.map(function (s) { return p.prefix + ':' + s; }).join(' or ') + '?' : '');
        });
        return {
            message: 'The query was not sent: ' + (problems.length === 1 ? 'a term name' : problems.length + ' term names') + ' could not be resolved.',
            hint: lines.join('\n')
        };
    }

    // { prefix, local, id, label, name } for the PREFIX:local token around column `ch` of
    // `line`, or null. Used for the hover text.
    function lookupAt(line, ch) {
        var settings = settingsFromPage();
        if (!settings) return null;
        var re = /([A-Za-z][\w-]*):([A-Za-z0-9_-]+)/g;
        var m;
        while ((m = re.exec(line)) !== null) {
            if (ch < m.index || ch > m.index + m[0].length) continue;
            var prefix = m[1];
            var s = settings[prefix];
            var table = tables[prefix];
            if (!s || !table) return null;
            var local = m[2];
            if (s.idPattern && s.idPattern.test(local)) {
                var entry = table.byId[local];
                return entry ? { prefix: prefix, local: local, id: local, label: entry.label, name: entry.name } : null;
            }
            var id = table.byName[slug(local)];
            return { prefix: prefix, local: local, id: id === undefined ? null : id,
                label: id === undefined ? null : table.byId[id].label, name: slug(local) };
        }
        return null;
    }

    // Completion list for the text before the cursor, or null:
    // { prefix, from (column), list: [{ text, label, id }] }.
    function completions(textBefore) {
        var settings = settingsFromPage();
        if (!settings) return null;
        var m = /(^|[^A-Za-z0-9_:.-])([A-Za-z][\w-]*):([A-Za-z0-9_-]*)$/.exec(textBefore);
        if (!m || !settings[m[2]] || !tables[m[2]]) return null;
        var prefix = m[2];
        var typed = slug(m[3]);
        var table = tables[prefix];
        var list = Object.keys(table.byId).map(function (id) {
            return { text: table.byId[id].name, label: table.byId[id].label, id: id };
        }).filter(function (x) {
            return x.text && (typed === '' || x.text.indexOf(typed) !== -1 || x.id.indexOf(m[3]) === 0);
        });
        list.sort(function (a, b) {
            var pa = a.text.indexOf(typed) === 0 ? 0 : 1;
            var pb = b.text.indexOf(typed) === 0 ? 0 : 1;
            return pa - pb || (a.text < b.text ? -1 : 1);
        });
        return { prefix: prefix, from: textBefore.length - m[3].length, list: list };
    }

    // Hover text and completion in a CodeMirror 5 editor. Completion needs the show-hint
    // addon; without it only the hover text is set up.
    function attachEditor(cm) {
        if (!cm || !settingsFromPage() || typeof cm.getWrapperElement !== 'function') return;
        var wrapper = cm.getWrapperElement();
        wrapper.addEventListener('mousemove', function (e) {
            var pos = cm.coordsChar({ left: e.clientX, top: e.clientY }, 'window');
            var info = lookupAt(cm.getLine(pos.line) || '', pos.ch);
            var title = '';
            if (info) {
                if (info.id === null) title = info.prefix + ':' + info.local + ' is not a known name';
                else if (info.local === info.id) title = info.label + (info.name ? ' (' + info.prefix + ':' + info.name + ')' : '');
                else title = info.label + ' = ' + info.prefix + ':' + info.id;
            }
            if (wrapper.getAttribute('title') !== title) {
                if (title) wrapper.setAttribute('title', title); else wrapper.removeAttribute('title');
            }
        });
        if (typeof cm.showHint !== 'function') return;
        var hint = function (editor) {
            var cur = editor.getCursor();
            var res = completions(editor.getLine(cur.line).slice(0, cur.ch));
            if (!res || res.list.length === 0) return null;
            return {
                list: res.list.slice(0, 100).map(function (x) {
                    return { text: x.text, displayText: x.text + '  ' + x.label + ' (' + res.prefix + ':' + x.id + ')' };
                }),
                from: { line: cur.line, ch: res.from },
                to: cur
            };
        };
        cm.on('inputRead', function (editor, change) {
            if (!change || !change.text || change.text.length !== 1) return;
            var typed = change.text[0];
            if (!/^[A-Za-z0-9_:-]$/.test(typed)) return;
            var cur = editor.getCursor();
            if (completions(editor.getLine(cur.line).slice(0, cur.ch))) {
                editor.showHint({ hint: hint, completeSingle: false });
            }
        });
    }

    var LabelNames = {
        readSettings: readSettings,
        slug: slug,
        buildTable: buildTable,
        maskQuery: maskQuery,
        findNames: findNames,
        rewrite: rewrite,
        suggest: suggest,
        load: load,
        whenReady: whenReady,
        mustWait: mustWait,
        prepare: prepare,
        describeProblems: describeProblems,
        lookupAt: lookupAt,
        completions: completions,
        attachEditor: attachEditor,
        status: function () { return status; },
        _setTables: function (t, s) { tables = t || {}; status = s || 'ready'; }
    };

    this.LabelNames = LabelNames;

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        window.LabelNames = LabelNames;
        // Called by start() and changeEndpoint() in snorql.js.
        window.refreshLabelNames = function () {
            var input = document.getElementById('endpoint');
            load(input ? input.value : '',
                (typeof SPARQL !== 'undefined' && SPARQL) ? SPARQL.Service : null,
                window.SNORQL_CONFIG);
        };
    }
}).call(typeof globalThis !== 'undefined' ? globalThis : this);

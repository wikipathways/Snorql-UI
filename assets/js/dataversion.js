/**
 * dataversion.js - a line under the endpoint box naming the data release the endpoint serves.
 *
 * Configured with window.SNORQL_CONFIG.dataVersion:
 *   query  - a SPARQL SELECT. Empty or absent turns the line off: no request, nothing shown.
 *   var    - the binding to show; default: the first projected variable.
 *   label  - plain-text prefix, default "Data version"; "" shows the value only.
 *   urlVar - optional binding with an http(s) IRI; the value then links to it.
 *
 * Only the first result row is used. The query runs against the endpoint in the
 * endpoint field, on page load (start()) and on every endpoint change (changeEndpoint()).
 * A failed query, an empty result or a missing binding leaves the line empty; the
 * health dot next to the field already reports an unreachable endpoint.
 *
 * The values come from the endpoint, so they are written as text nodes only, and a
 * link is made only for an http or https IRI.
 */
(function () {
    'use strict';

    var MOUNT_ID = 'data-version';
    var LINK_SCHEMES = ['http:', 'https:'];
    var requestSeq = 0;

    // Normalised settings, or null when the feature is off.
    function readSettings(config) {
        var dv = config && config.dataVersion;
        if (!dv || typeof dv !== 'object') return null;
        if (typeof dv.query !== 'string' || dv.query.trim() === '') return null;
        return {
            query: dv.query,
            variable: (typeof dv.var === 'string' && dv.var !== '') ? dv.var : null,
            label: dv.label == null ? 'Data version' : String(dv.label),
            urlVar: (typeof dv.urlVar === 'string' && dv.urlVar !== '') ? dv.urlVar : null
        };
    }

    function safeLink(raw) {
        if (typeof raw !== 'string' || raw.trim() === '') return null;
        try {
            var u = new URL(raw);
            return LINK_SCHEMES.indexOf(u.protocol) !== -1 ? u.href : null;
        } catch (e) {
            return null;
        }
    }

    // { value, url } from a SPARQL JSON result, or null when there is nothing to show.
    function pickVersion(result, settings) {
        if (!result || !result.head || !result.results) return null;
        var rows = result.results.bindings;
        if (!Array.isArray(rows) || rows.length === 0 || !rows[0]) return null;
        var name = settings.variable ||
            (Array.isArray(result.head.vars) && result.head.vars.length ? result.head.vars[0] : null);
        var binding = name ? rows[0][name] : null;
        if (!binding || typeof binding.value !== 'string' || binding.value.trim() === '') return null;
        var url = null;
        if (settings.urlVar && rows[0][settings.urlVar]) url = safeLink(rows[0][settings.urlVar].value);
        return { value: binding.value.trim(), url: url };
    }

    function clear(mount) {
        while (mount.firstChild) mount.removeChild(mount.firstChild);
    }

    function render(mount, picked, settings) {
        if (!mount) return;
        clear(mount);
        if (!picked) return;
        if (settings.label !== '') mount.appendChild(document.createTextNode(settings.label + ': '));
        var valueNode = document.createTextNode(picked.value);
        if (picked.url) {
            var a = document.createElement('a');
            a.setAttribute('href', picked.url);
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
            a.appendChild(valueNode);
            mount.appendChild(a);
        } else {
            mount.appendChild(valueNode);
        }
    }

    // Run the configured query against `endpoint` and fill `mount`. A response that
    // arrives after a newer refresh started is dropped, so a slow answer from the old
    // endpoint can't overwrite the new one.
    function refresh(config, endpoint, mount, SparqlService) {
        var seq = ++requestSeq;
        if (!mount) return;
        clear(mount);
        var settings = readSettings(config);
        if (!settings || typeof SparqlService !== 'function') return;
        if (typeof endpoint !== 'string' || endpoint.trim() === '') return;

        var debug = function (reason) {
            if (typeof console !== 'undefined' && console.debug) console.debug('dataVersion: ' + reason);
        };
        try {
            var service = new SparqlService(endpoint.trim());
            service.setMethod('GET');
            service.setRequestHeader('Accept', 'application/sparql-results+json');
            service.setOutput('json');
            service.query(settings.query, {
                success: function (result) {
                    if (seq !== requestSeq) return;
                    var picked = pickVersion(result, settings);
                    if (!picked) debug('no value in the result');
                    render(mount, picked, settings);
                },
                failure: function (xhr) {
                    if (seq !== requestSeq) return;
                    debug('query failed' + (xhr && xhr.status ? ' (HTTP ' + xhr.status + ')' : ''));
                }
            });
        } catch (e) {
            debug('query not sent: ' + e);
        }
    }

    var DataVersion = {
        readSettings: readSettings,
        safeLink: safeLink,
        pickVersion: pickVersion,
        render: render,
        refresh: refresh
    };
    // `this` is the global the IIFE runs against (see .call() below); the tests read
    // `DataVersion` off their vm sandbox.
    this.DataVersion = DataVersion;

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        // Called by start() and changeEndpoint() in snorql.js.
        window.refreshDataVersion = function () {
            var input = document.getElementById('endpoint');
            refresh(
                window.SNORQL_CONFIG,
                input ? input.value : '',
                document.getElementById(MOUNT_ID),
                (typeof SPARQL !== 'undefined' && SPARQL) ? SPARQL.Service : null
            );
        };
    }
}).call(typeof globalThis !== 'undefined' ? globalThis : this);

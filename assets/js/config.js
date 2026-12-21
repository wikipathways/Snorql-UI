window.SNORQL_CONFIG = {
    endpoint: "https://sparql.wikipathways.org/sparql/",
    examplesRepo: "https://github.com/wikipathways/SPARQLQueries",
    examplesBranch: "master",
    // Where the examples come from:
    //   "index" - the published index of .ttl examples (index.json on the examples-index
    //             branch of examplesRepo, built by tools/examples); examples have permanent
    //             identifiers (?example=WPQ036), versions and metadata. When the repository
    //             has no index yet, the .rq files are listed instead.
    //   "rq"    - .rq files with comment headers in examplesRepo (the default).
    examplesFormat: "index",
    // Base URL of the published index when it is not the examples-index branch of
    // examplesRepo (e.g. a local copy for development). Empty: use that branch.
    examplesIndexUrl: "",
    defaultGraph: "",
    title: "My SPARQL Explorer",
    poweredByLink: "https://github.com/wikipathways/snorql-extended",
    poweredByLabel: "Snorql - Extended Edition",
    showLiteralType: false,
    renderers: {
        enableSVGRenderer: false,
        enableSMILESRenderer: false
    },
    // Optional navbar linkout buttons, rendered in array order by linkouts.js.
    // Keep the live default EMPTY so existing deployments render unchanged.
    // Each entry: { label, url, authors?, icon? }
    //   label   - button text (shown as plain text; HTML is escaped)
    //   url     - http/https/mailto only; other schemes (javascript:/data:) are rejected
    //   authors - optional; used as the accessible name (aria-label/title) when present
    //   icon    - optional Bootstrap-3 glyphicon suffix, e.g. "book" -> glyphicon-book
    //             (allowlisted to [a-z0-9-]; invalid suffixes are dropped)
    // SECURITY: this array is untrusted input — do not remove the escaping or
    // the URL scheme allowlist in assets/js/linkouts.js. See FORK.md.
    // Example:
    //   linkouts: [
    //     { label: "Tutorial", url: "https://example.org/tutorial", icon: "book" },
    //     { label: "Credits",  url: "https://example.org/about", authors: "Jane Doe et al." }
    //   ],
    linkouts: [],
    // WikiPathways label for the endpoint field; index.html keeps the generic default.
    endpointLabel: "SPARQL Endpoint:",
    // Optional line under the endpoint box naming the data release (assets/js/dataversion.js).
    // Leave it out, or leave query empty, and nothing is shown and no request is made.
    //   query  - SPARQL SELECT run against the endpoint in the field; the first row is used
    //   var    - binding to show (default: the first projected variable)
    //   label  - plain-text prefix (default "Data version"; "" shows the value only)
    //   urlVar - optional binding with an http(s) IRI; the value then links to it
    // The values are shown as plain text. For WikiPathways: the newest release described
    // in the VoID graph, e.g. 20261110, linked to its folder on data.wikipathways.org.
    // Optional: name ontology terms by label in queries, e.g. AOPO:adverse_outcome_pathway
    // for AOPO:0000062 (assets/js/labelnames.js; see FORK.md, "Term names"). Not set: off.
    //   labelPrefixes: { PREFIX: { namespace, query, idPattern } }
    dataVersion: {
        query: 'PREFIX void: <http://rdfs.org/ns/void#>\n' +
            'PREFIX pav: <http://purl.org/pav/>\n' +
            'SELECT ?version ?date ?release WHERE {\n' +
            '  GRAPH <http://rdf.wikipathways.org/graph/void> {\n' +
            '    ?release a void:Dataset ; pav:createdOn ?date .\n' +
            '    FILTER(STRSTARTS(STR(?release), "https://data.wikipathways.org/") && STRENDS(STR(?release), "/rdf/"))\n' +
            '    BIND(STRBEFORE(STRAFTER(STR(?release), "https://data.wikipathways.org/"), "/") AS ?version)\n' +
            '  }\n' +
            '} ORDER BY DESC(?date) LIMIT 1',
        var: "version",
        label: "Data release",
        urlVar: "release"
    },
    // Footer rows (applied by assets/js/branding.js). Setting footer replaces the line in
    // index.html, so the first row repeats it. The second row links the registries that
    // list this endpoint.
    footer: [
        [
            "Powered by ", { label: "WikiPathways", url: "https://wikipathways.org/" },
            " (doi:", { label: "10.1093/nar/gkad960", url: "https://doi.org/10.1093/nar/gkad960" },
            ") and ", { label: "Snorql - Extended Edition", url: "https://github.com/wikipathways/snorql-extended" },
            " - Licenced Under ",
            { image: "https://mirrors.creativecommons.org/presskit/icons/zero.svg", url: "http://creativecommons.org/publicdomain/zero/1.0", alt: "CC0", height: 25 }
        ],
        [
            "Listed in: ",
            { label: "YummyData", url: "https://yummydata.org/endpoint/18", title: "Daily endpoint checks and scores" }, " · ",
            { label: "KG-Registry", url: "https://kghub.org/kg-registry/resource/wikipathways/wikipathways.html" }, " · ",
            { label: "bio.tools", url: "https://bio.tools/wikipathways" }, " · ",
            { label: "re3data", url: "https://www.re3data.org/repository/r3d100013316" }, " · ",
            { label: "FAIRsharing", url: "https://fairsharing.org/FAIRsharing.1x53qk" }
        ]
    ],
    // Optional branding (applied by assets/js/branding.js). Leave a key out to
    // keep the markup in index.html. Text is set as plain text and URLs are
    // allowlisted; there is no raw-HTML option. Colours go in assets/css/theme.css.
    // Example:
    //   logo: { src: "assets/images/my-logo.png", alt: "My SPARQL", height: 50 },
    //   favicon: "assets/images/my-favicon.png",
    //   endpointLabel: "SPARQL Endpoint",
    //   metaDescription: "Explore my data with SPARQL",
    //   metaAuthor: "My Team",
    //   footer: [
    //     { label: "My project", url: "https://example.org" }, " | ",
    //     { label: "Source", url: "https://github.com/me/my-snorql" },
    //     " | Data: ", { label: "CC-BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/", title: "Data licence" },
    //     " ", { image: "assets/images/partner.png", url: "https://example.org", alt: "Partner", height: 25 }
    //   ],
    // Prefix -> IRI. Results show an IRI that starts with one of these as a short name
    // (dcterms:title); the longest match wins, so cur: goes before wp:. The same prefixes
    // are declared for a query that uses them without a PREFIX line (see sendPrefixBlock).
    namespaces: {
        rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
        rdfs: "http://www.w3.org/2000/01/rdf-schema#",
        owl: "http://www.w3.org/2002/07/owl#",
        xsd: "http://www.w3.org/2001/XMLSchema#",
        dc: "http://purl.org/dc/elements/1.1/",
        dcterms: "http://purl.org/dc/terms/",
        foaf: "http://xmlns.com/foaf/0.1/",
        wp: "http://vocabularies.wikipathways.org/wp#",
        gpml: "http://vocabularies.wikipathways.org/gpml#",
        cur: "http://vocabularies.wikipathways.org/wp#Curation:"
    },
    autocompleteTypes: {
        pathway: {
            sparql: 'PREFIX dcterms: <http://purl.org/dc/terms/>\n' +
                'PREFIX dc: <http://purl.org/dc/elements/1.1/>\n' +
                'PREFIX wp: <http://vocabularies.wikipathways.org/wp#>\n' +
                'SELECT DISTINCT (str(?wpId) as ?id) (str(?title) as ?name) (str(?orgName) as ?species)\n' +
                'WHERE { ?pw a wp:Pathway ; dcterms:identifier ?wpId ; dc:title ?title ; wp:organismName ?orgName . }\n' +
                'ORDER BY ?wpId',
            valueField: 'id',
            labelField: 'name',
            extraField: 'species',
            placeholder: 'Type pathway ID or name...'
        },
        species: {
            sparql: 'PREFIX wp: <http://vocabularies.wikipathways.org/wp#>\n' +
                'SELECT DISTINCT ?species WHERE {\n' +
                '  ?pw a wp:Pathway ; wp:organismName ?species .\n' +
                '} ORDER BY ?species',
            valueField: 'species',
            placeholder: 'Type species name...'
        },
        entityType: {
            sparql: null,
            staticValues: ['GeneProduct', 'Metabolite', 'Protein', 'Rna', 'Complex'],
            valueField: 'value',
            placeholder: 'Select entity type...'
        },
        datasource: {
            sparql: null,
            staticValues: ['ChEBI', 'Chemspider', 'Ensembl', 'Entrez Gene',
                           'HMDB', 'HGNC Accession Number', 'PubChem',
                           'Rhea', 'Uniprot', 'Wikidata'],
            valueField: 'value',
            placeholder: 'Select datasource...'
        },
        interactionType: {
            sparql: null,
            staticValues: ['Binding', 'Catalysis', 'ComplexBinding', 'Conversion',
                           'Inhibition', 'Stimulation', 'TranscriptionTranslation', 'Translocation'],
            valueField: 'value',
            placeholder: 'Select interaction type...'
        },
        community: {
            sparql: 'PREFIX wp: <http://vocabularies.wikipathways.org/wp#>\n' +
                'SELECT DISTINCT (REPLACE(STR(?tag), "^.*Curation:", "") AS ?community) WHERE {\n' +
                '  ?pw a wp:Pathway ; wp:ontologyTag ?tag .\n' +
                '  FILTER(STRSTARTS(STR(?tag), "http://vocabularies.wikipathways.org/wp#Curation:"))\n' +
                '} ORDER BY ?community',
            valueField: 'community',
            placeholder: 'Type community name...'
        }
    },
    welcomeTitle: "SPARQL Query Explorer",
    welcomeMessage: "<p>Browse and run SPARQL queries against the WikiPathways database.</p><ul><li><strong>Browse examples</strong> in the tree on the right to find a query</li><li><strong>Edit parameters</strong> to customize queries for your needs</li><li><strong>Write your own SPARQL</strong> directly in the editor below</li></ul>",

    // ---- Phase 9: Query Reliability knobs ----
    // queryTimeoutMs: XHR timeout in milliseconds. Hung requests fail in bounded
    // time instead of polling indefinitely. Forks for federated/heavy queries
    // may bump this to 120000 or higher. (RELIAB-05)
    queryTimeoutMs: 60000,

    // maxGetUrlBytes: Single threshold gating BOTH the GET→POST method switch
    // and the permalink refusal. Computed against the prefixed, URL-encoded
    // query length. 4000 is conservative (well below nginx 8KB default and
    // Cloudflare 8KB limit). (RELIAB-03 + RELIAB-04)
    maxGetUrlBytes: 4000,

    // sendPrefixBlock: Controls PREFIX block delivery to the endpoint.
    //   'auto'  — used-only token-scan; prepend only prefixes the query
    //             references and that are NOT already declared inline (default).
    //   true    — force-prepend ALL CONFIG.namespaces entries not already
    //             declared inline (predictable, slightly heavier URL).
    //   false   — skip prepending entirely (rely on server-registered prefixes;
    //             best for Virtuoso-only forks). (RELIAB-01)
    sendPrefixBlock: 'auto',

    // bitlyToken: Bitly access token used by "Get Permalink" to shorten the ?q= URL.
    // It is visible to anyone who loads the page, so use a token with no other rights.
    // Empty string = no shortening; the full permalink is shown. Set at container start
    // with SNORQL_BITLY_TOKEN (an empty value disables shortening).
    bitlyToken: "b0021fe4839aefbc4e7967b3578443d9ea6e89bf"
};

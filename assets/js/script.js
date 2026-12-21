
(function ($) {

function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text);
    }
    // Fallback for non-secure contexts (HTTP deployments)
    var textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    return Promise.resolve();
}

jQuery(document).ready(function() {

        jQuery("#query-button").on("click",function(event){
            event.preventDefault();

            var query = editor.getDoc().getValue();

            // Short ?example= link while an unedited example is shown, ?q= otherwise
            window.history.replaceState(null, "", shareUrl(query));

            doQuery(jQuery("#endpoint").val(), query, function(json) { displayResult(json, "SPARQL results"); });

		});

		jQuery("#fetch").on("click",function(){
            fetchExamples();
            fetchExamples("-fs");
		});

		// Logo resets to a clean page, dropping the long ?q=... permalink URL.
		jQuery("#index-page").on("click",function(event){
            event.preventDefault();
            window.location.href = window.location.pathname;
		});

        //---------------- Populate query from URL (if available) -----------------------

        var query = findGetParameter("q");
        if(query != null){
            editor.getDoc().setValue(query);
        }

        //----------------  END OF Populate query from URL (if available) -----------------------

        // Filter the examples while typing: the panel (suffix '') and the examples window
        // in fullscreen mode ('-fs') each have their own field and tree.
        ['', '-fs'].forEach(function(suffix) {
            var $field = $('#input-search' + suffix);
            var $clear = $('#btn-clear-search' + suffix);
            var timer = null;
            var filterNow = function() {
                clearTimeout(timer);
                filterExamples(suffix);
            };

            $field.on('input', function() {
                $clear.toggle($field.val() !== '');
                clearTimeout(timer);
                timer = setTimeout(filterNow, 150);
            });
            $field.on('keydown', function(e) {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                filterNow();
            });
            $clear.on('click', function() {
                $field.val('').trigger('focus');
                $clear.hide();
                filterNow();
            });
        });

        jQuery("#copy-button").on("click", function() {
            var query = editor.getDoc().getValue();
            var $btn = $(this);
            var originalHtml = $btn.html();

            copyToClipboard(query).then(function() {
                $btn.html('<i class="glyphicon glyphicon-ok"></i> Copied!');
                setTimeout(function() {
                    $btn.html(originalHtml);
                }, 1500);
            });
        });

		jQuery("#reset-button").on("click", function() {
            // Clear template state
            _paramMode = false;
            _currentTemplate = null;
            _currentParams = null;
            _currentParsedTitle = null;
            // Clear editor (wrapped in ignore flag to prevent dim trigger)
            _paramIgnoreChange = true;
            editor.getDoc().setValue("");
            _paramIgnoreChange = false;
            // Show welcome panel (per D-09, D-19)
            showWelcomePanel();
        });

        jQuery("#export-csv").on("click",function(e){
            e.preventDefault();
            var query = editor.getDoc().getValue();
            exportResults(jQuery("#endpoint").val(), query, "csv");
        });

        jQuery("#export-tsv").on("click",function(e){
            e.preventDefault();
            var query = editor.getDoc().getValue();
            exportResults(jQuery("#endpoint").val(), query, "tsv");
        });

        jQuery("#export-json").on("click",function(e){
            e.preventDefault();
            var query = editor.getDoc().getValue();
            exportResults(jQuery("#endpoint").val(), query, "json");
        });

        jQuery("#export-xml").on("click",function(e){
            e.preventDefault();
            var query = editor.getDoc().getValue();
            exportResults(jQuery("#endpoint").val(), query, "xml");
        });

        jQuery("#enter-fullscreen").on("click",function(){
            document.getElementById("fullscreen-navbar").style.display="block";
            editor.setOption("fullScreen", !editor.getOption("fullScreen"));
        });

        jQuery("#exit-fullscreen").on("click",function(){
            document.getElementById("fullscreen-navbar").style.display="none";
            if (editor.getOption("fullScreen")) editor.setOption("fullScreen", false);
            showFullscreenResult();
        });

        jQuery("#examples-fullscreen").on("click",function(){
            $('#examplesModal').modal();
        });

        jQuery("#show-prefixes").on("click",function(event){
            event.preventDefault();
            prefixesUrl = jQuery("#endpoint").val().replace(/\/$/, "")+"?help=nsdecl";

            fetch(prefixesUrl)
                .then((response) => response.text())
                .then((html) => {
                    document.getElementById("prefixesModalBody").innerHTML = $(html).find('#help > table').prop('outerHTML');
                })
                .catch((error) => {
                    document.getElementById("prefixesModalBody").innerHTML = "<h4>Could not obtain prefix information. This functionality works with Virtuoso-based SPARQL endpoints only.</h4>";
                });

            $('#prefixesModal').modal().find('#prefixesModalBody');
        });

        // Phase 9 — RELIAB-04: permalink guard. Refuse oversized queries with a
        // visible inline message. If Bitly fails, show the full ?q= URL instead.
        function _showPermalinkInlineMsg(text, isError) {
            var $msg = jQuery('#permalink-inline-msg');
            if ($msg.length === 0) {
                $msg = jQuery('<span id="permalink-inline-msg" class="permalink-inline-msg" style="margin-left:8px;display:inline-block;"></span>');
                jQuery('#generate-permalink').after($msg);
            }
            $msg.text(text);
            $msg.css('color', isError ? '#a94442' : '#3c763d');
            $msg.show();
            clearTimeout(_showPermalinkInlineMsg._timer);
            _showPermalinkInlineMsg._timer = setTimeout(function() { $msg.fadeOut(400); }, 8000);
        }

        jQuery("#generate-permalink").on("click", function(e) {
            e.preventDefault();

            var query = editor.getDoc().getValue();
            query = query.trim();

            // An unedited example gets a short ?example= link pinned to the version
            // on screen; only an edited or typed query needs the full text in ?q=.
            var exampleLink = (typeof exampleUrl === 'function') ? exampleUrl(true) : null;

            // Compute prefixed-query bytes against the Snorql page URL (not the
            // SPARQL endpoint URL — this is the URL the recipient's browser
            // must accept when opening the short link). Acknowledged: a query
            // exactly at maxGetUrlBytes prefixed-encoded may refuse permalink
            // while still executing via GET — fail-closed is correct because
            // the "copy the query text directly" message remains accurate.
            var endpointUrl = jQuery("#endpoint").val().trim();
            var prefixed = (typeof prepareQueryForSend === 'function')
                ? prepareQueryForSend(query)
                : query;
            var maxBytes = (window.SNORQL_CONFIG && window.SNORQL_CONFIG.maxGetUrlBytes) || 4000;
            var permalinkBase = window.location.href.split('?')[0];
            var encodedQuery = encodeURIComponent(prefixed);
            var encodedEndpoint = encodeURIComponent(endpointUrl);
            var totalBytes = permalinkBase.length
                           + '?q='.length + encodedQuery.length
                           + '&endpoint='.length + encodedEndpoint.length;

            if (!exampleLink && totalBytes > maxBytes) {
                _showPermalinkInlineMsg(
                    'Query too long to permalink (' + totalBytes + ' bytes; limit ' + maxBytes + '). ' +
                    'Copy the query text directly to share it.',
                    true
                );
                return;
            }

            var url = exampleLink || (permalinkBase + "?q=" + encodeURIComponent(query) + "&endpoint=" + encodedEndpoint);

            var showFullLink = function(note) {
                var $box = $('#permalink-url').empty();
                if (note) {
                    $box.append($('<span class="text-warning"></span>').text(note), '<br>');
                }
                $box.append($('<a target="_blank" style="word-break:break-all;"></a>').attr('href', url).text(url));
                $('#permalinkModal').modal();
            };

            // No token configured: skip shortening and show the full permalink.
            var accessToken = (window.SNORQL_CONFIG && window.SNORQL_CONFIG.bitlyToken) || "";
            if (!accessToken) {
                showFullLink();
                return;
            }
            var params = { "long_url" : url.trim() };

            $.ajax({
                url: "https://api-ssl.bitly.com/v4/shorten",
                cache: false,
                dataType: "json",
                method: "POST",
                contentType: "application/json",
                beforeSend: function (xhr) {
                    xhr.setRequestHeader("Authorization", "Bearer " + accessToken);
                },
                data: JSON.stringify(params)
            }).done(function(data) {
                var $box = $('#permalink-url').empty();
                $box.append($('<a target="_blank"></a>').attr('href', data.link).text(data.link));
                $('#permalinkModal').modal();
            }).fail(function() {
                // Bitly rejects some long URLs. The unshortened link is a working
                // permalink too, so show that rather than no link at all.
                showFullLink('Bitly could not shorten this link, so this is the full permalink:');
            });
        });
    });
})(jQuery);

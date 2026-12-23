( function () {
    'use strict';
    var panel = document.getElementById( 'eql-dataset' );
    if ( !panel || mw.config.get( 'wgPageName' ) !== 'API_Documentation' ) {
        return;
    }
    var endpoint = '/Special:Dataset/';
    var sync = location.origin + endpoint + 'manifest';
    function element( tag, text, className ) {
        var node = document.createElement( tag );
        node.textContent = text;
        if ( className ) {
            node.className = className;
        }
        return node;
    }
    function link( name, url, style ) {
        var node = element( 'a', name, style );
        node.href = url;
        return node;
    }
    function render( data ) {
        if ( !data || !Number.isSafeInteger( data.bytes ) || !data.version ||
            !Number.isFinite( Date.parse( data.generatedAt ) ) ) {
            return;
        }
        var guest = mw.user.isAnon();
        var generated = new Date( data.generatedAt );
        var stamp = generated.toLocaleString( undefined, { day: 'numeric', month: 'short', year: 'numeric',
            hour: 'numeric', minute: '2-digit' } );
        var meta = element( 'div', 'Updated ' + stamp + ' · ' + ( data.bytes / 1000000 ).toFixed( 1 ) +
            ' MB · JSON (gzip)', 'eql-data-meta' );
        meta.title = data.version;
        var actions = element( 'div', '', 'eql-data-actions' );
        var login = mw.util.getUrl( 'Special:UserLogin', { returnto: 'API Documentation', returntoanchor: 'eql-dataset' } );
        var copy = element( 'button', 'Copy sync URL', 'eql-data-action' );
        copy.type = 'button';
        var notice = element( 'div', '', 'eql-data-note' );
        notice.setAttribute( 'role', 'status' );
        copy.addEventListener( 'click', async function () {
            try {
                await navigator.clipboard.writeText( sync );
                notice.textContent = 'Sync URL copied. Send your API key in the X-EQL-App-Key header.';
            } catch ( e ) {
                var input = element( 'input', '' );
                input.readOnly = true;
                input.value = sync;
                input.setAttribute( 'aria-label', 'Dataset sync URL' );
                notice.replaceChildren( input );
                input.select();
            }
        } );
        actions.append( link( guest ? 'Sign in to download' : 'Download dataset',
            guest ? login : endpoint + 'download', 'eql-data-action eql-data-primary' ), copy );
        if ( !guest ) {
            actions.append( link( 'Generate key', mw.util.getUrl( 'Special:ApiKeys' ) + '#generate', 'eql-data-action' ),
                link( 'My keys', mw.util.getUrl( 'Special:ApiKeys' ) ) );
        }
        var details = element( 'details', '' );
        details.append( element( 'summary', 'Automatic sync' ),
            element( 'code', sync ),
            element( 'p', 'Check the manifest for a new version. Request the download path on this wiki with the same credentials and verify the SHA-256 before replacing your cache.' ) );
        panel.replaceChildren( element( 'strong', 'EQLWiki dataset', 'eql-data-title' ), meta, actions, notice, details );
        if ( data.mode !== 'restricted' ) {
            var legacy = element( 'div', data.mode === 'transition' ? 'Legacy downloads · ' : 'Public downloads · ', 'eql-data-meta' );
            var base = 'https://raw.githubusercontent.com/Maergoth/EQL-EOZ/dataset/';
            legacy.append( link( 'GitHub dataset', base + 'eqlwiki-eye-of-zomm-data.json.gz' ),
                ' · ', link( 'Manifest', base + 'manifest.json' ) );
            panel.append( legacy );
        }
    }
    fetch( endpoint + 'status', { credentials: 'omit', redirect: 'error' } )
        .then( function ( res ) { return res.ok ? res.json() : null; } )
        .then( render ).catch( function () { /* Keep usable static links during maintenance. */ } );
}() );

// The editor and its API calls are only needed on one's own profile or on an explicit Equip action.
( function ( mw ) {
    'use strict';
    if ( mw.config.get( 'wgAction' ) !== 'view' || mw.config.get( 'wgDiffNewId' ) ||
        mw.config.get( 'wgRevisionId' ) && mw.config.get( 'wgRevisionId' ) !== mw.config.get( 'wgCurRevisionId' ) ) { return; }
    var name = mw.config.get( 'wgUserName' ), own = name && mw.config.get( 'wgNamespaceNumber' ) === 2 &&
        mw.config.get( 'wgTitle' ) === name && !name.includes( '/' );
    window.eqlOpenCharacter = function ( request ) {
        return mw.loader.using( 'skins.EQLImmersive.characterEditor' ).then( function () {
            return window.eqlCharacterEditor.open( request || {} );
        } ).catch( function () { mw.notify( 'Could not open the character builder. Reload and try again.', { type: 'error' } ); } );
    };
    if ( !own ) { return; }
    function profile() {
        var params = location.hash.startsWith( '#eql-character?' ) ?
            new URLSearchParams( location.hash.slice( '#eql-character?'.length ) ) : null;
        window.eqlOpenCharacter( params ? { from: 'link', name: params.get( 'name' ), server: params.get( 'server' ),
            slot: params.get( 'slot' ), item: params.get( 'item' ), create: params.get( 'new' ) === '1',
            tier: Number( params.get( 'tier' ) ), fraction: Number( params.get( 'fraction' ) ) } : { from: 'profile' } );
    }
    if ( document.readyState === 'loading' ) { document.addEventListener( 'DOMContentLoaded', profile, { once: true } ); }
    else { profile(); }
    window.addEventListener( 'hashchange', function () { if ( location.hash.startsWith( '#eql-character?' ) ) { profile(); } } );
}( mediaWiki ) );

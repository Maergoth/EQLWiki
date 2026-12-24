/* A small menu and first-visit check. Only load the guide and artwork on demand. */
( function () {
	'use strict';

	var moduleName = 'skins.EQLImmersive.tutorial';
	var option = 'userjs-eql-tutorial-v1';
	var fragment = '#wiki-tutorial';
	var id = Number( mw.config.get( 'wgUserId' ) ) || 0;
	var user = mw.config.get( 'wgUserName' );
	var account = id > 0 && user && !mw.config.get( 'wgUserIsTemp' );
	var wiki = mw.config.get( 'wgWikiID' ) || location.host + mw.config.get( 'wgScriptPath' );
	var key = 'eql-tutorial-v1:' + encodeURIComponent( wiki ) + ':' + ( account ? 'user:' + id : 'guest' );
	var opening = false;
	var active = false;
	var writes = Promise.resolve();

	function sameViewer() {
		return id === ( Number( mw.config.get( 'wgUserId' ) ) || 0 ) && user === mw.config.get( 'wgUserName' );
	}

	function readLocal() {
		var saved;
		try { saved = localStorage.getItem( key ); } catch ( error ) { /* Try this tab. */ }
		if ( saved ) { return saved; }
		try { return sessionStorage.getItem( key ); } catch ( ignored ) { return null; }
	}

	function remember( value ) {
		if ( !sameViewer() ) { return; }
		if ( !account && value === 'seen' ) {
			// An interrupted guest tour should only suppress prompts in this tab.
			try { sessionStorage.setItem( key, value ); } catch ( ignored ) { /* Storage disabled. */ }
			return;
		}
		try { localStorage.setItem( key, value ); } catch ( error ) {
			try { sessionStorage.setItem( key, value ); } catch ( ignored ) { /* Storage disabled. */ }
		}
		if ( !account ) { return; }
		// Serialize quick dismissals after the first display. Local state is only
		// a per-account fallback if the network fails or the user leaves mid-save.
		writes = writes.then( function () {
			if ( !sameViewer() ) { return; }
			return new mw.Api().saveOption( option, value, { assert: 'user', assertuser: user } )
				.then( function () {
					if ( sameViewer() ) { mw.user.options.set( option, value ); }
				} );
		} ).catch( function () {
			if ( value !== 'seen' ) {
				mw.notify( 'The tutorial preference could not sync to your account. You can reopen it from the user menu.' );
			}
		} );
	}

	function atLesson() {
		return /^#wiki-tutorial(?:\/\d{1,2}\/\d{1,2})?$/.test( location.hash );
	}

	function safeView() {
		var params = new URLSearchParams( location.search );
		return mw.config.get( 'wgAction' ) === 'view' && !params.has( 'diff' ) && !params.has( 'oldid' ) &&
			!params.has( 'veaction' ) && !document.documentElement.classList.contains( 've-activated' ) &&
			( [ 0, 12, 14 ].includes( mw.config.get( 'wgNamespaceNumber' ) ) && mw.config.get( 'wgArticleId' ) > 0 ||
				[ 'ZoneViewer', 'DropDatabase' ].includes( mw.config.get( 'wgCanonicalSpecialPageName' ) ) );
	}

	function launch( auto ) {
		if ( active || opening || !safeView() || !sameViewer() ) { return; }
		opening = true;
		mw.loader.using( moduleName ).then( function ( require ) {
			opening = false;
			if ( !safeView() || !sameViewer() || document.querySelector( 'dialog[open]' ) ||
				( auto && ( document.hidden || document.activeElement !== document.body || location.hash || readLocal() ) ) ) { return; }
			active = true;
			require( moduleName ).open( atLesson() ? location.hash : fragment, function ( status ) {
				active = false;
				if ( status ) { remember( status ); }
			} );
			if ( auto || ( !readLocal() && !( account && mw.user.options.get( option ) ) ) ) {
				remember( 'seen' );
			}
		} ).catch( function () {
			opening = active = false;
			if ( !auto ) { mw.notify( 'The wiki tutorial could not load. Please reload the page and try again.' ); }
		} );
	}

	function init() {
		if ( window.top !== window || !document.body.classList.contains( 'skin-eqlimmersive' ) ||
			!window.HTMLDialogElement || !HTMLDialogElement.prototype.showModal ||
			document.getElementById( 'eql-tutorial-link' ) ) { return; }
		var menu = document.querySelector( '#p-personal .vector-menu-content-list' );
		if ( menu ) {
			var item = document.createElement( 'li' );
			item.className = 'mw-list-item';
			var link = document.createElement( 'a' );
			link.id = 'eql-tutorial-link';
			link.href = mw.util.getUrl( 'Main Page' ) + fragment;
			link.textContent = 'Wiki tutorial';
			// On editors, authentication and other forms, leave the original tab intact.
			link.target = '_blank';
			link.rel = 'noopener';
			link.addEventListener( 'click', function ( event ) {
				if ( !safeView() || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey ) { return; }
				event.preventDefault();
				launch( false );
			} );
			item.appendChild( link );
			menu.prepend( item );
		}

		window.addEventListener( 'hashchange', function () {
			if ( atLesson() ) { launch( false ); }
		} );
		if ( atLesson() ) { launch( false ); return; }
		if ( !safeView() || mw.config.get( 'wgNamespaceNumber' ) < 0 || location.hash ||
			readLocal() || ( account && mw.user.options.get( option ) ) ||
			( !account && ( id || user || mw.config.get( 'wgUserIsTemp' ) ) ) ) { return; }
		if ( document.hidden ) {
			document.addEventListener( 'visibilitychange', function () {
				if ( !document.hidden && !readLocal() && !location.hash ) { launch( true ); }
			}, { once: true } );
		} else {
			launch( true );
		}
	}

	if ( document.readyState === 'loading' ) { document.addEventListener( 'DOMContentLoaded', init ); } else { init(); }
}() );

/* Synthetic ResourceLoader and article navigation. A real browser checks layout. */
'use strict';

const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const { JSDOM } = require( 'jsdom' );
const dir = path.join( __dirname, '../skins/EQLImmersive/resources' );
const sections = require( path.join( dir, 'tutorial/guide.js' ) );
const read = ( file ) => fs.readFileSync( path.join( dir, file ), 'utf8' );
const option = 'userjs-eql-tutorial-v1';
const guestKey = 'eql-tutorial-v1:test:guest';
const moduleName = 'skins.EQLImmersive.tutorial';
const tick = () => new Promise( ( resolve ) => setImmediate( resolve ) );

async function fixture( params = {} ) {
	const dom = new JSDOM( '<body class="skin-eqlimmersive">' +
		'<nav id="p-personal"><ul class="vector-menu-content-list"></ul></nav>' +
		'<form id="p-search"><input name="search" value="existing text"></form>' +
		'<div class="checkbox-list"><ul><li>Sample</li></ul></div></body>', {
		url: 'https://example.test/' + ( params.page || 'Main_Page' ) + ( params.hash || '' ),
		runScripts: 'outside-only', pretendToBeVisual: true
	} );
	const win = dom.window;
	const doc = win.document;
	const one = ( selector ) => doc.querySelector( selector );
	const click = ( selector ) => { assert.ok( one( selector ), selector ); one( selector ).click(); };
	const config = {
		wgWikiID: 'test', wgAction: 'view', wgPageName: params.page || 'Main_Page',
		wgArticleId: 1, wgNamespaceNumber: 0, wgUserName: null, wgUserId: 0, ...params.config
	};
	const calls = [], notices = [], options = { [ option ]: params.seen };
	const cache = {};
	let navigated, loads = 0, frame;
	const location = {
		get href() { return win.location.href; },
		get pathname() { return win.location.pathname; },
		get hash() { return win.location.hash; },
		get search() { return win.location.search; },
		get origin() { return win.location.origin; },
		assign( url ) { navigated = url; }, replace( url ) { navigated = url; }
	};
	win.mw = {
		config: { get: ( key ) => config[ key ] },
		util: { getUrl: ( name ) => '/' + name.replaceAll( ' ', '_' ) },
		loader: { using( name ) {
			loads++;
			assert.equal( name, moduleName );
			return Promise.resolve( () => load( './view.js' ) );
		} },
		user: { options: { get: ( key ) => options[ key ], set: ( key, value ) => { options[ key ] = value; } } },
		Api: class {
			async saveOption( name, value, args ) {
				calls.push( [ name, value, args.assert, args.assertuser ] );
				if ( params.fail ) { throw new Error( 'offline' ); }
			}
		},
		log: { warn: assert.fail }, notify: ( message ) => notices.push( message )
	};
	win.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
	win.HTMLDialogElement.prototype.close = function () { this.open = false; };
	win.Element.prototype.getClientRects = () => [ {} ];
	win.Element.prototype.scrollIntoView = win.scrollBy = win.scrollTo = () => {};
	win.requestAnimationFrame = ( fn ) => { frame = fn; return 1; };
	win.cancelAnimationFrame = () => { frame = null; };
	if ( params.dismissed ) { win.localStorage.setItem( guestKey, 'dismissed' ); }
	if ( params.blocked ) {
		for ( const storage of [ 'localStorage', 'sessionStorage' ] ) {
			Object.defineProperty( win, storage, { get() { throw new Error( 'storage disabled' ); } } );
		}
	}
	function load( file ) {
		if ( !cache[ file ] ) {
			const instance = {};
			win.eval( '(function (module,require,location) {\n' + read( 'tutorial/' + file ) + '\n})' )( instance, load, location );
			cache[ file ] = instance.exports;
		}
		return cache[ file ];
	}
	async function advance( selector = '.eql-tour-next' ) {
		click( selector );
		if ( navigated ) {
			const dest = new URL( navigated );
			assert.equal( dest.origin, 'https://example.test' );
			assert.equal( dest.search, '' );
			win.dispatchEvent( new win.Event( 'pagehide' ) );
			dom.reconfigure( { url: navigated } );
			config.wgPageName = dest.pathname.slice( 1 );
			navigated = null;
			win.dispatchEvent( new win.Event( 'hashchange' ) );
			await tick();
		}
	}
	win.eval( read( 'tutorial-launcher.js' ) );
	await tick();
	return { win, one, click, config, advance, calls, notices, render: () => frame(), loads: () => loads,
		title: () => one( '.eql-tour-title' )?.textContent, close: () => win.close() };
}

async function run() {
	assert.deepEqual( sections.map( ( s ) => s.lessons.length ), [ 8, 14, 11, 12, 7, 9, 6 ] );
	const tour = await fixture();
	assert.equal( tour.title(), 'Welcome to the wiki' );
	assert.equal( tour.one( '.eql-tour-head .eql-tour-end' ).textContent, 'Skip Tutorial' );
	assert.equal( tour.one( '.eql-tour-skip, .eql-tour-back' ), null );
	assert.equal( tour.one( '.eql-tour-footer' ).querySelectorAll( 'button' ).length, 1 );
	assert.equal( tour.win.localStorage.getItem( guestKey ), null );
	assert.equal( tour.win.sessionStorage.getItem( guestKey ), 'seen' );
	for ( const section of sections ) {
		await tour.advance();
		assert.equal( tour.title(), section.title );
		assert.equal( tour.one( '.eql-tour-grid' ).children.length, section.lessons.length );
		assert.deepEqual( Array.from( tour.one( '.eql-tour-footer' ).children, ( node ) => node.textContent ),
			[ 'Back', 'Skip Section', 'Next' ] );
		for ( const lesson of section.lessons ) {
			await tour.advance();
			assert.equal( tour.title(), lesson.title );
			assert.equal( tour.config.wgPageName, lesson.page );
			if ( lesson.example === 'eoz' ) {
				assert.equal( tour.one( '.eql-tour-download' ).href, 'https://github.com/Maergoth/EQL-EOZ/releases/latest' );
				assert.equal( section.lessons[ section.lessons.indexOf( lesson ) + 1 ].page, 'Player_List' );
			}
			tour.one( lesson.target );
			if ( lesson.fallback ) { tour.one( lesson.fallback ); }
			tour.render();
		}
	}
	await tour.advance();
	assert.equal( tour.win.localStorage.getItem( guestKey ), 'complete' );
	assert.equal( tour.calls.length, 0 );
	assert.equal( tour.one( 'dialog' ), null );
	tour.close();

	const replay = await fixture( { dismissed: true } );
	assert.equal( replay.loads(), 0 );
	replay.click( '#eql-tutorial-link' );
	await tick();
	await replay.advance( '.eql-tour-row:nth-child(5)' );
	await replay.advance( '.eql-tour-row:nth-child(2)' );
	replay.render();
	assert.equal( replay.one( 'input' ).value, 'Raku' );
	await replay.advance( '.eql-tour-skip' );
	assert.equal( replay.one( 'input' ).value, 'existing text' );
	assert.equal( replay.title(), sections[ 5 ].title );
	await replay.advance( '.eql-tour-back' );
	assert.equal( replay.title(), 'Partial title search' );
	await replay.advance( '.eql-tour-back' );
	assert.equal( replay.title(), sections[ 4 ].title );
	await replay.advance( '.eql-tour-back' );
	assert.equal( replay.title(), 'Welcome to the wiki' );
	await replay.advance();
	await replay.advance( '.eql-tour-row:nth-child(4)' );
	replay.render();
	const task = replay.one( '.checkbox-list li' );
	assert.ok( task.classList.contains( 'checked' ) );
	await replay.advance();
	assert.equal( task.classList.contains( 'checked' ), false );
	await replay.advance( '.eql-tour-back' );
	assert.equal( replay.title(), 'Quest checklists' );
	await replay.advance( '.eql-tour-back' );
	assert.equal( replay.title(), sections[ 0 ].title );
	replay.click( '.eql-tour-end' );
	assert.equal( replay.win.localStorage.getItem( guestKey ), 'dismissed' );
	assert.equal( replay.win.location.hash, '' );
	replay.close();

	const account = { wgUserId: 17, wgUserName: 'Test' };
	const user = await fixture( { config: account, dismissed: true } );
	assert.equal( user.title(), 'Welcome to the wiki' );
	user.one( 'dialog' ).dispatchEvent( new user.win.Event( 'cancel' ) );
	await tick();
	assert.deepEqual( user.calls, [ [ option, 'seen', 'user', 'Test' ], [ option, 'dismissed', 'user', 'Test' ] ] );
	assert.equal( user.win.localStorage.getItem( guestKey ), 'dismissed' );
	user.close();
	const offline = await fixture( { config: account, fail: true } );
	offline.click( '.eql-tour-end' );
	await tick();
	assert.equal( offline.win.localStorage.getItem( 'eql-tutorial-v1:test:user:17' ), 'dismissed' );
	assert.equal( offline.notices.length, 1 );
	offline.close();
	const blocked = await fixture( { blocked: true } );
	blocked.click( '.eql-tour-end' );
	assert.equal( blocked.one( 'dialog' ), null );
	blocked.close();
	for ( const params of [ { config: account, seen: 'complete' }, { config: { wgAction: 'edit' } },
		{ hash: '#Rewards' }, { config: { wgNamespaceNumber: -1 } }, { config: { wgUserIsTemp: true } } ] ) {
		const f = await fixture( params );
		assert.equal( f.loads(), 0 );
		assert.equal( f.one( '#eql-tutorial-link' ).target, '_blank' );
		f.close();
	}
	console.log( 'Wiki tutorial: 75 screens, navigation, replay, restoration, storage and account isolation passed.' );
}

run().catch( ( error ) => { console.error( error ); process.exitCode = 1; } );

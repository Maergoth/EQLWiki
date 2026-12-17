'use strict';
// Run the skin module and the real drop overlay against synthetic DOM and responses only.
const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const { JSDOM } = require( 'jsdom' );
const read = file => fs.readFileSync( path.join( __dirname, '..', file ), 'utf8' );

( async () => {
	const { window } = new JSDOM( `<style>#itemHoverContainer { display:none }</style>
		<div class="eql-mobpage"><div class="eql-mobpage-hero-loot"><ul>
			<li><span class="hbdiv"><a href="/wiki/Manual" title="Manual">Manual</a><span class="hb">Stats</span></span></li>
		</ul></div></div>`, { url: 'https://wiki.example/wiki/A_test_creature', runScripts: 'outside-only' } );
	const { document } = window;
	const config = { wgPageName: 'A_test_creature', wgArticlePath: '/wiki/$1', wgIsArticle: true, wgAction: 'view' };
	config.wgEQLItemScalingRules = JSON.parse( read( 'extensions/ItemLevelSlider/item-scaling-rules.json' ) );
	const hooks = new Map();
	window.mw = {
		config: { get: ( key, fallback ) => config[ key ] ?? fallback },
		util: { getUrl: ( title, params ) => params ?
			'/index.php?title=' + title.replaceAll( ' ', '_' ) + '&' + new URLSearchParams( params ) :
			'/wiki/' + title.replaceAll( ' ', '_' ) },
		hook: name => {
			if ( !hooks.has( name ) ) {
				hooks.set( name, window.jQuery.Callbacks( 'memory' ) );
			}
			return hooks.get( name );
		},
		Api: function () { this.get = async () => ( { eqldrops: { pool: 'npc', rows: [] } } ); }
	};
	window.eval( read( 'resources/lib/jquery/jquery.js' ) );
	window.mediaWiki = window.mw;
	window.eval( read( 'extensions/ItemLevelSlider/item-scaling-core.js' ) );
	window.eval( read( 'extensions/ItemLevelSlider/itemlevelslider.js' ) );
	const $ = window.jQuery, requests = [];
	$.ajaxTransport( '+*', options => ( {
		send( headers, done ) {
			requests.push( { url: options.url, respond: ( html, status = 200 ) => done( status, '', { text: html } ) } );
		},
		abort() {}
	} ) );
	// ResourceLoader keeps module variables private, unlike a standalone script tag.
	window.eval( '(function () {\n' + read( 'skins/EQLImmersive/resources/item-hover.js' ) + '\n}());' );
	await new Promise( resolve => $( () => $( resolve ) ) );
	window.eval( read( 'extensions/EQLClientData/resources/drop-database.js' ) );
	await new Promise( resolve => setImmediate( resolve ) );
	const row = ( item, lootSet, itemTitle = item ) => ( {
		item, itemTitle, lootSet, npc: 'A test creature', reports: 12, totalReports: 100
	} );
	const rows = [ row( 'Test Boots +2' ), row( 'Test Cap' ), row( 'Unmapped', null, null ),
		row( 'Test Ring', 'Test Set' ), row( 'Test Band', 'Test Set' ) ];
	const render = () => window.EQLDropDatabase.render( document.querySelector( '.eql-mobpage' ), rows );
	render();
	const [ boots, cap ] = $( '.eql-drop-observed-item .ih a' ).get();
	const box = $( '#itemHoverContainer' );
	const enter = link => $( link ).trigger( $.Event( 'mouseover', { clientX: 900, clientY: 700 } ) );
	const leave = link => $( link ).trigger( 'mouseout' );
	const card = name => '<div class="itemtopbg">' + name + '</div>' +
		'<div class="itembg"><div class="itemdata">AC 12</div></div><div class="itembotbg"></div>';
	assert.equal( boots.pathname, '/wiki/Test_Boots' );
	assert.equal( $( '.eql-drop-set' ).length, 1 );
	for ( const link of $( '.hbdiv a, .eql-drop-set, .eql-drop-observed' ) ) { enter( link ); leave( link ); }
	assert.equal( requests.length, 0, 'No prefetch or lookups for native hovers, groups or badges.' );
	enter( boots );
	assert.equal( requests[ 0 ].url, '/index.php?title=Special:AjaxHoverHelper/Test_Boots&type=item' );
	assert.equal( box.length, 1 );
	assert.equal( box.css( 'display' ), 'none', 'No blank tooltip during the request.' );
	Object.defineProperties( box[ 0 ], { offsetWidth: { value: 451 }, offsetHeight: { value: 200 } } );
	Object.defineProperty( window, 'scrollY', { value: 500 } );
	requests[ 0 ].respond( card( 'Test Boots' ) );
	assert.equal( box.css( 'display' ), 'block', 'A stationary pointer shows the returned card.' );
	assert.equal( box.find( '.itemdata' ).text(), 'AC 12' );
	assert.ok( parseInt( box.css( 'left' ) ) + 451 <= 900 && parseInt( box.css( 'top' ) ) >= 500 &&
		parseInt( box.css( 'top' ) ) + 200 <= 1200, 'Position fits the scrolled viewport.' );
	leave( boots );
	assert.equal( box.css( 'display' ), 'none' );
	assert.equal( boots.title, 'Test Boots' );
	enter( cap );
	leave( cap );
	enter( boots );
	requests[ 1 ].respond( card( 'Test Cap' ) );
	assert.equal( requests.length, 2, 'Repeat hovers use the local card cache.' );
	assert.equal( box.find( '.itemtopbg' ).text(), 'Test Boots', 'A stale request cannot replace the active item.' );
	leave( boots );
	for ( const [ body, status ] of [ [ '<p>AjaxHoverHelper Error 2.</p>', 200 ], [ 'Unavailable', 503 ] ] ) {
		enter( cap );
		requests.at( -1 ).respond( body, status );
		assert.equal( box.css( 'display' ), 'none' );
		leave( cap );
	}
	enter( cap );
	assert.equal( requests.length, 5, 'Errors remain retryable.' );
	render();
	requests.at( -1 ).respond( card( 'Test Cap' ) );
	assert.equal( box.css( 'display' ), 'none', 'A removed row cannot reopen the tooltip.' );
	const replacement = $( '.ih a' )[ 0 ];
	replacement.focus();
	assert.equal( box.find( '.itemtopbg' ).text(), 'Test Boots' );
	assert.equal( box.css( 'display' ), 'block' );
	$( document ).trigger( $.Event( 'keydown', { key: 'Escape' } ) );
	assert.equal( box.css( 'display' ), 'none' );
	assert.equal( document.activeElement, replacement );
	assert.equal( $( '.hbdiv .hb' ).text(), 'Stats' );

	// The merchant module schedules a delayed hide on the same container.
	replacement.blur();
	$( 'body' ).append( '<div class="merchant-page-items-sold"><span class="ih">' +
		'<a title="Test spell" href="/wiki/Test_spell">Spell: Test spell</a></span></div>' );
	window.mw.loader = { using: () => Promise.resolve() };
	window.mw.Api.prototype.post = () => $.Deferred().resolve( { parse: { text:
		'<span data-eql-merchant-spell-index="0"><span class="hb">Merchant spell</span></span>'
	} } );
	window.eval( read( 'skins/EQLImmersive/resources/merchant-spell-hover.js' ) );
	await new Promise( resolve => $( () => $( resolve ) ) );
	const spell = $( '.merchant-page-items-sold a' )[ 0 ];
	enter( spell );
	assert.equal( box.text(), 'Merchant spell' );
	assert.equal( requests.length, 5, 'Hydrated merchant spells skip item lookups.' );
	leave( spell );
	enter( replacement );
	await new Promise( resolve => window.setTimeout( resolve, 0 ) );
	assert.equal( box.css( 'display' ), 'block', 'A merchant timer cannot hide a cached item.' );
	assert.equal( box.find( '.itemtopbg' ).text(), 'Test Boots' );
	leave( replacement );
	assert.equal( box.hasClass( 'eql-item-preview' ), false );

	// A newly fetched card and a keyboard redisplay both get the article layout.
	$( 'body' ).append( '<span class="ih"><a href="/wiki/Test_item" title="Test item">Example</a></span>' );
	const example = $( '.ih a' ).last()[ 0 ];
	enter( example );
	requests.at( -1 ).respond( card( 'Test item' ).replace( 'AC 12',
		'Atk Delay: 20<br>DMG: 20   AC: 3<br>BACKSTAB: 7<br><span class="eql-generated-damage-bonus">DMG Bonus: 10 @ lvl 50</span><br>' ) );
	const checkPreview = () => {
		assert.match( box.text(), /DMG: 20\s+DMG Bonus: 10 @ lvl 50\s+Ratio: \(1\.00\)/ );
		assert.match( box.text(), /BACKSTAB: 7\s+AC: 3/ );
		assert.equal( box.find( '[data-ils-stat="AC"]' ).length, 1 );
		assert.equal( box.find( '.ils-slider' ).length, 0 );
	};
	checkPreview();
	leave( example );
	example.focus();
	checkPreview();
	assert.equal( requests.length, 6, 'Reopening the item uses the cached card.' );
	window.close();
	console.log( 'Generated drop tooltip checks passed.' );
} )().catch( error => { console.error( error ); process.exitCode = 1; } );

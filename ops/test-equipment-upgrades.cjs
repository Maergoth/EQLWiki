'use strict';
// Run the actual builder, header sorter, PHP row renderer and lazy scoring
// module together. Character sheets and item pages are synthetic.
const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const { execFileSync } = require( 'node:child_process' );
const { JSDOM } = require( 'jsdom' );
const read = file => fs.readFileSync( path.join( __dirname, '..', file ), 'utf8' );
const script = file => read( 'extensions/ClassSlotEquip/' + file + '.js' );
const tick = () => new Promise( resolve => setImmediate( resolve ) );
const waits = async () => { await tick(); await tick(); };
const fixture = ( items, slot = 'Head', stat = '', mode = 'compare' ) =>
	execFileSync( 'php', [ path.join( __dirname, 'fixture-class-slot-equip.php' ), mode, slot, stat ],
		{ input: JSON.stringify( items ), encoding: 'utf8' } ).replace( /\[\[:([^\]]+)\]\]/g, '<a title="$1">$1</a>' );

const policy = ( factor, revisionId ) => {
	const input = read( 'ops/stat-weights.wiki' ).replace( /(scope="row" \| Fire resist\r?\n\| )1 /, '$1' + factor + ' ' );
	const program = 'require "extensions/EQLClientData/includes/StatWeights.php"; echo json_encode(EQLClientData\\StatWeights::parse(stream_get_contents(STDIN)));';
	return { schemaVersion: 1, revisionId, weights: JSON.parse( execFileSync( 'php', [ '-r', program ], {
		cwd: path.join( __dirname, '..' ), input, encoding: 'utf8'
	} ) ) };
};
const head = n => 'Slot: HEAD<br>Class: ALL<br>HP: ' + n;
const items = { Old: head( 100 ), Equal: head( 100 ), Slight: head( 101 ), Best: head( 102 ),
	Tied: head( 102 ), Lower: head( 88 ), Restricted: head( 200 ) + '<br>Race: IKS',
	Future: { prefix: '{{Velious Era}}', block: head( 2000 ) },
	Revamp: { prefix: '{{Warrens/Fear/Hate Revamp Era}}', block: head( 2000 ) },
	CategoryOnly: { category: 'Velious Era', block: head( 2000 ) },
	Unknown: 'Unidentified', TooHigh: head( 500 ) + '<br>Required level of 61' };
const html = fixture( items );
const ordinary = fixture( items, 'Head', '', 'guest' );
const filtered = fixture( { Tiny: head( 99 ) + '<br>STR: +1', Huge: head( 350 ) }, 'Head', 'STR' );
const eraSubset = fixture( { Best: head( 100 ) + '<br>STR: +1',
	Future: { category: 'Velious Era', block: head( 2000 ) + '<br>STR: +1' },
	OutsideStat: { category: 'Velious Era', block: head( 4000 ) } }, 'Head', 'STR' );
const sheet = { id: '1:0000000000000001', name: 'Example', server: 'Test', classes: [ 'WAR', 'CLR' ],
	level: 60, race: 'Human' };
const base = ( hp, slot = 'HEAD' ) => ( { slots: [ slot ], classes: [ 'ALL' ], stats: { HP: hp } } );

function visibleOrder( p ) {
	return Array.from( p.window.document.querySelectorAll( 'tr.eql-equipment-item-row:not([hidden])' ),
		tr => tr.querySelector( '.ih a' ).textContent );
}

async function context( { guest, noSheet, delayed, more, failed } = {} ) {
	const dom = new JSDOM( '<div id="eql-equipment-trio-builder"></div>', {
		url: 'https://example.invalid/Equipment_By_Class', runScripts: 'outside-only', pretendToBeVisual: true
	} );
	const { window } = dom;
	const engine = window.eval( '(function(module){' + script( 'equipment-scores' ) +
		'\nreturn module.exports;}({exports:{}}))' );
	const config = { wgWikiID: 'sample', wgUserId: guest ? 0 : 9, wgUserName: guest ? null : 'Example',
		wgEQLEraOutKeys: [ 'velious', 'luclin', 'temple', 'warrensfearhaterevamp' ], wgPageViewLanguage: 'en', wgUserLanguage: 'en',
		wgEQLItemScalingRules: JSON.parse( read( 'extensions/ItemLevelSlider/item-scaling-rules.json' ) ) };
	const equipment = engine.CHARACTER_SLOTS.map( s => ( { slot: s.label.replace( 'Any slot ', 'Any ' ),
		title: s.id === 'head' ? 'Old' : null } ) );
	const profiles = noSheet ? [] : [ { ...sheet, equipment } ];
	if ( more ) { profiles.push( { ...sheet, equipment, name: '<img onerror=x>', id: '1:0000000000000002', classes: [ 'WIZ' ] } ); }
	const calls = [], months = Array( 12 ).fill( 'month' );
	let response = html, finish, wornHP = 100, weights = policy( 1, 7 );
	window.mw = window.mediaWiki = {
		config: { get: ( key, fallback = null ) => config[ key ] ?? fallback },
		user: { options: { get: () => null } },
		util: { escapeRegExp: text => text, getUrl: title => '/' + title },
		language: { months: { names: months, genitive: months, abbrev: months } }, msg: key => key,
		Api: class {
			async get( params ) {
				calls.push( params.action );
				if ( params.action === 'eqlstatweights' ) {
					assert.deepEqual( Object.keys( params ).sort(), [ 'action', 'formatversion' ] );
					return { eqlstatweights: weights };
				}
				assert.equal( params.mygear, 1 ); assert.equal( params.assertuser, 'Example' );
				return { eqlplayers: { characters: profiles } };
			}
			async post( params ) {
				if ( params.action === 'eqlmetadata' ) {
					return { eqlmetadata: { pages: params.titles.split( '|' ).map( title => ( { title, outOfEra: false } ) ) } };
				}
				calls.push( params.action );
				assert.equal( params.basegear, 1 ); assert.equal( params.titles, 'Old' );
				if ( failed ) { throw new Error( 'offline' ); }
				if ( delayed ) { await new Promise( resolve => { finish = resolve; } ); }
				return { eqlcharactereffects: { items: [ { title: 'Old', base: base( wornHP ) } ] } };
			}
		},
		loader: { using: async () => {}, require: name => {
			assert.equal( name, 'ext.classSlotEquip.scores' ); return engine;
		} }
	};
	window.fetch = async url => {
		calls.push( url );
		return { ok: true, text: async () => url.includes( '&compare=1' ) ? response : ordinary };
	};
	window.eval( read( 'resources/lib/jquery/jquery.js' ) );
	window.eval( read( 'resources/src/jquery.tablesorter/jquery.tablesorter.js' ) );
	window.eval( read( 'extensions/ItemLevelSlider/item-scaling-core.js' ) );
	window.eval( read( 'extensions/ItemLevelSlider/itemlevelslider.js' ) );
	window.eval( script( 'equipment-comparison' ) + '\n' + script( 'classslotequip-builder' ) );
	await waits();
	const $ = id => window.document.getElementById( 'eql-equipment-' + id );
	const search = async () => { $( 'search-button' ).click(); await waits(); };
	const row = name => Array.from( window.document.querySelectorAll( '.eql-equipment-item-row' ) )
		.find( tr => tr.cells[ 0 ].querySelector( '.ih a' ).textContent === name );
	const cell = name => row( name ).cells[ 1 ];
	return { window, engine, config, $, calls, row, cell, search, equipment,
		weights: w => { weights = w; }, worn: n => { wornHP = n; }, supply: s => { response = s; }, finish: () => finish(), close: () => window.close() };
}

// Load the real Immersive toggle after the table so both module orders matter.
async function eraButton( { window } ) {
	const { document } = window;
	document.body.classList.add( 'skin-eqlimmersive' );
	document.body.insertAdjacentHTML( 'afterbegin', '<div class="vector-header-end"></div>' );
	window.eval( read( 'skins/EQLImmersive/resources/era-filter.js' ) );
	await new Promise( resolve => window.requestAnimationFrame( resolve ) );
	const button = document.getElementById( 'eql-era-filter-toggle' );
	assert.ok( button );
	return async mode => {
		button.click();
		await new Promise( resolve => window.requestAnimationFrame( resolve ) );
		await waits();
		assert.equal( window.eqlEraFilter.getMode(), mode );
		assert.ok( document.body.classList.contains( 'eql-era-filter-' + mode ) );
	};
}

async function checkEraCycle( p, compare ) {
	const { row, cell, calls } = p;
	const table = row( 'Best' ).closest( 'table' );
	const before = calls.length;
	// The skin's normal Hide mode hides an entire row for a marked link. An
	// equipment row must follow its own era even if a linked effect is later.
	row( 'Best' ).lastElementChild.insertAdjacentHTML( 'beforeend',
		'<a class="eql-era-out-link">Future spell</a>' );
	const check = mode => {
		const active = mode !== 'off';
		assert.equal( row( 'Best' ).closest( 'table' ), table );
		assert.equal( row( 'Best' ).hidden, false );
		assert.ok( !row( 'Best' ).classList.contains( 'eql-era-hidden-row' ) );
		for ( const name of [ 'Future', 'Revamp', 'CategoryOnly' ] ) {
			assert.equal( row( name ).hidden, active, name + ' in ' + mode );
			if ( compare && !active ) {
				assert.equal( cell( name ).textContent, '+1900%Best in slot' );
				assert.ok( cell( name ).classList.contains( 'eql-gear-best' ) );
			}
		}
		if ( compare ) {
			assert.equal( cell( 'Best' ).textContent, active ? '+2%Best in slot' : '+2%' );
			if ( table.querySelector( 'th.headerSortDown' ) ) {
				const visible = Array.from( table.tBodies[ 0 ].rows ).filter( tr => !tr.hidden );
				assert.ok( Math.abs( Number( visible[ 0 ].cells[ 1 ].dataset.sortValue ) - ( active ? 2 : 1900 ) ) < 1e-7,
					'The largest visible upgrade stays first after switching to ' + mode );
			}
			assert.equal( cell( 'Best' ).classList.contains( 'eql-gear-best' ), active );
			assert.equal( table.querySelectorAll( 'th' ).length, row( 'Best' ).cells.length );
		} else {
			assert.equal( table.querySelector( '.eql-gear-gain' ), null );
			assert.equal( row( 'Future' ).dataset.eqlEquipmentEras, 'velious' );
		}
	};
	check( 'default' );
	const click = await eraButton( p );
	for ( const mode of [ 'off', 'on' ] ) {
		await click( mode );
		check( mode );
	}
	for ( const mode of [ 'outline', 'hide' ] ) {
		p.window.eqlEraFilter.setMode( mode );
		await waits();
		check( mode );
		await click( 'off' ); check( 'off' );
		await click( mode ); check( mode );
	}
	// A full browser store must not override the chosen mode after a refresh.
	p.window.Storage.prototype.setItem = () => { throw Error( 'quota' ); };
	await click( 'off' ); check( 'off' );
	await click( 'hide' ); check( 'hide' );
	p.window.eqlEraFilter.setMode( 'on' );
	await waits();
	assert.equal( calls.length, before, 'Changing era reuses the rendered items and comparison.' );
}

async function checkEraSubset() {
	const p = await context();
	const click = await eraButton( p );
	p.supply( eraSubset ); p.$( 'slot' ).value = 'Head'; p.$( 'stat' ).value = 'STR';
	await p.search();
	assert.equal( p.row( 'OutsideStat' ), undefined );
	assert.equal( p.row( 'Future' ).hidden, true );
	assert.ok( p.cell( 'Best' ).classList.contains( 'eql-gear-best' ) );
	const gain = p.cell( 'Best' ).dataset.sortValue;
	await click( 'off' );
	assert.equal( p.row( 'Future' ).hidden, false );
	// The best unfiltered item is in the slot pool, outside the STR results.
	assert.equal( p.row( 'OutsideStat' ), undefined );
	assert.ok( !p.cell( 'Future' ).classList.contains( 'eql-gear-best' ) );
	assert.ok( !p.cell( 'Best' ).classList.contains( 'eql-gear-best' ) );
	assert.equal( p.cell( 'Best' ).dataset.sortValue, gain );
	await click( 'on' );
	assert.ok( p.cell( 'Best' ).classList.contains( 'eql-gear-best' ) );
	assert.equal( p.cell( 'Best' ).dataset.sortValue, gain );
	p.close();
}

async function run() {
	let p = await context();
	const { $, cell, window } = p;
	// Exercise the shipped bundle with editor-supplied weights and different class orderings.
	const testWeights = {
		WAR: { STR: 2, INT: 0, MP: 0, MANA_REGEN: 0, HP: 1 },
		MNK: { STR: 2, INT: 0, MP: 0, MANA_REGEN: 0, HP: 1 },
		WIZ: { STR: 0, INT: 2, MP: 2, MANA_REGEN: 20, HP: 1 },
		MAG: { MP: 4 }, SHM: { MP: 1 }
	};
	const blend = classes => p.engine.rankUpgrades( { classes, slots: [] }, { priorities: testWeights } ).weights;
	const mixed = blend( [ 'WAR', 'MNK', 'WIZ' ] );
	assert.deepEqual( { ...mixed }, { STR: 1.8, INT: 1.5, MP: 1, MANA_REGEN: 15, HP: 1 } );
	assert.deepEqual( mixed, blend( [ 'WIZ', 'WAR', 'MNK', 'WAR' ] ) );
	assert.equal( blend( [ 'SHM', 'MAG', 'WIZ' ] ).MP, 3 );
	assert.equal( blend( [ 'WAR', 'MNK' ] ).MP, 0 );
	assert.equal( window.document.querySelector( '#eql-gear-upload' ), null );
	assert.equal( $( 'builder-status' ).textContent, '' );
	assert.doesNotMatch( window.document.body.textContent, /Compared at|Within 5%/ );
	assert.equal( $( 'class-a' ).value, 'Warrior' ); assert.equal( $( 'class-b' ).value, 'Cleric' );
	assert.equal( $( 'compare' ).value, sheet.id );
	$( 'slot' ).value = 'Head';
	await p.search();
	assert.equal( cell( 'Best' ).textContent, '+2%Best in slot' );
	assert.equal( cell( 'Tied' ).textContent, '+2%Best in slot' );
	assert.equal( cell( 'Old' ).textContent, 'EquippedBest in slot' );
	assert.equal( cell( 'Slight' ).textContent, '+1%Best in slot' );
	assert.equal( cell( 'Equal' ).textContent, '0%Best in slot' );
	assert.equal( cell( 'Lower' ).textContent, '-12%' );
	for ( const name of [ 'Restricted', 'Unknown', 'TooHigh', 'Future', 'Revamp' ] ) { assert.equal( cell( name ).textContent, '—' ); }
	const header = window.document.querySelector( 'table.sortable' ).tHead.rows[ 0 ].cells[ 1 ];
	assert.equal( header.textContent, 'Upgrade' );
	assert.deepEqual( visibleOrder( p ), [ 'Best', 'Tied', 'Slight', 'Equal', 'Old', 'Lower', 'Restricted', 'TooHigh', 'Unknown' ] );
	assert.ok( header.classList.contains( 'headerSortDown' ) );
	header.click();
	assert.ok( header.classList.contains( 'headerSortUp' ) );
	assert.ok( visibleOrder( p ).indexOf( 'Lower' ) < visibleOrder( p ).indexOf( 'Best' ) );
	header.click();
	assert.equal( visibleOrder( p )[ 0 ], 'Best' );
	const slider = $( 'list-level-control' ).querySelector( '.ils-slider' );
	slider.value = slider.max; slider.dispatchEvent( new window.Event( 'input', { bubbles: true } ) );
	await new Promise( resolve => window.requestAnimationFrame( resolve ) );
	assert.equal( cell( 'Best' ).textContent, '+2%Best in slot' );
	await checkEraCycle( p, true );
	header.previousElementSibling.click();
	assert.equal( visibleOrder( p )[ 1 ], 'Equal' );
	window.eqlEraFilter.setMode( 'off' ); await waits();
	assert.equal( visibleOrder( p )[ 1 ], 'CategoryOnly', 'Era changes preserve a manual Name sort.' );
	window.eqlEraFilter.setMode( 'on' ); await waits();
	p.supply( filtered ); $( 'stat' ).value = 'STR'; await p.search();
	assert.match( cell( 'Tiny' ).textContent, /%$/ );
	assert.equal( p.calls.filter( x => x === 'eqlcharactereffects' ).length, 2 );
	assert.equal( p.calls.filter( x => x === 'eqlplayers' ).length, 1 );
	// Worn and candidate articles can both be edited while this tab stays open.
	p.supply( fixture( { Test: head( 105 ), Top: head( 200 ), Almost: head( 190 ), Purple: head( 189 ) } ) );
	$( 'stat' ).value = '';
	await p.search();
	assert.deepEqual( visibleOrder( p ), [ 'Top', 'Almost', 'Purple', 'Test' ], 'Every new comparison starts with the biggest upgrade.' );
	assert.equal( cell( 'Test' ).textContent, '+5%' );
	assert.ok( cell( 'Test' ).classList.contains( 'eql-gear-sidegrade' ) );
	assert.ok( cell( 'Almost' ).classList.contains( 'eql-gear-best' ) );
	assert.ok( cell( 'Purple' ).classList.contains( 'eql-gear-extraordinary' ) );
	p.worn( 150 );
	await p.search();
	assert.equal( cell( 'Test' ).textContent, '-30%' );
	p.supply( fixture( { Test: head( 180 ), Top: head( 200 ) } ) );
	await p.search();
	assert.equal( cell( 'Test' ).textContent, '+20%' );
	assert.ok( cell( 'Test' ).classList.contains( 'eql-gear-significant' ) );
	// A single community edit changes the complete Fire resist row across classes.
	p.worn( 100 );
	p.supply( fixture( { Fire: head( 100 ) + '<br>SV FIRE: +10', Health: head( 120 ) } ) );
	await p.search();
	const fire = Number( cell( 'Fire' ).dataset.sortValue );
	assert.ok( fire > 0 && fire < 19 );
	assert.match( window.document.getElementById( 'eql-gear-weights' ).title, /revision 7/ );
	p.weights( policy( 2, 8 ) );
	await p.search();
	assert.ok( Math.abs( Number( cell( 'Fire' ).dataset.sortValue ) - 2 * fire ) < 1e-7 );
	assert.ok( cell( 'Fire' ).classList.contains( 'eql-gear-best' ) );
	assert.match( window.document.getElementById( 'eql-gear-weights' ).title, /revision 8/ );
	p.weights( { schemaVersion: 1, revisionId: 9, weights: {} } );
	await p.search();
	assert.equal( Number( cell( 'Fire' ).dataset.sortValue ), fire );
	assert.equal( window.document.getElementById( 'eql-gear-weights' ).textContent, 'Stat weights' );
	assert.equal( Object.keys( window.localStorage ).filter( k => k.startsWith( 'eql-equipment' ) ).length, 1 );
	assert.doesNotMatch( JSON.stringify( window.localStorage ), /Example|Old|equipment":|00000001/ );
	$( 'compare' ).value = ''; await p.search();
	assert.doesNotMatch( p.calls.at( -1 ), /compare=/ );
	assert.deepEqual( visibleOrder( p ), visibleOrder( p ).sort(), 'No comparison keeps name order.' );
	p.close();

	await checkEraSubset();
	for ( const options of [ { guest: true }, { noSheet: true } ] ) {
		p = await context( options );
		assert.equal( p.$( 'compare' ), null );
		assert.match( p.window.document.querySelector( '#eql-gear-upload' ).href, /Eye_of_Zomm_\(Tool\)#Share_a_character$/ );
		p.$( 'class-a' ).value = 'Wizard'; await p.search();
		assert.deepEqual( visibleOrder( p ), visibleOrder( p ).sort() );
		assert.doesNotMatch( p.calls.at( -1 ), /compare=/ );
		assert.equal( p.calls.length, options.guest ? 1 : 2 );
		await checkEraCycle( p, false );
		p.close();
	}
	p = await context( { delayed: true } );
	const click = await eraButton( p );
	p.$( 'slot' ).value = 'Head'; await p.search();
	assert.equal( p.row( 'Future' ).hidden, true );
	await click( 'off' );
	assert.equal( p.row( 'Future' ).hidden, false );
	p.finish(); await waits();
	assert.equal( p.cell( visibleOrder( p )[ 0 ] ).textContent, '+1900%Best in slot' );
	assert.equal( p.cell( 'Future' ).textContent, '+1900%Best in slot' );
	assert.equal( p.cell( 'Best' ).textContent, '+2%' );
	await click( 'on' );
	assert.equal( p.row( 'Future' ).hidden, true );
	assert.equal( p.cell( 'Best' ).textContent, '+2%Best in slot' );
	p.close();
	p = await context();
	const finger = p.equipment.find( e => e.slot === 'Left finger' );
	p.equipment.find( e => e.slot === 'Head' ).title = null;
	const ears = p.equipment.filter( e => e.slot.endsWith( ' ear' ) );
	ears.forEach( e => { e.title = 'Old'; } );
	// Rogue piercing weapons also have a backstab value, even without an
	// explicit item field. It must stay out of Ear and Range comparisons.
	p.$( 'class-b' ).value = 'Rogue';
	const multi = 'Slot: EAR PRIMARY SECONDARY RANGE<br>Class: ALL<br>Skill: 1H Piercing Atk Delay: 26<br>DMG: ';
	const weapons = { Old: multi + '5<br>HP: 100', Fang: multi + '10<br>HP: 90',
		Plain: 'Slot: EAR RANGE<br>Class: ALL<br>HP: 110' };
	p.supply( fixture( weapons, 'Ear' ) );
	p.$( 'slot' ).value = 'Ear'; await p.search();
	assert.equal( p.cell( 'Fang' ).textContent, '-10%' );
	assert.doesNotMatch( p.cell( 'Fang' ).title, /damage \/ delay|Combined rating/ );
	ears.forEach( e => { e.title = null; } );
	const range = p.equipment.find( e => e.slot === 'Range' );
	range.title = 'Old';
	p.supply( fixture( weapons, 'Range' ) );
	p.$( 'slot' ).value = 'Range'; await p.search();
	assert.deepEqual( visibleOrder( p ), [ 'Plain', 'Old', 'Fang' ] );
	assert.equal( p.cell( 'Fang' ).textContent, '-10%' );
	p.$( 'class-c' ).value = 'Ranger'; await p.search();
	assert.equal( visibleOrder( p )[ 0 ], 'Fang' );
	assert.match( p.cell( 'Fang' ).title, /damage \/ delay/ );
	p.$( 'class-c' ).value = '';
	p.supply( fixture( { Old: multi + '5', Fang: multi + '10' }, 'Range' ) );
	await p.search();
	assert.equal( p.cell( 'Fang' ).textContent, '0 pts' );
	assert.ok( p.cell( 'Fang' ).classList.contains( 'eql-gear-sidegrade' ) );
	p.$( 'class-b' ).value = 'Cleric';
	range.title = null;
	finger.title = 'Old';
	p.supply( fixture( { Old: 'LORE<br>Slot: FINGER<br>Class: WAR<br>HP: 100',
		Ring: 'Slot: FINGER<br>Class: WAR<br>HP: 90' }, 'Fingers' ) );
	p.$( 'slot' ).value = 'Fingers'; await p.search();
	assert.equal( visibleOrder( p )[ 0 ], 'Ring', 'Open slots start with the biggest point gain.' );
	assert.match( p.cell( 'Ring' ).title, /Right finger/ );
	assert.match( p.cell( 'Ring' ).textContent, /81 ptsBest in slot/ );
	finger.title = null; p.equipment.find( e => e.slot === 'Primary' ).title = 'Old';
	p.supply( fixture( {
		Old: 'Slot: PRIMARY<br>Class: ALL<br>Skill: 1H Blunt Atk Delay: 30<br>DMG: 9',
		Maul: 'Slot: PRIMARY<br>Class: ALL<br>Skill: 2H Blunt Atk Delay: 30<br>DMG: 12'
	}, 'Primary' ) );
	p.$( 'slot' ).value = 'Primary'; await p.search();
	assert.match( p.cell( 'Maul' ).title, /Combined rating/ );
	assert.match( p.cell( 'Maul' ).textContent, /35\.6%Best in slot/ );
	p.close();

	p = await context( { more: true } );
	assert.equal( p.$( 'compare' ).value, '' ); assert.equal( p.window.document.querySelector( 'img' ), null );
	p.$( 'compare' ).selectedIndex = 2;
	p.$( 'compare' ).dispatchEvent( new p.window.Event( 'change', { bubbles: true } ) );
	assert.equal( p.$( 'class-a' ).value, 'Wizard' ); p.close();
	for ( const options of [ { delayed: true }, { failed: true } ] ) {
		p = await context( options ); p.$( 'slot' ).value = 'Head'; await p.search();
		if ( options.delayed ) { p.config.wgUserId = 10; p.finish(); await waits(); }
		assert.equal( p.window.document.querySelector( '.eql-gear-gain' ), null );
		assert.ok( p.window.document.querySelector( '.eql-equipment-item-row' ) );
		p.close();
	}
	console.log( 'Equipment comparison passed: server projection, profiles, ranking, Immersive era toggles, filters, sort, tier independence, fallback and account isolation.' );
}
run().catch( error => { console.error( error ); process.exitCode = 1; } );

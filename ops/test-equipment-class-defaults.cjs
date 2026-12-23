'use strict';

// Synthetic Equipment_By_Class DOM. No account, network or database access.
const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const { JSDOM } = require( 'jsdom' );
const read = file => fs.readFileSync( path.join( __dirname, '..', file ), 'utf8' );
const builder = read( 'extensions/ClassSlotEquip/classslotequip-builder.js' );
const guestKey = 'eql-equipment-builder-v2';
const accountKey = guestKey + ':fixture:user:7';
const previous = {
	classA: 'Cleric', classB: 'Monk', classC: 'Berserker',
	slot: 'Two-Handed', stat: 'HP', weaponType: '2H Blunt'
};
const user = { wgUserId: 7, wgUserName: 'Example' };
const tick = () => new Promise( resolve => setImmediate( resolve ) );

async function page( { account = {}, provider, blocked = false, missingRoot = false } = {} ) {
	const { window } = new JSDOM( missingRoot ? '' : '<div id="eql-equipment-trio-builder"></div>', {
		runScripts: 'outside-only', url: 'https://example.invalid/Equipment_By_Class'
	} );
	const config = { wgWikiID: 'fixture', wgUserId: 0, wgUserName: null, ...account };
	const storage = window.localStorage;
	storage.setItem( guestKey, JSON.stringify( previous ) );
	storage.setItem( accountKey, JSON.stringify( { classA: 'Wizard', slot: 'Head', stat: 'INT' } ) );
	const before = { ...storage };
	if ( blocked ) {
		Object.defineProperty( window, 'localStorage', { get() { throw new Error( 'Unavailable' ); } } );
	}
	const requests = [];
	window.fetch = url => {
		requests.push( new URL( url, window.location.href ).searchParams );
		return new Promise( () => {} );
	};
	let handler;
	const hook = {
		add( listener ) {
			handler = listener;
			if ( provider ) { handler( provider ); }
		},
		fire( getDefaults ) {
			provider = getDefaults;
			if ( handler ) { handler( getDefaults ); }
		}
	};
	window.mediaWiki = window.mw = {
		config: { get: ( key, fallback ) => config[ key ] ?? fallback },
		hook: name => name === 'eql.equipmentClassDefaults' ? hook : { add() {} },
		util: { getUrl: title => '/' + title }
	};
	window.eval( builder );
	await tick();
	const field = id => window.document.getElementById( 'eql-equipment-' + id );
	return {
		config, hook, requests, storage, before, field, window,
		classes: () => [ 'a', 'b', 'c' ].map( letter => field( 'class-' + letter ).value ),
		edit( id, value, event = 'change' ) {
			field( id ).value = value;
			field( id ).dispatchEvent( new window.Event( event, { bubbles: true } ) );
		},
		search: () => field( 'search-button' ).click(),
		close: () => window.close()
	};
}

function loadSlider( p, preference, profiles ) {
	const lookups = [];
	p.window.mw.user = { options: { get: name => name === 'userjs-eql-amp-classes-v1' ? preference : null } };
	p.window.mw.Api = class {
		async get( params ) {
			lookups.push( params.action );
			return { eqlplayers: { characters: profiles } };
		}
	};
	p.config.wgEQLItemScalingRules = JSON.parse( read( 'extensions/ItemLevelSlider/item-scaling-rules.json' ) );
	p.window.eval( read( 'resources/lib/jquery/jquery.js' ) );
	p.window.eval( read( 'extensions/ItemLevelSlider/item-scaling-core.js' ) );
	p.window.eval( read( 'extensions/ItemLevelSlider/itemlevelslider.js' ) );
	return lookups;
}

async function main() {
	const combo = [ 'Bard', 'Warrior', 'Enchanter' ];
	let p = await page( { provider: async () => combo } );
	assert.deepEqual( p.classes(), combo, 'shared preference wins over last equipment search' );
	assert.deepEqual( { ...p.storage }, p.before, 'initialization is read-only' );
	assert.equal( p.requests.length, 0, 'loading a default never starts a search' );
	p.search();
	assert.equal( p.requests.length, 1 );
	assert.deepEqual( Object.fromEntries( p.requests[ 0 ] ), {
		eqlBuilder: '1', classA: 'Bard', classB: 'Warrior', classC: 'Enchanter',
		slot: 'Two-Handed', stat: 'HP', weaponType: '2H Blunt'
	}, 'send all three classes for ordinary union matching with the previous filters' );
	assert.deepEqual( JSON.parse( p.storage.getItem( guestKey ) ), previous );
	p.edit( 'slot', 'One-Handed' );
	assert.equal( p.field( 'weapon-type' ).value, '' );
	p.edit( 'weapon-type', '1H Piercing' );
	assert.equal( JSON.parse( p.storage.getItem( guestKey ) ).classA, 'Cleric' );
	p.edit( 'class-b', 'Rogue' );
	assert.equal( JSON.parse( p.storage.getItem( guestKey ) ).classB, 'Rogue' );
	p.edit( 'class-c', 'Rogue' );
	p.search();
	assert.equal( p.requests.length, 1, 'duplicates are still rejected' );
	assert.match( p.field( 'builder-status' ).textContent, /only once/ );
	p.close();

	// The module can also register the hook after the builder. Changing a
	// nonclass filter should not block the pending class default.
	p = await page( { account: user } );
	assert.deepEqual( p.classes(), [ 'Wizard', '', '' ] );
	assert.equal( p.field( 'slot' ).value, 'Head' );
	p.edit( 'stat', 'AC' );
	p.hook.fire( async () => [ 'Shadow Knight', 'Rogue' ] );
	await tick();
	assert.deepEqual( p.classes(), [ 'Shadow Knight', 'Rogue', '' ] );
	assert.equal( p.field( 'stat' ).value, 'AC' );
	p.edit( 'class-a', 'Paladin' );
	assert.equal( JSON.parse( p.storage.getItem( accountKey ) ).classA, 'Paladin' );
	assert.equal( p.storage.getItem( guestKey ), p.before[ guestKey ] );
	p.close();

	p = await page( { account: { wgUserId: 8, wgUserName: 'Other' } } );
	assert.deepEqual( p.classes(), [ '', '', '' ], 'no guest or other account history' );
	assert.equal( p.field( 'slot' ).value, 'Primary' );
	p.close();

	for ( const intent of [ 'input', 'change', 'search', 'logout' ] ) {
		let resolve;
		p = await page( { account: user, provider: () => new Promise( done => { resolve = done; } ) } );
		if ( intent === 'search' ) {
			p.search();
		} else if ( intent === 'logout' ) {
			p.config.wgUserId = 0;
			p.config.wgUserName = null;
			p.edit( 'stat', 'HP' );
			assert.deepEqual( { ...p.storage }, p.before );
		} else {
			p.edit( 'class-a', 'Druid', intent );
		}
		const manual = p.classes();
		resolve( combo );
		await tick();
		assert.deepEqual( p.classes(), manual, 'ignore a late response after ' + intent );
		p.close();
	}

	for ( const provider of [ undefined, async () => [], async () => [ 'Rogue', 'Rogue' ],
		async () => [ 'Not a class' ], async () => [ ...combo, 'Rogue' ],
		async () => { throw new Error( 'offline' ); } ] ) {
		p = await page( { provider } );
		assert.deepEqual( p.classes(), [ 'Cleric', 'Monk', 'Berserker' ] );
		assert.deepEqual( { ...p.storage }, p.before );
		p.close();
	}
	p = await page( { provider: async () => [ 'Druid' ], blocked: true } );
	assert.deepEqual( p.classes(), [ 'Druid', '', '' ] );
	p.search();
	assert.equal( p.requests.length, 1 );
	p.close();

	let calls = 0;
	p = await page( { provider: () => { calls++; }, missingRoot: true } );
	assert.equal( calls, 0, 'no work outside the builder' );
	p.close();

	// Exercise the actual slider's code-to-name conversion and preference lookup.
	p = await page();
	p.storage.setItem( 'ils-classes-v1:fixture:anon', 'BRD,WAR,ENC' );
	const guestRequests = loadSlider( p );
	await tick();
	assert.deepEqual( p.classes(), combo );
	assert.deepEqual( guestRequests, [] );
	p.close();

	const first = { id: '5:0000000000000001', name: 'One', server: 'Test', classes: [ 'SHD' ] };
	const second = { id: '5:0000000000000002', name: 'Two', server: 'Test', classes: [ 'MAG', 'NEC' ] };
	for ( const [ preference, profiles, expected, lookups ] of [
		[ null, [ first ], [ 'Shadow Knight', '', '' ], [ 'eqlplayers' ] ],
		[ second.id, [ first, second ], [ 'Magician', 'Necromancer', '' ], [ 'eqlplayers' ] ],
		[ null, [ first, second ], [ 'Wizard', '', '' ], [ 'eqlplayers' ] ],
		[ 'BRD,WAR,ENC', [ first ], combo, [] ],
		[ 'any', [ first ], [ 'Wizard', '', '' ], [] ]
	] ) {
		p = await page( { account: user } );
		const calls = loadSlider( p, preference, profiles );
		await tick();
		assert.deepEqual( p.classes(), expected );
		assert.deepEqual( calls, lookups );
		assert.deepEqual( { ...p.storage }, p.before );
		p.close();
	}
	console.log( 'Equipment class defaults passed both load orders, manual filters, identity and late-response checks.' );
}

main().catch( error => { console.error( error ); process.exitCode = 1; } );

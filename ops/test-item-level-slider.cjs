'use strict';

const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const { JSDOM } = require( 'jsdom' );
const source = fs.readFileSync( path.join( __dirname,
	'../extensions/ItemLevelSlider/itemlevelslider.js' ), 'utf8' );
const core = fs.readFileSync( path.join( __dirname,
	'../extensions/ItemLevelSlider/item-scaling-core.js' ), 'utf8' );
const rules = JSON.parse( fs.readFileSync( path.join( __dirname,
	'../extensions/ItemLevelSlider/item-scaling-rules.json' ), 'utf8' ) );
const jquery = fs.readFileSync( path.join( __dirname,
	'../resources/lib/jquery/jquery.js' ), 'utf8' );

function card( title, stats, neg ) {
	const marker = neg === undefined ? '' : ` data-ils-neg="${neg}"`;
	return `<div class="itemtopbg">${title}</div>
	<div class="itembg"><div class="itemdata"${marker}>${stats}</div></div>
	<div class="itembotbg"></div>`;
}

function input( window, slider, value ) {
	slider.value = String( value );
	slider.dispatchEvent( new window.Event( 'input', { bubbles: true } ) );
}

function stepUp( wrapper, count ) {
	for ( let i = 0; i < count; i++ ) {
		wrapper.querySelector( '.ils-step-up' ).click();
	}
}

function accuracyText( root ) {
	const value = root.querySelector( '.ils-accuracy-value' );
	assert.ok( value, 'Accuracy has a numeric span' );
	return value.textContent + ( value.nextSibling ? value.nextSibling.textContent : '' );
}

async function checkClassPreferences() {
	const key = 'userjs-eql-amp-classes-v1', local = 'ils-classes-v1:fixture:anon';
	const one = { id: '75:0123456789abcdef', name: 'One', server: 'Test', classes: [ 'NEC', 'WAR' ] };
	const two = { id: '75:fedcba9876543210', name: 'Two', server: 'Test', classes: [ 'MNK', 'WAR' ] };
	const tick = () => new Promise( resolve => setTimeout( resolve, 0 ) );
	const saved = new Map();
	async function page( user, sheets = [], { fail = false, guest = 'MNK' } = {} ) {
		const { window } = new JSDOM( '', { url: 'https://fixture.invalid', runScripts: 'outside-only' } );
		const config = { wgEQLItemScalingRules: rules, wgWikiID: 'fixture', wgUserId: user ? 75 : 0, wgUserName: user };
		const requests = [], writes = [];
		window.localStorage.setItem( local, guest );
		window.mw = window.mediaWiki = {
			config: { get: ( k, fallback ) => config[ k ] ?? fallback },
			user: { options: { get: k => saved.get( k ), set: ( k, v ) => saved.set( k, v ) } },
			Api: class {
				async get( args ) {
					requests.push( args );
					if ( args.action === 'eqlplayers' ) {
						assert.equal( args.myclasses, 1 );
						assert.equal( args.assert, 'user' );
						assert.equal( args.assertuser, user );
						return { eqlplayers: { characters: await sheets } };
					}
					assert.equal( args.action, 'eqlamplificationdonors' );
					return { eqlamplificationdonors: { items: [
						{ title: 'Rod', slots: [ 'PRIMARY' ], stats: { DMG: 60, DELAY: 40 }, classes: [ 'NEC' ] },
						{ title: 'Staff', slots: [ 'PRIMARY' ], stats: { DMG: 50, DELAY: 50 }, classes: [ 'MNK' ] }
					] } };
				}
				async saveOption( k, v, args ) {
					writes.push( [ k, v, args.assert, args.assertuser ] );
					if ( fail ) { throw new Error( 'offline' ); }
				}
			}
		};
		window.eval( jquery );
		window.eval( core );
		window.eval( source );
		const q = selector => window.document.querySelector( selector );
		window.document.body.innerHTML = card( '<div class="itemtitle">Hammer</div>',
			'Slot: PRIMARY<br>DMG: 4<br>Delay: 60<br>Class: WAR MNK NEC' );
		window.eqlItemLevelSliderRefresh( window.document );
		input( window, q( '.ils-slider' ), 10000 );
		assert.equal( requests.length, 0, 'no profile lookup before activation' );
		q( '.ils-amplified' ).click();
		await tick();
		return {
			q, config, requests, writes, window, close: () => window.close(),
			codes: () => Array.from( window.document.querySelectorAll( '.ils-donor-class:checked' ), n => n.value ),
			box: code => Array.from( window.document.querySelectorAll( '.ils-donor-class' ) ).find( n => n.value === code )
		};
	}
	let p = await page( null );
	assert.deepEqual( p.codes(), [ 'MNK' ] );
	p.box( 'WAR' ).click();
	assert.equal( p.window.localStorage.getItem( local ), 'WAR,MNK' );
	assert.equal( p.q( '.ils-class-body' ).hidden, false );
	p.box( 'NEC' ).focus();
	p.box( 'NEC' ).click();
	assert.equal( p.q( '.ils-class-body' ).hidden, true, 'third click immediately collapses the grid' );
	assert.equal( p.window.document.activeElement, p.q( '.ils-class-toggle' ) );
	assert.equal( p.q( '.ils-class-toggle' ).getAttribute( 'aria-expanded' ), 'false' );
	assert.equal( p.q( '.ils-class-toggle span' ).textContent, 'WAR / MNK / NEC' );
	const stored = p.window.localStorage.getItem( local );
	assert.equal( p.requests.length, 1 );
	assert.equal( p.writes.length, 0 );
	p.close();
	p = await page( null, [], { guest: stored } );
	assert.equal( p.q( '.ils-class-body' ).hidden, true, 'returning guest sees the summary' );
	p.q( '.ils-class-toggle' ).click();
	assert.equal( p.q( '.ils-class-body' ).hidden, false );
	p.box( 'NEC' ).click();
	assert.equal( p.q( '.ils-class-body' ).hidden, false );
	p.box( 'SHD' ).click();
	assert.equal( p.q( '.ils-class-body' ).hidden, true );
	assert.equal( p.q( '.ils-class-toggle span' ).textContent, 'WAR / SHD / MNK' );
	p.close();

	p = await page( 'Owner', [ { ...one, classes: [ 'WAR', 'MNK', 'NEC' ] } ] );
	assert.equal( p.q( '.ils-class-body' ).hidden, true, 'single complete character starts collapsed' );
	assert.equal( p.q( '.ils-class-toggle span' ).textContent, 'WAR / MNK / NEC' );
	assert.equal( p.writes.length, 0 );
	p.close();
	saved.set( key, 'WAR,MNK,NEC' );
	p = await page( 'Owner', [ one ] );
	assert.equal( p.q( '.ils-class-body' ).hidden, true, 'account preference starts collapsed' );
	p.close();
	saved.clear();

	p = await page( 'Owner', [ one ] );
	assert.deepEqual( p.codes(), [ 'WAR', 'NEC' ] );
	assert.equal( p.q( '.ils-donor-select' ).value, 'Rod' );
	assert.equal( p.writes.length, 0, 'automatic defaults are read only' );
	p.box( 'NEC' ).click();
	await tick();
	assert.deepEqual( p.writes, [ [ key, 'WAR', 'user', 'Owner' ] ] );
	assert.equal( p.window.localStorage.getItem( local ), 'MNK' );
	p.close();

	p = await page( 'Owner', [ one ] );
	assert.deepEqual( p.codes(), [ 'WAR' ], 'manual combination wins on next page' );
	p.q( '.ils-clear' ).click();
	await tick();
	p.close();
	p = await page( 'Owner', [ one ] );
	assert.deepEqual( p.codes(), [], 'explicit Any overrides a single character' );
	p.close();
	saved.clear();
	p = await page( 'Owner', [ one, two ] );
	assert.deepEqual( p.codes(), [], 'no guessing or merging multiple characters' );
	p.q( '.ils-characters button:last-child' ).click();
	await tick();
	assert.equal( saved.get( key ), two.id );
	assert.equal( p.q( '.ils-donor-select' ).value, 'Staff' );
	p.close();
	p = await page( 'Owner', [ { ...two, classes: [ 'WAR', 'NEC' ] }, one ] );
	assert.deepEqual( p.codes(), [ 'WAR', 'NEC' ], 'follow the selected character on reupload' );
	p.close();

	saved.clear();
	let reply;
	p = await page( 'Owner', new Promise( resolve => { reply = resolve; } ), { fail: true } );
	p.box( 'MNK' ).click();
	reply( [ one ] );
	await tick();
	assert.deepEqual( p.codes(), [ 'MNK' ], 'late profile cannot replace a manual change' );
	assert.match( p.q( '.ils-class-notice' ).textContent, /could not be saved/ );
	assert.equal( p.window.localStorage.getItem( local ), 'MNK' );
	assert.equal( saved.size, 0 );
	p.close();

	p = await page( 'Owner', new Promise( resolve => { reply = resolve; } ) );
	p.config.wgUserName = 'Other';
	reply( [ one ] );
	await tick();
	assert.equal( p.q( '.ils-characters button' ), null );
	p.box( 'WAR' ).click();
	assert.equal( p.writes.length, 0 );
	p.close();
	console.log( 'Amplification class preferences passed guest isolation, saved choices, profile changes and late replies.' );
}

async function main() {
	await checkClassPreferences();
	const dom = new JSDOM( '', { url: 'https://example.invalid', runScripts: 'outside-only' } );
	const { window } = dom;
	const hooks = {};
	window.mediaWiki = {
		config: { get: ( key, fallback ) => key === 'wgEQLItemScalingRules' ? rules : fallback },
		hook: name => ( { add: callback => { hooks[ name ] = callback; } } )
	};
	window.eval( jquery );
	window.mw = window.mediaWiki;
	window.eval( core );
	window.eval( source );

	// Synthetic stats retain the item-template structure without using wiki data.
	const cases = [
		{ title: 'Bow', stats: 'Slot: RANGE<br>Skill: Archery Atk Delay: 40<br>DMG: 20<br>WT: 2.0 Range: 100 Size: LARGE', base: 100, scalable: true },
		{ title: 'Throwing weapon', stats: 'Slot: RANGE<br>Skill: Throwing Atk Delay: 20<br>DMG: 20<br>Range: 40', base: 40, scalable: true },
		{ title: 'Throwingv2 weapon', stats: 'Slot: RANGE AMMO<br>Skill: Throwingv2 Atk Delay: 20<br>DMG: 20<br>Range: 20', base: 20, scalable: true },
		{ title: 'Zero-range bow', stats: 'Slot: RANGE<br>Skill: Archery Atk Delay: 40<br>DMG: 20<br>Range: 0', base: 0, scalable: true },
		{ title: 'Negative range penalty', stats: 'Slot: RANGE<br>DMG: 20<br>Range: -10', base: -10, scalable: true },
		{ title: 'Multiple slots', stats: 'Slot: PRIMARY SECONDARY RANGE<br>Skill: Throwing Atk Delay: 20<br>DMG: 20<br>Range: 30', base: 30, scalable: true },
		{ title: 'Formatted slots', stats: 'Slot:&nbsp;<a href="/synthetic-primary">PRIMARY</a> <a href="/synthetic-range">RANGE</a><br>Skill: Throwing Atk Delay: 20<br>DAMAGE: 20<br>Range: +25', base: 25, scalable: true, sign: '+' },
		{ title: 'Throwingv1 weapon', stats: 'Slot: RANGE<br>Skill: Throwingv1 Atk Delay: 20<br>DMG: 20<br>Range: 30', base: 30, scalable: true },
		{ title: 'Throwable blunt weapon', stats: 'Slot: PRIMARY RANGE<br>Skill: 2H Blunt Atk Delay: 20<br>DMG: 20<br>Range: 40', base: 40, scalable: true },
		{ title: 'Throwable piercing weapon', stats: 'Slot: PRIMARY SECONDARY RANGE<br>Skill: Piercing Atk Delay: 20<br>DMG: 20<br>Range: 20', base: 20, scalable: true },
		{ title: 'Ranged weapon without skill', stats: 'Slot: RANGE<br>DMG: 20<br>Range: 60', base: 60, scalable: true },
		{ title: 'Ammo', stats: 'Slot: AMMO<br>DMG: 20<br>Range: 50', base: 50, scalable: true },
		{ title: 'Ammo without weapon damage', stats: 'Slot: AMMO<br>Range: 0', base: 0, scalable: true },
		{ title: 'Range accessory', stats: 'Slot: RANGE<br>AC: 5', scalable: false },
		{ title: 'Elemental damage only', stats: 'Slot: RANGE<br>Cold DMG: 20', scalable: false },
		{ title: 'Melee weapon', stats: 'Slot: PRIMARY SECONDARY<br>Skill: 1H Slashing Atk Delay: 20<br>DMG: 20', scalable: false }
	];

	for ( const test of cases ) {
		window.localStorage.clear();
		window.document.body.innerHTML = card( test.title, test.stats );
		window.eqlItemLevelSliderRefresh( window.document );
		const wrapper = window.document.querySelector( '.ils-item-wrapper' );
		const item = wrapper.querySelector( '.itemdata' );
		const slider = wrapper.querySelector( '.ils-slider' );
		const range = item.querySelector( '.ils-stat[data-ils-stat="RANGE"]' );
		const damage = item.querySelector( '.ils-stat[data-ils-stat="DMG"]' );
		assert.equal( Boolean( range ), test.scalable, `${test.title}: range eligibility` );
		assert.equal( wrapper.querySelectorAll( '.ils-slider' ).length, 1 );
		const instrumentedHtml = item.innerHTML;
		const originalPosition = slider.value;
		slider.dispatchEvent( new window.CustomEvent( 'eql-tutorial-preview', { detail: { full: 4, fraction: 8 } } ) );
		assert.equal( slider.getAttribute( 'aria-valuetext' ), '4 + 8/16' );
		slider.value = originalPosition;
		slider.dispatchEvent( new window.CustomEvent( 'eql-tutorial-preview' ) );
		assert.equal( item.innerHTML, instrumentedHtml );
		assert.equal( window.localStorage.getItem( 'ils-default-level-v2' ), null );

		function check( full, label, expectedDamage ) {
			assert.equal( wrapper.querySelector( '.ils-level-display' ).textContent, label, test.title );
			if ( range ) {
				const expected = test.base <= 0 ? test.base : test.base + 10 * full;
				assert.equal( range.textContent, `${test.sign || ''}${expected}`, `${test.title}: rank ${label}` );
				assert.equal( Number( range.dataset.ilsBase ), Math.abs( test.base ), `${test.title}: original range` );
				assert.equal( Number( range.dataset.ilsCurrentValue ), expected, test.title );
				assert.equal( range.classList.contains( 'ils-modified' ), full > 0 && test.base > 0, test.title );
			} else {
				assert.doesNotMatch( item.textContent, /\bRange:/i, `${test.title}: no invented range field` );
			}
			if ( damage ) {
				assert.equal( Number( damage.textContent ), expectedDamage, `${test.title}: weapon damage` );
			}
			if ( test.title === 'Elemental damage only' ) {
				assert.match( item.textContent, /Cold DMG: 20/ );
				assert.equal( damage, null );
			}
		}

		check( 0, '0', 20 );
		stepUp( wrapper, 1 );
		check( 1, '1 + 0/2', 22 );
		stepUp( wrapper, 1 );
		check( 1, '1 + 1/2', 23 );
		stepUp( wrapper, 1 );
		check( 2, '2 + 0/4', 24 );
		stepUp( wrapper, 3 );
		check( 2, '2 + 3/4', 25 );
		stepUp( wrapper, 9 );
		check( 4, '4 + 0/16', 28 );
		input( window, slider, slider.value );
		window.eqlItemLevelSliderRefresh( wrapper );
		check( 4, '4 + 0/16', 28 );
		assert.equal( wrapper.querySelectorAll( '.ils-slider' ).length, 1, `${test.title}: idempotent refresh` );
		input( window, slider, 10000 );
		check( 11, '11', 42 );
		wrapper.querySelector( '.ils-step-down' ).click();
		check( 10, '10', 40 );
		wrapper.querySelector( '.ils-step-down' ).click();
		check( 9, '9 + 511/512', 39 );
		input( window, slider, 0 );
		check( 0, '0', 20 );
		assert.equal( item.innerHTML, instrumentedHtml, `${test.title}: rank zero restoration` );
	}

	// Independent screenshot regressions reach the DOM through the shared engine.
	for ( const test of [
		{ title: 'Fractional HP truncation', key: 'HP', base: 50, full: 5, fraction: 4, expected: 75 },
		{ title: 'Fractional armor truncation', key: 'AC', base: 14, full: 6, fraction: 5, expected: 22 },
		{ title: 'Fractional HP progress', key: 'HP', base: 50, full: 4, fraction: 4, expected: 71 }
	] ) {
		window.localStorage.setItem( 'ils-default-level-v2', JSON.stringify( { full: test.full, fraction: test.fraction } ) );
		window.document.body.innerHTML = card( test.title, `${test.key}: ${test.base}` );
		window.eqlItemLevelSliderRefresh( window.document );
		const wrapper = window.document.querySelector( '.ils-item-wrapper' );
		const stat = wrapper.querySelector( `[data-ils-stat="${test.key}"]` );
		assert.equal( stat.textContent, String( test.expected ), `${test.title}: observed integer value` );
		assert.equal( wrapper.querySelector( '.ils-level-display' ).textContent,
			`${test.full} + ${test.fraction}/${2 ** test.full}`, `${test.title}: exact progress retained` );
		window.eqlItemLevelSliderRefresh( wrapper );
		assert.equal( stat.textContent, String( test.expected ), `${test.title}: refresh cannot scale twice` );
		input( window, wrapper.querySelector( '.ils-slider' ), 0 );
		assert.equal( stat.textContent, String( test.base ), `${test.title}: base restoration` );
	}

	// One saved rank can apply to mixed article and equipment cards. Neg stays per item.
	window.localStorage.setItem( 'ils-default-level-v2', '{"full":5,"fraction":0}' );
	const penalties = 'STR: -4 HP: -25 AC: +25 DEX: 0<br>SV VOID: -25<br>HP Regen: -2 Haste: -5%';
	window.document.body.innerHTML = card( 'Amplify', penalties, '1' ) +
		card( 'Reduce', penalties, '0' ) + card( 'Legacy', penalties );
	hooks[ 'wikipage.content' ]( window.jQuery( window.document.body ) );
	const [ amplify, reduce, legacy ] = window.document.querySelectorAll( '.ils-item-wrapper' );
	const statValues = root => Array.from( root.querySelectorAll( '.ils-stat' ), stat => stat.textContent );
	assert.deepEqual( statValues( amplify ), [ '-9', '-37', '+37', '0', '-25', '-2', '-5' ] );
	for ( const ordinary of [ reduce, legacy ] ) {
		assert.deepEqual( statValues( ordinary ), [ '0', '-13', '+37', '0', '-25', '-2', '-5' ] );
	}
	stepUp( amplify, 16 );
	window.eqlItemLevelSliderRefresh( window.document );
	assert.deepEqual( statValues( amplify ), [ '-9', '-38', '+38', '0', '-25', '-2', '-5' ] );
	const hp = amplify.querySelector( '[data-ils-stat="HP"]' );
	assert.equal( hp.dataset.ilsCurrentValue, '-38', 'equipment table gets the signed value' );
	assert.equal( hp.classList.contains( 'ils-modified' ), true );
	assert.equal( reduce.querySelector( '[data-ils-stat="HP"]' ).textContent, '-13', 'one slider cannot change another card' );
	input( window, amplify.querySelector( '.ils-slider' ), 0 );
	assert.deepEqual( statValues( amplify ), [ '-4', '-25', '+25', '0', '-25', '-2', '-5' ] );
	assert.equal( hp.classList.contains( 'ils-modified' ), false );

	// A +11 name does not imply an occupied Amplification slot.
	window.localStorage.clear();
	window.document.body.innerHTML = card( 'Synthetic bow',
		'Slot: RANGE<br>Atk Delay: 60<br>DMG: 45<br>HP: 50 STR: 5<br>Range: 200' );
	window.eqlItemLevelSliderRefresh( window.document );
	const bow = window.document.querySelector( '.ils-item-wrapper' );
	const box = bow.querySelector( '.ils-amplified' );
	assert.ok( box.disabled && box.parentNode.hidden );
	input( window, bow.querySelector( '.ils-slider' ), 10000 );
	assert.ok( !box.disabled && !box.checked && !box.parentNode.hidden );
	assert.equal( bow.querySelector( '.ils-void-resist' ).textContent, 'SV VOID: +11' );
	assert.equal( bow.querySelector( '[data-ils-stat="DMG"]' ).textContent, '94' );
	box.click();
	assert.equal( bow.querySelector( '[data-ils-stat="DMG"]' ).textContent, '103' );
	assert.equal( bow.querySelector( '.ils-ratio-value' ).textContent, '(1.717)' );
	assert.equal( bow.querySelector( '.ils-void-resist' ).textContent, 'SV VOID: +13' );
	assert.equal( accuracyText( bow ), '+27.5%' );
	assert.equal( bow.querySelector( '.ils-amp-bonus' ).textContent, ' +1' );
	assert.equal( bow.querySelector( '[data-ils-stat="STR"]' ).dataset.ilsCurrentValue, '17' );
	bow.querySelector( '.ils-step-down' ).click();
	assert.ok( box.disabled && box.parentNode.hidden );
	assert.equal( bow.querySelector( '[data-ils-stat="DMG"]' ).textContent, '90' );
	stepUp( bow, 1 );
	box.click();
	assert.equal( bow.querySelector( '[data-ils-stat="DMG"]' ).textContent, '94' );

	// Exercise a donor lookup, including a late response after a reset.
	window.localStorage.clear();
	window.document.body.innerHTML = card( 'Host',
		'Slot: PRIMARY, RANGE<br>Delay: 40<br>DMG: 15<br>SV DISEASE: +25<br>Class: WAR, RNG' );
	window.eqlItemLevelSliderRefresh( window.document );
	const host = window.document.querySelector( '.ils-item-wrapper' );
	const picker = host.querySelector( '.ils-donor' );
	const query = picker.querySelector( 'input' );
	const wait = ms => new Promise( resolve => window.setTimeout( resolve, ms ) );
	let reply;
	window.mediaWiki.Title = { newFromText: title => ( { getNamespaceId: () => title.includes( ':' ) ? 10 : 0 } ) };
	window.mediaWiki.Api = class {
		get( params ) {
			if ( params.action === 'query' ) {
				assert.equal( params.psnamespace, 0 );
				return Promise.resolve( { query: { prefixsearch: [ { ns: 0, title: 'Donor' } ] } } );
			}
			assert.equal( params.page, 'Donor' );
			return new Promise( resolve => { reply = resolve; } );
		}
	};
	const donorPage = { parse: { title: 'Donor', text: card( '<div class="itemtitle">Donor</div>',
		'Slot: PRIMARY<br>Atk Delay: 21<br>DMG: 12<br>STR: +8 WIS: +8 HP: +50<br>Bane DMG: 80<br>Recast Delay: 300<br>Class: RNG' ) } };
	async function lookup() {
		input( window, query, 'Do' );
		await wait( 270 );
		picker.querySelector( '.ils-choices button' ).click();
	}
	const hostDamage = () => host.querySelector( '[data-ils-stat="DMG"]' ).textContent;
	input( window, host.querySelector( '.ils-slider' ), 10000 );
	assert.ok( picker.hidden );
	assert.equal( hostDamage(), '31' );
	host.querySelector( '.ils-amplified' ).click();
	assert.equal( hostDamage(), '34' );
	assert.ok( !picker.hidden );
	await lookup();
	reply( donorPage );
	await wait( 0 );
	assert.equal( hostDamage(), '36' );
	assert.match( picker.textContent, /34 → 36 DMG .*Ratio 0\.9 .*RNG/ );
	assert.match( host.querySelector( '.ils-extra' ).textContent, /HP: \+10/ );
	assert.equal( host.querySelectorAll( '.ils-extra .ils-amp-bonus' ).length, 2 );
	assert.equal( host.querySelector( '[data-ils-stat="SV_DISEASE"]' ).textContent, '+52' );
	assert.equal( host.querySelector( '.ils-void-resist' ).textContent, 'SV VOID: +2' );
	assert.match( host.querySelector( '.itemdata' ).textContent, /Class: RNG/ );
	assert.match( picker.textContent, /Primary only/ );
	assert.match( host.querySelector( '.itemdata' ).textContent, /Slot: PRIMARYDelay/ );
	const manualBox = code => Array.from( picker.querySelectorAll( '.ils-donor-class' ) ).find( b => b.value === code );
	manualBox( 'WAR' ).click();
	manualBox( 'SHM' ).click();
	assert.match( picker.textContent, /RNG only\. No match/ );
	assert.equal( hostDamage(), '34', 'class change removes invalid manual stats immediately' );
	assert.equal( host.querySelector( '.ils-extra' ), null );
	assert.match( host.querySelector( '.itemdata' ).textContent, /Class: WAR, RNG/ );
	assert.match( host.querySelector( '.itemdata' ).textContent, /Slot: PRIMARY, RANGE/ );
	manualBox( 'RNG' ).click();
	assert.equal( hostDamage(), '36' );
	picker.querySelector( '.ils-class-toggle' ).click();
	picker.querySelector( '.ils-clear' ).click();
	for ( const [ replacement, message ] of [
		[ 'Slot: SECONDARY', /No shared weapon slot/ ], [ 'Range: 200', /Donor slots unavailable/ ],
		[ 'Slot: AMMO', /Donor slots unavailable/ ], [ 'Slot: PRIMARY<br>Slot: RANGE', /Donor slots unavailable/ ]
	] ) {
		await lookup();
		reply( { parse: { title: 'Donor', text: donorPage.parse.text.replace( 'Slot: PRIMARY', replacement ) } } );
		await wait( 0 );
		assert.match( picker.textContent, message );
		assert.equal( hostDamage(), '34' );
		assert.match( host.querySelector( '.itemdata' ).textContent, /Slot: PRIMARY, RANGE/ );
		assert.equal( host.querySelector( '.ils-extra' ), null );
	}
	for ( const [ replacement, message ] of [ [ 'Class: SHM', /No shared class/ ], [ '', /Donor classes unavailable/ ] ] ) {
		await lookup();
		reply( { parse: { title: 'Donor', text: donorPage.parse.text.replace( 'Class: RNG', replacement ) } } );
		await wait( 0 );
		assert.match( picker.textContent, message );
		assert.equal( hostDamage(), '34' );
		assert.equal( host.querySelector( '.ils-extra' ), null );
	}
	await lookup();
	reply( { parse: { title: 'Donor', text: donorPage.parse.text.repeat( 2 ) } } );
	await wait( 0 );
	assert.match( picker.textContent, /No single weapon/ );
	assert.equal( hostDamage(), '34' );
	assert.equal( host.querySelector( '.ils-extra' ), null );
	await lookup();
	picker.querySelector( '.ils-self' ).click();
	reply( donorPage );
	await wait( 0 );
	assert.equal( hostDamage(), '34' );
	assert.equal( query.value, '' );
	host.querySelector( '.ils-amplified' ).click();
	assert.ok( picker.hidden );
	assert.equal( hostDamage(), '31' );

	// The recommendation catalog is shared, but each open item's choice is independent.
	window.localStorage.clear();
	const weapon = ( name, classes, stats = 'Delay: 40<br>DMG: 15<br>SV DISEASE: +25' ) =>
		card( '<div class="itemtitle">' + name + '</div>', 'Slot: PRIMARY<br>' + stats + '<br>Class: ' + classes + '<br>Race: ALL' );
	const open = wrapper => {
		input( window, wrapper.querySelector( '.ils-slider' ), 10000 );
		wrapper.querySelector( '.ils-amplified' ).click();
	};
	const choose = ( field, value ) => {
		field.value = value;
		field.dispatchEvent( new window.Event( 'change', { bubbles: true } ) );
	};
	const damageOf = wrapper => wrapper.querySelector( '[data-ils-stat="DMG"]' ).textContent;
	const selectOf = wrapper => wrapper.querySelector( '.ils-donor-select' );
	const classBox = ( wrapper, code ) => Array.from( wrapper.querySelectorAll( '.ils-donor-class' ) )
		.find( field => field.value === code );
	const checked = wrapper => Array.from( wrapper.querySelectorAll( '.ils-donor-class:checked' ), field => field.value );
	const messages = wrapper => wrapper.querySelector( '.ils-estimate' ).textContent;
	let calls = 0, resolveIndex;
	window.mediaWiki.Api = class {
		get( params ) {
			assert.equal( params.action, 'eqlamplificationdonors' );
			assert.equal( params.formatversion, 2 );
			calls++;
			if ( calls === 1 ) { return Promise.reject( new Error( 'temporarily unavailable' ) ); }
			return new Promise( resolve => { resolveIndex = resolve; } );
		}
	};
	window.document.body.innerHTML = weapon( 'Offline', 'WAR' ) + weapon( 'Host', 'WAR, RNG' ).replace( 'Slot: PRIMARY', 'Slot: PRIMARY SECONDARY' ) +
		weapon( 'Heavy', 'WAR SHD MNK SHM NEC', 'Delay: 60<br>DMG: 4' ) +
		weapon( 'Tie', 'SHD', 'Delay: 22<br>DMG: 18' ) + weapon( 'Universal', 'ALL EXCEPT WAR RNG' ) +
		weapon( 'Bardic weapon', 'BRD ROG ENC' ) +
		'<div class="eql-equipment-builder-results">' + weapon( 'List', 'WAR' ) + '</div>' +
		'<div id="itemHoverContainer">' + weapon( 'Hover', 'WAR' ) + '</div>';
	window.eqlItemLevelSliderRefresh( window.document );
	const [ offline, sword, heavy, tied, universal, bard, list, hover ] = window.document.querySelectorAll( '.ils-item-wrapper' );
	for ( const wrapper of [ list, hover ] ) {
		open( wrapper );
		assert.equal( wrapper.querySelector( '.ils-donor' ), null );
		assert.equal( damageOf( wrapper ), '34' );
	}
	assert.equal( calls, 0 );
	open( offline );
	await wait( 0 );
	assert.ok( offline.querySelector( '.ils-donor input[type=search]' ) );
	assert.equal( damageOf( offline ), '34' );
	open( sword );
	open( heavy );
	heavy.querySelector( '.ils-amplified' ).click();
	assert.equal( calls, 2 );
	const maul = { title: 'Maul', stats: { DMG: 51, DELAY: 53, STR: 5 }, slots: [ 'PRIMARY' ],
		classes: [ 'WAR', 'SHD' ], iconUrl: '/images/maul.png' };
	const blade = { title: 'Blade', slots: [ 'SECONDARY', 'RANGE' ], stats: { DMG: 12, DELAY: 21, HP: 50 }, classes: [ 'RNG' ] };
	resolveIndex( { eqlamplificationdonors: { items: [
		maul, blade,
		{ title: 'Bow', stats: { DMG: 99, DELAY: 10 }, classes: [ 'WAR' ], slots: [ 'RANGE' ] },
		{ title: 'Unverified', stats: { DMG: 99, DELAY: 10 }, classes: [ 'WAR' ] },
		{ title: 'Rod', slots: [ 'PRIMARY' ], stats: { DMG: 60, DELAY: 40 }, classes: [ 'NEC' ] },
		{ title: 'Restricted', slots: [ 'PRIMARY' ], stats: { DMG: 40, DELAY: 40 }, classes: [ 'SHM', 'ROG', 'BER' ] },
		{ title: 'Twin', slots: [ 'PRIMARY', 'SECONDARY' ], stats: { DMG: 12, DELAY: 21 }, classes: [ 'RNG' ] },
		{ title: 'Slow', slots: [ 'PRIMARY' ], stats: { DMG: 4, DELAY: 60 }, classes: [ 'WAR' ], iconUrl: 'https://untrusted.invalid/not-a-local-icon' },
		{ ...maul, title: 'Host' }, { ...maul, title: 'Event', event: true },
		{ ...maul, title: 'Ammo', slots: [ 'AMMO' ] }, { ...maul, title: 'Unknown', classes: [] }
	] } } );
	await wait( 0 );
	assert.equal( damageOf( heavy ), '8', 'a delayed response cannot reactivate a disabled card' );
	assert.deepEqual( checked( sword ), [] );
	assert.equal( sword.querySelectorAll( 'input.ils-donor-class' ).length, 16 );
	assert.equal( selectOf( sword ).options.length, 5, 'Any considers all allowed classes once' );
	classBox( sword, 'WAR' ).click();
	assert.deepEqual( Array.from( selectOf( sword ).options, option => option.value ), [ '', 'Maul', 'Slow' ] );
	assert.equal( selectOf( sword ).value, 'Maul' );
	assert.equal( sword.querySelector( '.ils-donor-choice span' ).textContent, 'Maul' );
	assert.equal( damageOf( sword ), '39' );
	assert.match( messages( sword ), /34 → 39 DMG.*\+5 DMG \(\+14\.7%\).*Ratio 0\.975.*Usable by WAR only/ );
	assert.match( selectOf( sword ).selectedOptions[ 0 ].textContent, /WAR only · Primary only/ );
	assert.match( sword.querySelector( '.itemdata' ).textContent, /Slot: PRIMARYDelay/ );
	assert.equal( sword.querySelector( '.itemdata' ).textContent.match( /Class: (.*?)Race/ )[ 1 ], 'WAR' );
	assert.match( messages( sword ), /\+1 Heroic STR.*−5 SV Disease/ );
	assert.equal( sword.querySelector( '.ils-donor img' ).src, 'https://example.invalid/images/maul.png' );
	choose( selectOf( sword ), 'Slow' );
	assert.equal( damageOf( sword ), '32' );
	assert.match( messages( sword ), /−2 DMG/ );
	assert.ok( sword.querySelector( '.ils-donor img' ).hidden );
	classBox( sword, 'RNG' ).click();
	assert.deepEqual( checked( sword ), [ 'WAR', 'RNG' ] );
	assert.equal( selectOf( sword ).value, 'Maul', 'best from either selected class' );
	classBox( sword, 'WAR' ).click();
	assert.equal( selectOf( sword ).value, 'Blade', 'equal damage favors more HP' );
	assert.match( messages( sword ), /RNG only · Secondary only/ );
	assert.match( sword.querySelector( '.itemdata' ).textContent, /Slot: SECONDARYDelay/ );
	assert.match( sword.querySelector( '.ils-donor-head' ).textContent, /Tied for best/ );
	assert.equal( damageOf( sword ), '36' );
	assert.match( messages( sword ), /\+10 HP/ );
	assert.equal( sword.querySelector( '.ils-ratio-value' ).textContent, '(0.9)' );
	sword.querySelector( '.ils-self' ).click();
	assert.equal( sword.querySelector( '.ils-donor-choice span' ).textContent, 'Own amplification' );
	assert.match( sword.querySelector( '.itemdata' ).textContent, /Slot: PRIMARY SECONDARYDelay/ );
	assert.equal( damageOf( sword ), '34' );
	assert.equal( sword.querySelector( '.ils-extra' ), null );
	sword.querySelector( '.ils-self' ).click();
	assert.equal( damageOf( sword ), '36' );
	heavy.querySelector( '.ils-amplified' ).click();
	open( tied );
	open( universal );
	await wait( 0 );
	assert.deepEqual( checked( heavy ), [ 'RNG' ], 'dynamic cards share the selection' );
	assert.match( heavy.querySelector( '.ils-no-match' ).textContent, /No matching class/ );
	assert.equal( damageOf( heavy ), '9', 'no incompatible recommendation' );
	classBox( heavy, 'NEC' ).click();
	assert.equal( selectOf( heavy ).value, 'Rod' );
	assert.equal( damageOf( heavy ), '26' );
	assert.match( messages( heavy ), /9 → 26 DMG.*\+17 DMG \(\+188\.9%\)/ );
	assert.equal( damageOf( sword ), '36' );
	assert.deepEqual( checked( sword ), [ 'RNG', 'NEC' ] );
	classBox( tied, 'SHD' ).click();
	assert.ok( sword.querySelector( '.ils-class-body' ).hidden );
	sword.querySelector( '.ils-class-toggle' ).click();
	assert.equal( classBox( sword, 'WAR' ).disabled, true, 'cannot exceed three classes' );
	assert.equal( classBox( heavy, 'NEC' ).disabled, false );
	assert.equal( selectOf( heavy ).value, 'Rod', 'NEC beats SHD on this host' );
	assert.equal( selectOf( tied ).value, '', 'ties with own keep the host' );
	assert.equal( damageOf( tied ), '41' );
	choose( selectOf( tied ), 'Maul' );
	assert.match( messages( tied ), /Same damage as own/ );
	assert.deepEqual( Array.from( selectOf( universal ).options, opt => opt.value ), [ '', 'Rod', 'Host', 'Maul' ] );
	assert.deepEqual( checked( universal ), [ 'RNG', 'SHD', 'NEC' ] );
	classBox( sword, 'NEC' ).click();
	assert.equal( selectOf( heavy ).value, 'Host', 'removing NEC reranks every open weapon' );
	assert.equal( selectOf( tied ).value, 'Maul', 'unchanged eligible classes keep the manual comparison' );
	assert.ok( !tied.querySelector( '.ils-class-body' ).hidden );
	tied.querySelector( '.ils-clear' ).click();
	assert.deepEqual( checked( sword ), [] );
	assert.equal( selectOf( heavy ).value, 'Rod' );
	open( bard );
	await wait( 0 );
	const bardLine = () => bard.querySelector( '.itemdata' ).textContent.match( /Class: (.*?)Race/ )[ 1 ];
	assert.equal( selectOf( bard ).value, 'Restricted' );
	assert.equal( bardLine(), 'ROG' );
	for ( const code of [ 'BRD', 'WAR', 'ENC' ] ) { classBox( bard, code ).click(); }
	assert.deepEqual( Array.from( selectOf( bard ).options, o => o.value ), [ '' ] );
	assert.equal( bardLine(), 'BRD ROG ENC' );
	bard.querySelector( '.ils-class-toggle' ).click();
	classBox( bard, 'WAR' ).click();
	classBox( bard, 'SHM' ).click();
	assert.equal( selectOf( bard ).options.length, 1, 'BRD and SHM cannot qualify each other' );
	bard.querySelector( '.ils-class-toggle' ).click();
	classBox( bard, 'SHM' ).click();
	classBox( bard, 'ROG' ).click();
	assert.equal( selectOf( bard ).value, 'Restricted' );
	assert.match( messages( bard ), /Usable by ROG only/ );
	assert.equal( bardLine(), 'ROG' );
	bard.querySelector( '.ils-self' ).click();
	assert.equal( bardLine(), 'BRD ROG ENC' );
	input( window, sword.querySelector( '.ils-slider' ), 0 );
	assert.equal( damageOf( sword ), '15' );
	assert.equal( sword.querySelector( '.ils-extra' ), null );
	assert.equal( calls, 2, 'class changes and repeated previews reuse the same index' );

	// Primary/weight and contextual Void also flow through the injected engine.
	window.localStorage.clear();
	window.document.body.innerHTML = card( 'Shared numeric boundaries',
		'STR: -4 DEX: 0<br>HP: 100<br>WT: 10.0' );
	window.eqlItemLevelSliderRefresh( window.document );
	const boundaryWrapper = window.document.querySelector( '.ils-item-wrapper' );
	const boundaryItem = boundaryWrapper.querySelector( '.itemdata' );
	input( window, boundaryWrapper.querySelector( '.ils-slider' ), 10000 );
	boundaryWrapper.querySelector( '.ils-slider' ).closest( '.ils-item-wrapper' ).querySelector( '.ils-step-down' ).click();
	assert.equal( boundaryItem.querySelector( '[data-ils-stat="STR"]' ).textContent, '0' );
	assert.equal( boundaryItem.querySelector( '[data-ils-stat="HP"]' ).textContent, '200' );
	assert.equal( boundaryItem.querySelector( '[data-ils-stat="WT"]' ).textContent, '1.0', 'exact decimal weight ceiling does not add an extra tenth' );
	assert.equal( boundaryItem.querySelector( '.ils-void-resist' ).textContent, '' );
	input( window, boundaryWrapper.querySelector( '.ils-slider' ), 0 );
	assert.equal( boundaryItem.querySelector( '[data-ils-stat="STR"]' ).textContent, '-4' );
	assert.equal( boundaryItem.querySelector( '.ils-void-resist' ).textContent, '' );
	for ( const test of [
		{ base: '2.5', full: 8, expected: '0.7' }, { base: '2.5', full: 10, expected: '0.3' },
		{ base: '1.0', full: 10, expected: '0.1' }, { base: '5.0', full: 2, expected: '4.1' }
	] ) {
		window.localStorage.setItem( 'ils-default-level-v2', JSON.stringify( { full: test.full, fraction: 0 } ) );
		window.document.body.innerHTML = card( 'Decimal weight boundary', `WT: ${test.base}` );
		window.eqlItemLevelSliderRefresh( window.document );
		const wrapper = window.document.querySelector( '.ils-item-wrapper' ), stat = wrapper.querySelector( '[data-ils-stat="WT"]' );
		assert.equal( stat.textContent, test.expected, `weight ${test.base} at rank ${test.full}` );
		input( window, wrapper.querySelector( '.ils-slider' ), 0 );
		assert.equal( stat.textContent, test.base, 'rank zero restores the authored weight text' );
	}
	for ( const test of [
		{ title: 'Diamondine primary fields', stats: 'AC: 2<br>HP: 12<br>STR: 3', full: 5, expected: 'SV VOID: +5' },
		{ title: 'Talisman regen fields', stats: 'HP Regen: 2<br>Mana Regen: 2<br>End Regen: 2', full: 5, expected: 'SV VOID: +5' },
		{ title: 'Serpent single attribute', stats: 'Slot: PRIMARY<br>DMG: 13<br>BACKSTAB: 13<br>STR: 3', full: 8, expected: '' },
		{ title: 'Pike weapon fields', stats: 'Slot: PRIMARY<br>Skill: 1H Piercing Atk Delay: 36<br>DMG: 9', full: 4, expected: '' },
		{ title: 'Single armor field', stats: 'AC: 15', full: 3, expected: '' },
		{ title: 'Known zero primary fields', stats: 'AC: 0<br>HP: 0', full: 5, expected: '' }
	] ) {
		window.localStorage.setItem( 'ils-default-level-v2', JSON.stringify( { full: test.full, fraction: 0 } ) );
		window.document.body.innerHTML = card( test.title, test.stats );
		window.eqlItemLevelSliderRefresh( window.document );
		const wrapper = window.document.querySelector( '.ils-item-wrapper' );
		const generated = wrapper.querySelector( '.ils-void-resist' );
		assert.equal( generated.textContent, test.expected, `${test.title}: literal screenshot eligibility` );
		window.eqlItemLevelSliderRefresh( wrapper );
		assert.equal( generated.textContent, test.expected, `${test.title}: refresh preserves one generated value` );
		input( window, wrapper.querySelector( '.ils-slider' ), 0 );
		assert.equal( generated.textContent, '', `${test.title}: reset hides generated Void` );
	}
	const voidLabels = [ 'SV VOID', 'SV Corruption', 'SV_VOID', 'SV.Corruption', 'SVVoid',
		'SVCorruption', 'Void', 'Corruption', 'ResistVoid', 'ResistCorruption' ];
	for ( const label of voidLabels ) {
		for ( const base of [ '+3', '25', '0', '+0', '-3', '-25' ] ) {
			window.localStorage.setItem( 'ils-default-level-v2', '{"full":5,"fraction":4}' );
			window.document.body.innerHTML = card( 'Explicit Void resist', `STR: 5 DEX: 5<br>${label}: ${base}` );
			hooks[ 'wikipage.content' ]( window.jQuery( window.document.body ) );
			const wrapper = window.document.querySelector( '.ils-item-wrapper' );
			const stat = wrapper.querySelector( '.ils-stat[data-ils-stat="SV_CORRUPTION"]' );
			const expected = { '+3': 8, '25': 30, '0': 0, '+0': 0, '-3': -3, '-25': -25 }[ base ];
			const sign = base.startsWith( '+' ) && Number( base ) > 0 ? '+' : '';
			assert.ok( stat, `${label}: explicit field is instrumented` );
			assert.equal( stat.textContent, sign + expected, `${label}/${base}: intrinsic Void scaling` );
			assert.equal( stat.classList.contains( 'ils-modified' ), expected !== Number( base ) );
			assert.equal( Number( stat.dataset.ilsBase ), Math.abs( Number( base ) ), 'listed base retained' );
			window.eqlItemLevelSliderRefresh( wrapper );
			assert.equal( stat.textContent, sign + expected, 'refresh never scales the current value again' );
			assert.equal( wrapper.querySelectorAll( '[data-ils-stat="SV_CORRUPTION"]' ).length, 1 );
			input( window, wrapper.querySelector( '.ils-slider' ), 10000 );
			wrapper.querySelector( '.ils-slider' ).closest( '.ils-item-wrapper' ).querySelector( '.ils-step-down' ).click();
			assert.equal( stat.textContent, sign + ( { '+3': 13, '25': 35, '0': 0, '+0': 0, '-3': -3, '-25': -25 }[ base ] ) );
			assert.equal( wrapper.querySelector( '.ils-void-resist' ).textContent, '', 'explicit field suppresses duplicate' );
			input( window, wrapper.querySelector( '.ils-slider' ), 0 );
			assert.equal( stat.textContent, sign + Number( base ), `${label}/${base}: rank zero restores original value/sign` );
			assert.equal( stat.classList.contains( 'ils-modified' ), false );
		}
	}
	window.localStorage.setItem( 'ils-default-level-v2', '{"full":5,"fraction":4}' );
	window.document.body.innerHTML = card( 'Intrinsic Void only', 'SV VOID: 25' ) +
		card( 'Unknown explicit Void', 'STR: 5 DEX: 5<br>SV Void: ?' );
	hooks[ 'wikipage.content' ]( window.jQuery( window.document.body ) );
	assert.equal( window.document.querySelector( '[data-ils-stat="SV_CORRUPTION"]' ).textContent, '30',
		'intrinsic Void alone does not require generated-Void qualifiers' );
	assert.equal( window.document.querySelectorAll( '.ils-void-resist.ils-vr-active' ).length, 0,
		'explicit unknown Void remains unknown rather than generating an assumed zero base' );
	assert.match( window.document.body.textContent, /SV Void: \?/ );

	// A dynamic card inherits the saved fractional rank, and refresh never scales twice.
	window.localStorage.setItem( 'ils-default-level-v2', JSON.stringify( { full: 3, fraction: 5 } ) );
	window.document.body.innerHTML = card( 'Dynamic bow',
		'Slot: RANGE<br>Skill: Archery Atk Delay: 30<br>DMG: 20<br>Range: 75' );
	hooks[ 'wikipage.content' ]( window.jQuery( window.document.body ) );
	window.eqlItemLevelSliderRefresh( window.document.body );
	assert.equal( window.document.querySelector( '.ils-level-display' ).textContent, '3 + 5/8' );
	assert.equal( window.document.querySelector( '.ils-stat[data-ils-stat="RANGE"]' ).textContent, '105' );
	assert.equal( window.document.querySelectorAll( '.ils-slider' ).length, 1 );
	assert.equal( window.localStorage.getItem( 'ils-default-level-v2' ), '{"full":3,"fraction":5}' );

	// Screen observations use distinct original weapon and backstab damage values.
	// Synthetic names keep these fixtures independent of the live wiki's item data.
	const backstabCases = [
		{ title: 'Piercing A', label: 'BACKSTAB', base: 12, full: 5, fraction: 0, expected: 15, cap: 18 },
		{ title: 'Piercing B', label: 'BACKSTAB DMG', base: 9, full: 4, fraction: 0, expected: 10, cap: 13 },
		{ title: 'Piercing C', label: 'Backstab Damage', base: 9, full: 2, fraction: 0, expected: 9, cap: 13 },
		{ title: 'Piercing D', label: 'BACKSTAB', base: 13, full: 8, fraction: 0, expected: 18, cap: 19 },
		{ title: 'Piercing E', label: 'BACKSTAB', base: 15, full: 1, fraction: 0, expected: 15, cap: 22 },
		{ title: 'Fractional backstab threshold', label: 'BACKSTAB DMG', base: 9, full: 4, fraction: 8, expected: 11, cap: 13 },
		{ title: 'Explicit plus sign', label: 'BACKSTAB', base: 12, sign: '+', full: 5, fraction: 4, expected: 15, cap: 18 },
		{ title: 'Zero backstab', label: 'BACKSTAB', base: 0, full: 10, fraction: 0, expected: 0, cap: 0 },
		{ title: 'Negative backstab', label: 'BACKSTAB DAMAGE', base: -4, full: 10, fraction: 0, expected: -4, cap: -4 }
	];
	for ( const test of backstabCases ) {
		window.localStorage.clear();
		window.localStorage.setItem( 'ils-default-level-v2', JSON.stringify( { full: test.full, fraction: test.fraction } ) );
		window.document.body.innerHTML = card( test.title,
			`Slot: PRIMARY SECONDARY<br>Skill: 1H Piercing Atk Delay: 20<br>DMG: 20<br>${test.label}: ${test.sign || ''}${test.base}<br>Cold DMG: 6<br>Bane DMG: 3<br>DMG Bonus: 7 @ lvl 50` );
		window.eqlItemLevelSliderRefresh( window.document );
		const wrapper = window.document.querySelector( '.ils-item-wrapper' );
		const item = wrapper.querySelector( '.itemdata' );
		const backstab = item.querySelector( '.ils-stat[data-ils-stat="BACKSTAB"]' );
		assert.ok( backstab, `${test.title}: explicit backstab field is instrumented` );
		assert.equal( backstab.textContent, `${test.sign || ''}${test.expected}`, `${test.title}: observed rank value` );
		assert.equal( Number( backstab.dataset.ilsCurrentValue ), test.expected, `${test.title}: current metadata` );
		assert.equal( Number( backstab.dataset.ilsBase ) * ( backstab.dataset.ilsSign === '-' ? -1 : 1 ), test.base, `${test.title}: separate original backstab` );
		assert.match( item.textContent, /Cold DMG: 6/ );
		assert.match( item.textContent, /Bane DMG: 3/ );
		assert.match( item.textContent, /DMG Bonus: 7 @ lvl 50/ );
		assert.match( item.textContent, /Atk Delay: 20/ );
		window.eqlItemLevelSliderRefresh( wrapper );
		assert.equal( item.querySelectorAll( '.ils-stat[data-ils-stat="BACKSTAB"]' ).length, 1, `${test.title}: refresh does not duplicate backstab` );
		assert.equal( backstab.textContent, `${test.sign || ''}${test.expected}`, `${test.title}: refresh does not scale twice` );
		input( window, wrapper.querySelector( '.ils-slider' ), 10000 );
		wrapper.querySelector( '.ils-slider' ).closest( '.ils-item-wrapper' ).querySelector( '.ils-step-down' ).click();
		assert.equal( backstab.textContent, `${test.sign || ''}${test.cap}`, `${test.title}: rank ten` );
		assert.equal( item.querySelector( '.ils-stat[data-ils-stat="DMG"]' ).textContent, '40', `${test.title}: weapon damage keeps its own rate` );
		input( window, wrapper.querySelector( '.ils-slider' ), 0 );
		assert.equal( backstab.textContent, `${test.sign || ''}${test.base}`, `${test.title}: original backstab restored` );
		assert.equal( backstab.classList.contains( 'ils-modified' ), false, `${test.title}: reset highlight` );
	}

	// Separate cards retain their own explicit baselines, including dynamic content.
	window.localStorage.clear();
	window.document.body.innerHTML = card( 'Independent primary',
		'Slot: PRIMARY<br>Skill: 1H Piercing Atk Delay: 20<br>DMG: 20<br>BACKSTAB: 12' ) +
		card( 'Independent secondary',
			'Slot: SECONDARY<br>Skill: 1H Piercing Atk Delay: 20<br>DMG: 15<br>BACKSTAB: 9' ) +
		card( 'No backstab weapon', 'Slot: PRIMARY<br>Skill: 1H Blunt Atk Delay: 20<br>DMG: 20' );
	window.eqlItemLevelSliderRefresh( window.document );
	const independentCards = window.document.querySelectorAll( '.ils-item-wrapper' );
	input( window, independentCards[ 0 ].querySelector( '.ils-slider' ), 10000 );
	independentCards[ 0 ].querySelector( '.ils-slider' ).closest( '.ils-item-wrapper' ).querySelector( '.ils-step-down' ).click();
	assert.equal( independentCards[ 0 ].querySelector( '[data-ils-stat="BACKSTAB"]' ).textContent, '18' );
	assert.equal( independentCards[ 1 ].querySelector( '[data-ils-stat="BACKSTAB"]' ).textContent, '9' );
	assert.equal( independentCards[ 2 ].querySelector( '[data-ils-stat="BACKSTAB"]' ), null, 'no invented backstab field' );
	assert.equal( accuracyText( independentCards[ 0 ] ), '+25%', 'first card Accuracy changes with its rank' );
	assert.equal( accuracyText( independentCards[ 1 ] ), '0%', 'second card Accuracy remains independent' );
	const dynamicBackstab = window.document.createElement( 'div' );
	dynamicBackstab.innerHTML = card( 'Dynamic piercing',
		'Slot: PRIMARY<br>Skill: 1H Piercing Atk Delay: 20<br>DMG: 20<br>BACKSTAB: 9' );
	window.document.body.appendChild( dynamicBackstab );
	hooks[ 'wikipage.content' ]( window.jQuery( dynamicBackstab ) );
	window.eqlItemLevelSliderRefresh( dynamicBackstab );
	assert.equal( dynamicBackstab.querySelector( '.ils-level-display' ).textContent, '10' );
	assert.equal( dynamicBackstab.querySelector( '[data-ils-stat="BACKSTAB"]' ).textContent, '13' );
	assert.equal( dynamicBackstab.querySelectorAll( '[data-ils-stat="BACKSTAB"]' ).length, 1 );
	assert.equal( accuracyText( dynamicBackstab ), '+25%', 'dynamic Accuracy inherits saved rank' );

	// Accuracy follows merge progression and truncates the gain to one decimal.
	// The Staff screenshot distinguishes truncation (11.4%) from rounding (11.5%).
	const accuracyCases = [
		{ full: 0, fraction: 0, expected: '0%' },
		{ full: 1, fraction: 0, expected: '+2.5%' },
		{ full: 1, fraction: 1, expected: '+3.9%' },
		{ full: 2, fraction: 3, expected: '+7%' },
		{ title: 'Bow of Underfoot screenshot', full: 4, fraction: 1, expected: '+10.2%' },
		{ title: 'Staff of Elemental Mastery: Water screenshot', full: 4, fraction: 8, expected: '+11.4%' },
		{ full: 5, fraction: 4, expected: '+12.9%' },
		{ full: 8, fraction: 1, expected: '+20%' },
		{ full: 10, fraction: 0, expected: '+25%' }
	];
	for ( const test of accuracyCases ) {
		window.localStorage.clear();
		window.localStorage.setItem( 'ils-default-level-v2', JSON.stringify( { full: test.full, fraction: test.fraction } ) );
		window.document.body.innerHTML = card( test.title || 'Accuracy progression',
			'Slot: PRIMARY<br>Skill: 1H Piercing Atk Delay: 20<br>DMG: 20<br>BACKSTAB: 12' );
		window.eqlItemLevelSliderRefresh( window.document );
		const wrapper = window.document.querySelector( '.ils-item-wrapper' );
		const item = wrapper.querySelector( '.itemdata' );
		const accuracy = item.querySelector( '.ils-accuracy' );
		assert.ok( accuracy, `rank ${test.full} + ${test.fraction}: Accuracy is inside the item frame` );
		assert.equal( accuracyText( accuracy ), test.expected, 'displayed Accuracy includes sign and percent' );
		assert.equal( accuracy.hidden || accuracy.style.display === 'none', test.full === 0, 'generated Accuracy is hidden only at rank zero' );
		window.eqlItemLevelSliderRefresh( wrapper );
		assert.equal( item.querySelectorAll( '.ils-accuracy' ).length, 1, 'refresh never duplicates Accuracy' );
		assert.equal( accuracyText( accuracy ), test.expected, 'refresh preserves the selected Accuracy' );
		input( window, wrapper.querySelector( '.ils-slider' ), 0 );
		assert.equal( accuracyText( accuracy ), '0%' );
		assert.ok( accuracy.hidden || accuracy.style.display === 'none', 'reset hides generated Accuracy' );
		input( window, wrapper.querySelector( '.ils-slider' ), 10000 );
		wrapper.querySelector( '.ils-slider' ).closest( '.ils-item-wrapper' ).querySelector( '.ils-step-down' ).click();
		assert.equal( accuracyText( accuracy ), '+25%' );
		assert.equal( accuracy.hidden || accuracy.style.display === 'none', false, 'ranked Accuracy is visible after reset' );
	}

	const accuracyEligibilityCases = [
		{ title: 'Primary melee Accuracy', stats: 'Slot: PRIMARY SECONDARY<br>Skill: 1H Piercing Atk Delay: 20<br>DMG: 20', eligible: true },
		{ title: 'Ranged bow Accuracy', stats: 'Slot: RANGE<br>Skill: Archery Atk Delay: 30<br>DMG: 20', eligible: true },
		{ title: 'Throwable melee Accuracy', stats: 'Slot: RANGE<br>Skill: 1H Piercing Atk Delay: 20<br>DMG: 20', eligible: true },
		{ title: 'Ranged ammo slot Accuracy', stats: 'Slot: RANGE AMMO<br>Skill: Throwing Atk Delay: 20<br>DMG: 20', eligible: true },
		{ title: 'Ammo only', stats: 'Slot: AMMO<br>DMG: 20<br>Range: 50', eligible: false },
		{ title: 'Armor', stats: 'Slot: CHEST<br>AC: 20', eligible: false },
		{ title: 'Elemental damage', stats: 'Slot: RANGE<br>Cold DMG: 20', eligible: false },
		{ title: 'Zero weapon damage', stats: 'Slot: PRIMARY<br>Skill: 1H Piercing Atk Delay: 20<br>DMG: 0', eligible: false }
	];
	for ( const test of accuracyEligibilityCases ) {
		window.localStorage.clear();
		window.localStorage.setItem( 'ils-default-level-v2', '{"full":1,"fraction":0}' );
		window.document.body.innerHTML = card( test.title, test.stats );
		window.eqlItemLevelSliderRefresh( window.document );
		const accuracy = window.document.querySelector( '.itemdata .ils-accuracy' );
		assert.equal( Boolean( accuracy ), test.eligible, `${test.title}: Accuracy eligibility` );
		if ( accuracy ) {
			assert.equal( accuracyText( accuracy ), '+2.5%', test.title );
		}
	}

	// Existing percentage stats retain their own baseline; untyped legacy values
	// are not silently reinterpreted as a percentage or duplicated.
	window.localStorage.clear();
	window.localStorage.setItem( 'ils-default-level-v2', '{"full":5,"fraction":4}' );
	window.document.body.innerHTML = card( 'Explicit percentage Accuracy',
		'Slot: PRIMARY<br>Skill: 1H Piercing Atk Delay: 20<br>DMG: 20<br>Accuracy: +1.5%' );
	window.eqlItemLevelSliderRefresh( window.document );
	const explicitAccuracyItem = window.document.querySelector( '.itemdata' );
	const explicitAccuracy = explicitAccuracyItem.querySelector( '.ils-stat[data-ils-stat="ACCURACY"]' );
	assert.ok( explicitAccuracy, 'percentage Accuracy is instrumented' );
	assert.equal( Number( explicitAccuracy.dataset.ilsBase ), 1.5, 'original percentage is retained' );
	assert.equal( explicitAccuracy.textContent, '+14.4', 'rank gain adds to original percentage' );
	assert.equal( explicitAccuracyItem.textContent.match( /Accuracy:/gi ).length, 1, 'no duplicate explicit Accuracy label' );
	window.eqlItemLevelSliderRefresh( explicitAccuracyItem.parentNode );
	assert.equal( explicitAccuracy.textContent, '+14.4', 'explicit Accuracy does not scale twice' );
	input( window, window.document.querySelector( '.ils-slider' ), 0 );
	assert.equal( explicitAccuracy.textContent, '+1.5', 'reset restores original percentage and sign' );
	assert.match( explicitAccuracyItem.textContent, /Accuracy: \+1\.5%/ );
	window.localStorage.clear();
	window.localStorage.setItem( 'ils-default-level-v2', '{"full":10,"fraction":0}' );
	window.document.body.innerHTML = card( 'Legacy untyped Accuracy',
		'Slot: PRIMARY<br>Skill: 1H Piercing Atk Delay: 20<br>DMG: 20<br>Accuracy: +4' );
	window.eqlItemLevelSliderRefresh( window.document );
	assert.match( window.document.querySelector( '.itemdata' ).textContent, /Accuracy: \+4(?![\d.%])/ );
	assert.equal( window.document.querySelector( '.ils-accuracy' ), null, 'legacy Accuracy suppresses a generated field' );

	// Move inline AC beside Backstab when available. Ratio stays last on the damage line.
	const bonusCases = [
		{ title: 'Inline AC with footer bonus', stats: 'DMG: 20   AC: 3<br>BACKSTAB: 7<br><span class="eql-generated-damage-bonus">DMG Bonus: 10 @ lvl 50</span><br>', bonus: 'DMG Bonus: 10 @ lvl 50' },
		{ title: 'Inline generated bonus', stats: 'DMG: 20<span class="eql-generated-damage-bonus">&nbsp;&nbsp;DMG Bonus: 10 @ lvl 50</span><br>BACKSTAB: 20', bonus: 'DMG Bonus: 10 @ lvl 50' },
		{ title: 'Previous template footer', stats: 'DMG: 20<br>BACKSTAB: 20<br>Race: ALL<br><span class="eql-generated-damage-bonus">DMG Bonus: 10 @ lvl 50</span><br>', bonus: 'DMG Bonus: 10 @ lvl 50' },
		{ title: 'Inline explicit override', stats: 'DMG: 20  DMG Bonus: 99 @ lvl 30  AC: 3<br>BACKSTAB: 7', bonus: 'DMG Bonus: 99 @ lvl 30' },
		{ title: 'Separate explicit zero', stats: 'DMG: 20<br>Dmg Bon: 0<br>Class: ALL<br>BACKSTAB: 7', bonus: 'Dmg Bon: 0' },
		{ title: 'Delay-line override', stats: 'DMG: 20<br>Atk Delay: 20 Damage Bonus: +7 @ lvl 50<br>Class: ALL', bonus: 'Damage Bonus: +7 @ lvl 50' },
		{ title: 'Short full-word label', stats: 'DAMAGE: 20<br>damage bon: 5<br>Class: ALL', bonus: 'damage bon: 5' }
	];
	for ( const test of bonusCases ) {
		window.localStorage.clear();
		window.document.body.innerHTML = card( test.title, 'Slot: PRIMARY<br>Skill: 1H Blunt Atk Delay: 20<br>' + test.stats );
		window.eqlItemLevelSliderRefresh( window.document );
		const wrapper = window.document.querySelector( '.ils-item-wrapper' );
		const item = wrapper.querySelector( '.itemdata' );
		const damage = item.querySelector( '.ils-stat[data-ils-stat="DMG"]' );
		const bonus = item.querySelector( '.eql-generated-damage-bonus, .ils-damage-bonus' );
		const ratio = item.querySelector( '.ils-ratio' );
		assert.equal( bonus.textContent.trim(), test.bonus, `${test.title}: original bonus text` );
		assert.equal( bonus.nextSibling, ratio, `${test.title}: bonus directly before ratio` );
		assert.ok( damage.compareDocumentPosition( bonus ) & window.Node.DOCUMENT_POSITION_FOLLOWING, `${test.title}: bonus follows damage` );
		assert.equal( damage.parentNode, bonus.parentNode, `${test.title}: one damage line` );
		assert.doesNotMatch( item.innerHTML.slice( item.innerHTML.indexOf( '</span>' ) + 7, item.innerHTML.indexOf( bonus.outerHTML ) ), /<br\b/i, `${test.title}: no break before bonus` );
		if ( test.stats.includes( 'AC:' ) ) {
			assert.equal( item.querySelector( '.ils-stat[data-ils-stat="AC"]' ).textContent, '3' );
			assert.match( item.textContent, /DMG: 20\s+DMG Bonus:/, `${test.title}: clear the damage line` );
			assert.equal( ratio.nextSibling.nodeName, 'BR', `${test.title}: Ratio ends the damage line` );
			assert.match( item.textContent, /BACKSTAB: 7\s+AC: 3/ );
		}
		const baseHtml = item.innerHTML;
		input( window, wrapper.querySelector( '.ils-slider' ), 10000 );
		wrapper.querySelector( '.ils-slider' ).closest( '.ils-item-wrapper' ).querySelector( '.ils-step-down' ).click();
		assert.equal( damage.textContent, '40', `${test.title}: rank damage still scales` );
		assert.equal( bonus.textContent.trim(), test.bonus, `${test.title}: rank preserves bonus` );
		assert.equal( ratio.querySelector( '.ils-ratio-value' ).textContent, '(2)' );
		if ( test.stats.includes( 'AC:' ) ) {
			assert.match( item.textContent, /BACKSTAB: 10\s+AC: 13/, 'each moved stat still scales independently' );
			assert.equal( item.querySelectorAll( '[data-ils-stat="AC"]' ).length, 1 );
		}
		window.eqlItemLevelSliderRefresh( wrapper );
		assert.equal( item.querySelectorAll( '.eql-generated-damage-bonus, .ils-damage-bonus' ).length, 1, `${test.title}: refresh does not duplicate bonus` );
		input( window, wrapper.querySelector( '.ils-slider' ), 0 );
		assert.equal( item.innerHTML, baseHtml, `${test.title}: base restoration preserves placement` );
	}

	// An explicit zero is still a Backstab field. Leave other AC lines alone.
	window.localStorage.clear();
	window.document.body.innerHTML = card( 'Explicit zero', 'Atk Delay: 20<br>DAMAGE: 10&nbsp;AC: +4<br>Backstab DMG: 0<br>WT: 1' ) +
		card( 'Separate AC', 'Atk Delay: 20<br>DMG: 10<br>Backstab Damage: 8<br>AC: 4 HP: +5' );
	window.eqlItemLevelSliderRefresh( window.document );
	const [ zero, separate ] = window.document.querySelectorAll( '.itemdata' );
	assert.match( zero.textContent, /Backstab DMG: 0\s+AC: \+4/ );
	assert.match( separate.innerHTML, /Backstab Damage: <span[^>]+>8<\/span><br>AC: / );

	// Without Backstab, inline formatting and a missing final break must not separate DMG from AC.
	window.localStorage.clear();
	window.document.body.innerHTML = card( 'Last line', '<p>Atk Delay: 20<br><b>DMG: 10</b> AC: 4</p><p>Class: ALL</p>' );
	window.eqlItemLevelSliderRefresh( window.document );
	const lastLine = window.document.querySelector( '.itemdata p' );
	assert.equal( lastLine.lastChild.className, 'ils-ratio' );
	assert.match( lastLine.textContent, /DMG: 10 AC: 4\s+Ratio: \(0\.5\)$/ );
	assert.equal( lastLine.querySelector( 'b' ).textContent, 'DMG: 10' );

	window.close();
	console.log( `Item slider: ${cases.length} range cards, 3 primary floor cards, 6 Void eligibility cards, ${backstabCases.length} backstab cards, ${accuracyCases.length} Accuracy ranks, ${accuracyEligibilityCases.length} Accuracy eligibility cases, and ${bonusCases.length} damage-bonus cards pass ranks, reset, ordering, and refresh.` );
}

main().catch( error => { console.error( error ); process.exitCode = 1; } );

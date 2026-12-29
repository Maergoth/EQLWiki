'use strict';

const assert = require( 'node:assert/strict' );
const { execFileSync } = require( 'node:child_process' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const { JSDOM } = require( 'jsdom' );

const read = file => fs.readFileSync( path.join( __dirname, '..', file ), 'utf8' );
const weapon = ( damage, delay ) => 'Slot: PRIMARY<br>Skill: 2H Blunt Atk Delay: ' + delay + '<br>DMG: ' + damage;
const items = {
	High: weapon( 99, 100 ), Low: weapon( 1, 1000 ), Staff: weapon( 7, 40 ),
	Baton: weapon( 30, 40 ), Hammer: weapon( 4, 60 ), Sword: weapon( 26, 40 ),
	Club: weapon( 10, 58 ), Axe: weapon( 10, 57 ), Greatsword: weapon( 48, 40 ),
	Shield: 'Slot: SECONDARY<br>AC: 5', Broken: weapon( 12, 0 )
};
const tableHtml = execFileSync( 'php', [ path.join( __dirname, 'fixture-class-slot-equip.php' ), 'guest', 'Any' ], {
	input: JSON.stringify( items ), encoding: 'utf8'
} ).replace( /\[\[:([^\]]+)\]\]/g, '<a title="$1">$1</a>' );

function order( table ) {
	return Array.from( table.tBodies[ 0 ].rows, row => row.querySelector( '.ih a' ).textContent );
}

async function test( window ) {
	const { document } = window;
	const months = Array.from( { length: 12 }, ( _, i ) => 'month' + i );
	const config = {
		wgEQLItemScalingRules: JSON.parse( read( 'extensions/ItemLevelSlider/item-scaling-rules.json' ) ),
		wgPageViewLanguage: 'en', wgUserLanguage: 'en'
	};
	window.mw = window.mediaWiki = {
		config: { get: ( key, fallback = null ) => config[ key ] ?? fallback },
		language: { months: { names: months, genitive: months, abbrev: months } },
		util: { escapeRegExp: text => text, getUrl: title => '/' + title },
		msg: key => key,
		loader: { using: () => Promise.resolve() }
	};
	window.fetch = async () => ( { ok: true, text: async () => tableHtml } );
	window.eval( read( 'resources/lib/jquery/jquery.js' ) );
	window.eval( read( 'resources/src/jquery.tablesorter/jquery.tablesorter.js' ) );
	window.eval( read( 'extensions/ItemLevelSlider/item-scaling-core.js' ) );
	window.eval( read( 'extensions/ItemLevelSlider/itemlevelslider.js' ) );
	window.eval( read( 'extensions/ClassSlotEquip/classslotequip-builder.js' ) );
	await new Promise( resolve => setImmediate( resolve ) );
	document.querySelector( '#eql-equipment-class-a' ).value = 'Warrior';
	document.querySelector( '#eql-equipment-slot' ).value = 'Any';
	document.querySelector( '#eql-equipment-search-button' ).click();
	await new Promise( resolve => setImmediate( resolve ) );

	const table = document.querySelector( 'table.sortable' );
	assert.ok( table.querySelectorAll( 'td:empty' ).length > 100 );
	assert.equal( table.querySelectorAll( 'td[data-eql-stat]:empty' ).length, 0 );
	assert.equal( document.querySelectorAll( '.ils-slider' ).length, 1 );
	assert.equal( document.querySelectorAll( '.itemtopbg' ).length, 0 );
	const header = table.tHead.rows[ 0 ].cells[ 1 ];
	const damageCell = ( name, list = table ) => Array.from( list.tBodies[ 0 ].rows )
		.find( row => row.querySelector( '.ih a' ).textContent === name ).cells[ 1 ];
	assert.equal( damageCell( 'Hammer' ).textContent, '(0.067) 4 / 60' );
	assert.equal( damageCell( 'Sword' ).textContent, '(0.65) 26 / 40' );
	assert.equal( damageCell( 'Broken' ).textContent.trim(), '' );
	assert.equal( damageCell( 'Shield' ).textContent.trim(), '' );
	// Staff and Axe both display 0.175. Their full ratios differ.
	const ascending = [ 'Broken', 'Shield', 'Low', 'Hammer', 'Club', 'Staff', 'Axe', 'Sword', 'Baton', 'High', 'Greatsword' ];
	const descending = ascending.slice( 2 ).reverse().concat( [ 'Broken', 'Shield' ] );
	header.click();
	assert.deepEqual( order( table ), ascending );
	window.jQuery( header ).trigger( { type: 'keypress', which: 13 } );
	assert.deepEqual( order( table ), descending );

	// Sort before scaling to exercise jQuery's cached sort values. At +1 Club
	// overtakes Staff (11/58 > 7/40), then drops below it again on reset.
	header.click();
	const control = document.querySelector( '#eql-equipment-list-level-control' );
	const frame = () => new Promise( resolve => window.requestAnimationFrame( resolve ) );
	control.querySelector( '.ils-step-up' ).click();
	await frame();
	assert.equal( damageCell( 'Club' ).textContent, '(0.19) 11 / 58' );
	assert.equal( Number( damageCell( 'Club' ).dataset.sortValue ), 11 / 58 );
	header.click();
	assert.deepEqual( order( table ).slice( 4, 7 ), [ 'Staff', 'Club', 'Axe' ] );
	control.querySelector( '.ils-step-down' ).click();
	await frame();
	header.click();
	assert.deepEqual( order( table ), descending );

	// Direct Special:ClassSlotEquip and lists without sliders use the PHP cells.
	const result = document.createElement( 'div' );
	result.innerHTML = tableHtml;
	const plain = result.querySelector( 'table.sortable' );
	window.jQuery( plain ).tablesorter();
	const plainHeader = plain.tHead.rows[ 0 ].cells[ 1 ];
	assert.equal( plainHeader.dataset.sortType, 'number' );
	assert.equal( Number( damageCell( 'Hammer', plain ).dataset.sortValue ), 4 / 60 );
	assert.equal( damageCell( 'Broken', plain ).dataset.sortValue, undefined );
	plainHeader.click();
	assert.deepEqual( order( plain ), ascending );
	plainHeader.click();
	assert.deepEqual( order( plain ), descending );
	console.log( 'Equipment Damage/Delay sorting passed for server and slider values.' );
}

const dom = new JSDOM( '<div id="eql-equipment-trio-builder"></div>', {
	url: 'https://example.invalid/', runScripts: 'outside-only', pretendToBeVisual: true
} );
test( dom.window ).finally( () => dom.window.close() );

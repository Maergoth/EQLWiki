// Synthetic only. Requires jsdom and Node 22+ with Web Crypto.
'use strict';
const fs = require( 'node:fs' ), assert = require( 'node:assert/strict' );
const { JSDOM } = require( 'jsdom' );
const path = require( 'node:path' );
const read = name => fs.readFileSync( path.resolve( __dirname, '..', name ), 'utf8' );
const script = name => read( 'skins/EQLImmersive/resources/character-' + name + '.js' );
const model = new Function( script( 'model' ) + '\nreturn eqlCharacterModel;' )();
const initial = { name: 'Robin', server: 'Test', classes: 'WAR / CLR / BRD' };
const profile = '{{Character_sheet\n|name=Robin\n|server=Test\n|classes=WAR / CLR / BRD\n|level=42\n|ear1_item=Blue Ring\n|ear1_icon=40\n' +
    '|ear1_tier=3\n|ear1_augment_1_item=Old stone\n|ear1_augment_1_details=Old effect\n|ear1_details=Effect: [[Spark|Blast]]\n' +
    '|total_hp=103\n|caption={{Nested|red=blue}}\n|achievements=<p>Keep me</p>\n}}';
const before = '<!-- {{Character_sheet|bad}} -->\n<nowiki>{{Character_sheet}}</nowiki>\n';
const after = '\n[[Category:Example]]\n{{Character_sheet|name=Another|server=Test|classes=ROG / RNG / BER}}';
const whole = before + profile + after;
const card = ( title, slots, classes ) => ( { title, base: { slots, classes, displayLines: [], stats: { HP: 50 } }, iconId: '100' } );
const ring = card( 'Blue Ring', [ 'EAR' ], [ 'BRD', 'ROG', 'ENC' ] );
const donor = card( 'Old stone', [ 'EAR' ], [ 'SHM', 'ROG', 'BER' ] );
const other = card( 'Other Ring', [ 'EAR' ], [ 'WAR', 'BRD', 'CLR' ] );
const weapon = card( 'Green Bow', [ 'RANGE' ], [ 'ALL' ] );
const cards = [ ring, donor, other, weapon ];
const tick = () => new Promise( resolve => setTimeout( resolve, 10 ) );
async function visit( { own = false, user = 'Wiki Owner', text = '', missing = false, revision = 9, hash = '' } = {} ) {
    const html = own && text ? '<div class="eql-character-sheet-v1"><div class="eql-character-heading"><strong>Robin (Test)</strong></div>' +
        '<div class="eql-character-totals"><dl><div><dt>HP</dt><dd>103</dd></div></dl></div>' +
        '<div class="eql-character-equipment"><div class="eql-character-slot"><span class="eql-character-slot-label">Left ear</span>' +
        '<div class="eql-character-item-icon"><a href="/Blue_Ring">Ring</a></div></div><a class="eql-character-players-cta">Other</a></div></div>' : '';
    const dom = new JSDOM( '<main id="mw-content-text">' + html + '</main>', { url: 'https://example.test/' + hash, runScripts: 'outside-only' } );
    const w = dom.window, writes = [], reads = [], $ = s => w.document.querySelector( s );
    const config = { wgUserName: user, wgUserId: user ? 1 : 0, wgAction: 'view', wgRevisionId: missing ? 0 : revision,
        wgCurRevisionId: missing ? 0 : revision, wgTitle: own ? 'Wiki Owner' : 'Test', wgNamespaceNumber: own ? 2 : 0,
        wgEQLItemScalingRules: JSON.parse( read( 'extensions/ItemLevelSlider/item-scaling-rules.json' ) ) };
    Object.defineProperty( w, 'crypto', { value: globalThis.crypto } );
    w.TextEncoder = TextEncoder;
    w.HTMLElement.prototype.scrollIntoView = function () {};
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    w.HTMLDialogElement.prototype.close = function () { this.open = false; };
    w.mediaWiki = { config: { get: key => config[ key ] }, loader: { using: async () => {} }, notify: assert.fail,
        util: { getUrl: ( p, options ) => '/' + p + ( options ? '?' + new URLSearchParams( options ) : '' ) },
        Api: class {
            async get( p ) {
                reads.push( p ); if ( p.action === 'opensearch' ) { return [ '', cards.map( c => c.title ) ]; }
                assert.equal( p.titles, 'User:Wiki Owner' ); assert.equal( p.assertuser, user );
                return { query: { pages: [ { title: p.titles, ns: 2, missing, contentmodel: 'wikitext',
                    revisions: missing ? null : [ { revid: 9, slots: { main: { content: text } } } ] } ] } };
            }
            async post( p ) { reads.push( p ); return { eqlcharactereffects: { items: cards.filter( c => p.titles.split( '|' ).includes( c.title ) ) } }; }
            async postWithToken( token, p ) {
                assert.equal( token, 'csrf' ); writes.push( p );
                throw 'editconflict'; // A failed save must leave the draft usable.
            }
        } };
    w.eval( read( 'extensions/ItemLevelSlider/item-scaling-core.js' ) );
    w.eval( script( 'model' ) + '\n' + script( 'editor' ) ); w.eval( script( 'launcher' ) );
    await tick();
    function click( label ) {
        const b = [ ...w.document.querySelectorAll( 'button' ) ].find( node => node.textContent === label );
        assert( b, label ); b.click();
    }
    function change( input, value, type = 'input' ) { input.value = value; input.dispatchEvent( new w.Event( type, { bubbles: true } ) ); }
    const pick = () => w.document.querySelectorAll( '.ec-classes select' ).forEach( ( n, i ) => change( n, [ 'BRD', 'WAR', 'ENC' ][ i ], 'change' ) );
    return { $, w, click, change, writes, reads, pick, open: req => w.eqlOpenCharacter( req ) };
}
( async () => {
    const [ row, second ] = model.parse( whole );
    assert.equal( second.fields.name, 'Another' );
    assert.equal( row.fields.ear1_details, 'Effect: [[Spark|Blast]]' );
    const updated = await model.patch( whole, row, { total_hp: 200, ear1_tier: 11, ear1_fraction: 0 } );
    assert( updated.startsWith( before ) && updated.endsWith( after ) && updated.includes( '|caption={{Nested|red=blue}}' ) );
    assert.throws( () => model.parse( profile + profile ) );
    assert.throws( () => model.parse( profile.replace( '|name', '|name=x|name' ) ) );
    assert.throws( () => model.parse( '{{broken|' + profile ) );
    assert.throws( () => model.validate( { ...initial, classes: 'BRD / WAR / WAR' } ) );
    await assert.rejects( model.patch( whole, null, { ...initial, name: 'ROBIN' } ) );
    const first = await model.patch( before, null, initial );
    const digest = require( 'node:crypto' ).createHash( 'sha256' ).update( 'robin\ntest' ).digest( 'hex' );
    assert( first.includes( 'EQL-EOZ-CHARACTER-SHEET:' + digest + ':BEGIN' ) );
    const more = await model.patch( first, null, { ...initial, server: 'Second' } );
    assert.equal( model.parse( more ).length, 2 ); assert( more.startsWith( first ) );
    assert.equal( model.place( 'Ear', ring, row.fields ), 'ear2' );
    assert.equal( model.eligible( ring, [ 'BRD', 'WAR', 'ENC' ], 'ear1', [ donor ] ), false );
    assert.equal( model.eligible( ring, [ 'BRD', 'ROG', 'ENC' ], 'ear2', [ donor ] ), true );
    assert.equal( model.eligible( ring, [ 'BRD' ], 'ear1', [ weapon ] ), false );
    const fresh = await visit( { missing: true } );
    await fresh.open( { item: 'Blue Ring', tier: 6, fraction: 3, from: 'slider' } );
    assert.equal( fresh.$( 'h2 a' ).textContent, 'your character' );
    const who = fresh.w.document.querySelectorAll( '.ec-grid input' );
    fresh.change( who[ 0 ], 'Robin' ); fresh.change( who[ 1 ], 'Test' );
    fresh.click( 'Next Page' ); fresh.pick(); fresh.click( 'Next Page' );
    assert.equal( fresh.$( '.ec-rank output' ).textContent, '+6' );
    assert.equal( fresh.writes.length, 0 );
    fresh.click( 'Create & equip' ); await tick();
    const post = fresh.writes[ 0 ];
    assert.equal( post.createonly, 1 ); assert.equal( post.assertuser, 'Wiki Owner' ); assert.equal( post.title, 'User:Wiki Owner' );
    const saved = model.parse( post.text )[ 0 ].fields;
    assert.equal( saved.ear1_item, ring.title ); assert.equal( saved.ear1_tier, '6' ); assert.equal( saved.ear1_fraction, '3' );
    assert.match( fresh.$( '.ec-error' ).textContent, /page changed/ );
    fresh.click( 'Skip tutorial' ); assert.equal( who[ 0 ].value, 'Robin' ); fresh.click( 'Cancel' );
    await fresh.open( { item: 'Other Ring', from: 'todo' } );
    assert( fresh.$( '.ec-tour' ).hidden ); fresh.click( 'Just mark done' ); assert.equal( fresh.writes.length, 1 );
    fresh.w.close();
    const existing = await visit( { own: true, text: whole } );
    assert.equal( existing.reads.length, 0 );
    existing.$( '.ec-number' ).click(); await tick();
    existing.change( existing.$( '.ec-inline input' ), '401' ); existing.click( 'Save changes' ); await tick();
    const stat = existing.writes[ 0 ];
    assert.equal( stat.baserevid, 9 ); assert.equal( stat.nocreate, 1 ); assert.equal( stat.text, whole.replace( '=103', '=401' ) );
    existing.$( '.eql-character-item-icon a' ).click(); await tick();
    assert( existing.$( '.ec-inline + .eql-character-players-cta' ) );
    existing.change( existing.$( '.ec-search input' ), 'Ot' );
    await new Promise( resolve => setTimeout( resolve, 290 ) );
    existing.click( 'Other Ring' ); existing.click( 'Save equipment' ); await tick();
    const swap = existing.writes[ 1 ].text;
    assert( swap.includes( 'ear1_item=Other Ring' ) && !swap.includes( 'Old effect' ) && !swap.includes( 'Old stone' ) && swap.endsWith( after ) );
    existing.w.close();
    const deep = await visit( { own: true, text: whole, hash: '#eql-character?name=Robin&server=Test&slot=Left+ear' } );
    assert.equal( deep.$( '.ec-heading' ).textContent, 'Left ear' ); assert.equal( deep.writes.length, 0 ); deep.w.close();
    const stale = await visit( { own: true, text: whole, revision: 7 } );
    stale.click( 'Edit character' ); await tick(); assert.match( stale.$( '.ec-error' ).textContent, /page changed/ ); stale.w.close();
    const guest = await visit( { user: null } );
    await guest.open( { from: 'todo', item: 'Blue Ring' } ); assert.equal( guest.reads.length, 0 ); assert( guest.$( 'a.ec-primary' ) ); guest.w.close();
    console.log( 'Character builder passed. Synthetic page, guided and skipped setup, slot changes, private completion, stale edits, class intersection, multiple characters and guest boundaries.' );
} )().catch( e => { console.error( e ); process.exitCode = 1; } );

'use strict';

const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const vm = require( 'node:vm' );
const directory = path.join( __dirname, '../extensions/ItemLevelSlider' );
const core = require( path.join( directory, 'item-scaling-core.js' ) );
const rules = JSON.parse( fs.readFileSync( path.join( directory, 'item-scaling-rules.json' ), 'utf8' ) );
const engine = core.createEngine( rules );
const clone = value => JSON.parse( JSON.stringify( value ) );

assert.equal( core.validateRules( rules ), true );
assert.equal( core.engineVersion, 2 );
assert.equal( engine.revision, 6 );
assert.equal( engine.statFamily( 'Backstab DMG' ), 'backstab' );
assert.equal( engine.statFamily( 'Mana' ), 'primary' );
assert.equal( engine.statFamily( 'Endurance Regen' ), 'flat' );
assert.equal( engine.statFamily( 'SV Void' ), 'flat' );
assert.equal( engine.statFamily( 'Cold DMG' ), null );
assert.deepEqual( engine.normalizeRank( 0, 40 ), { full: 0, fraction: 0, denom: 1 } );
assert.deepEqual( engine.normalizeRank( 10, 1000 ), { full: 10, fraction: 0, denom: 1024 } );
assert.deepEqual( engine.normalizeRank( 4, 900 ), { full: 4, fraction: 15, denom: 16 } );
assert.deepEqual( engine.normalizeRank( -2, -5 ), { full: 0, fraction: 0, denom: 1 } );
assert.deepEqual( engine.normalizeRank( '4.9', '8.9' ), { full: 4, fraction: 8, denom: 16 } );

// Expected values are screenshot/model boundaries, not calls back into the engine.
const cases = [
	[ 'STR', 0, 5, 0, 0 ], [ 'STR', 10, 5, 16, 15 ], [ 'HP', 11, 5, 0, 16 ],
	// Independent screenshot observations, using the current wiki stats as bases.
	[ 'HP', 50, 5, 4, 75 ], [ 'AC', 14, 6, 5, 22 ], [ 'HP', 50, 4, 4, 71 ],
	[ 'HP', 100, 4, 8, 145 ], [ 'STR', -4, 3, 0, -1 ], [ 'STR', -4, 5, 0, 0 ],
	// Hammered Golden Hoop, Bracer of the Witless and fractional damage observations.
	[ 'HP', -50, 5, 4, -25 ], [ 'AC', -15, 1, 0, -14 ], [ 'DMG', 11, 5, 13, 17 ],
	[ 'HP', -30, 5, 0, -15 ], [ 'HP', -11, 9, 511, -1 ], [ 'HP', 100, 10, 900, 200 ],
	[ 'DMG', 20, 4, 8, 29 ], [ 'DMG', -4, 5, 0, -4 ], [ 'DMG', 0, 5, 0, 0 ],
	[ 'BACKSTAB_DMG', 12, 5, 0, 15 ], [ 'BACKSTAB', 9, 4, 8, 11 ],
	[ 'BACKSTAB', -4, 10, 0, -4 ], [ 'BACKSTAB', 0, 10, 0, 0 ],
	[ 'RANGE', 100, 4, 15, 140 ], [ 'RANGE', -10, 4, 0, -10 ], [ 'RANGE', 0, 2, 0, 0 ],
	[ 'HP_REGEN', 4, 4, 15, 8 ], [ 'HASTE', 0, 4, 0, 0 ], [ 'MANA_REGEN', -2, 4, 0, -2 ],
	// Intrinsic Void gains one per whole rank only on a positive base.
	[ 'SV_CORRUPTION', 3, 5, 4, 8 ], [ 'SV_VOID', 20, 5, 31, 25 ],
	[ 'SV_CORRUPTION', 25, 5, 16, 30 ], [ 'SV_CORRUPTION', -25, 5, 16, -25 ],
	[ 'SV_CORRUPTION', 3, 10, 900, 13 ], [ 'SV_CORRUPTION', 0, 5, 0, 0 ],
	[ 'SV_CORRUPTION', -3, 5, 0, -3 ], [ 'SV_CORRUPTION', null, 5, 0, null ],
	// Decimal display ceiling must not add a tenth at an exact boundary.
	[ 'WT', 10, 1, 0, 9.1 ], [ 'WT', 10, 10, 0, 1 ], [ 'WT', 0.1, 10, 0, 0.1 ],
	[ 'WT', 2.5, 8, 0, 0.7 ], [ 'WT', 2.5, 10, 0, 0.3 ], [ 'WT', 1, 10, 0, 0.1 ],
	[ 'WT', 5, 2, 0, 4.1 ], [ 'WT', 2.55, 8, 0, 0.8 ],
	[ 'WT', 2.5000000001, 8, 0, 0.8 ], [ 'WT', 2.4999999999, 8, 0, 0.7 ],
	[ 'WT', 2.500000000000001, 8, 0, 0.8 ],
	[ 'COLD_DMG', 4, 10, 0, 4 ], [ 'DELAY', 19, 10, 0, 19 ], [ 'DMG_BONUS', 9, 10, 0, 9 ]
];
for ( const [ key, base, full, fraction, expected ] of cases ) {
	assert.equal( engine.scaleStat( key, base, full, { fraction } ), expected,
		`${key} ${base} at ${full}+${fraction}` );
}
// Neg=yes mirrors the positive stat, including the logarithmic merge curve.
const amplified = { amplifyNegatives: true };
assert.equal( engine.scaleStat( 'HP', -25, 5, amplified ), -37 );
assert.equal( engine.scaleStat( 'HP', -25, 5, { ...amplified, fraction: 16 } ), -38 );
assert.equal( engine.scaleStat( 'STR', -4, 5, amplified ), -9 );
assert.equal( engine.scaleStat( 'AC', -10, 5, { ...amplified, fraction: 31 } ), -15 );
assert.equal( engine.scaleStat( 'Mana', -11, 5, amplified ), -16 );
assert.equal( engine.scaleStat( 'HP', -25, 0, amplified ), -25 );
assert.equal( engine.scaleStat( 'HP', -25, 10, { ...amplified, fraction: 15 } ), -50 );
for ( const key of [ 'HP_REGEN', 'MANA_REGEN', 'END_REGEN', 'HASTE' ] ) {
	assert.equal( engine.scaleStat( key, -2, 5, amplified ), -2, `Neg does not affect negative ${key}` );
}
for ( const amplifyNegatives of [ undefined, false, 'no', 1 ] ) {
	assert.equal( engine.scaleStat( 'HP', -25, 5, { amplifyNegatives } ), -13 );
}
assert.deepEqual( engine.scaleItemStats( {
	HP: -25, AC: 25, STR: -4, DEX: 0, MP: null, SV_FIRE: -25, SVVoid: -25, BACKSTAB: -2, RANGE: -10
}, 5, { ...amplified, fraction: 16 } ), {
	HP: -38, AC: 38, STR: -9, DEX: 0, MP: null, SV_FIRE: -38, SVVoid: -25, BACKSTAB: -2, RANGE: -10
}, 'item context applies to primary penalties only' );
assert.deepEqual( engine.scaleItemStats( { HP: -25, STR: -4 }, 5, amplified ),
	{ HP: -37, STR: -9 }, 'penalties cannot generate Void' );
assert.equal( engine.scaleStat( 'MP', -45, 1, { ...amplified, fraction: 1 } ), -52 );
assert.equal( engine.scaleStat( 'HP', 85, 1, { fraction: 1 } ), 98 );
assert.deepEqual( engine.normalizeRank( 11, 512 ), { full: 11, fraction: 0, denom: 2048 } );
const bow = { DMG: 45, HP: 50, STR: 5, RANGE: 200, WT: 4 };
assert.deepEqual( engine.scaleItemStats( bow, 11 ), {
	DMG: 94, HP: 105, STR: 16, RANGE: 310, WT: 0.1, ACCURACY: 27.5, SV_CORRUPTION: 11
} );
const slot = { amplified: true };
// Unranked synthetic inputs reproducing the seven pictured +11 combinations.
const slow = { DMG: 15, DELAY: 40, SV_DISEASE: 25, BANE_DMG: 10 };
const fast = { DMG: 12, DELAY: 21, HP: 50, STR: 8, WIS: 8 };
const heavy = { DMG: 4, DELAY: 60 };
const swap = ( host, donor, rank = 11 ) =>
	engine.scaleItemStats( host, rank, { amplified: true, amplificationDonor: donor } );
for ( const [ host, donor, damage ] of [
	[ slow, slow, 34 ], [ slow, fast, 36 ], [ slow, heavy, 32 ], [ fast, fast, 27 ],
	[ fast, slow, 27 ], [ heavy, heavy, 9 ], [ heavy, slow, 12 ]
] ) {
	assert.equal( swap( host, donor ).DMG, damage );
	if ( host === donor ) { assert.deepEqual( swap( host, donor ), engine.scaleItemStats( host, 11, slot ) ); }
}
assert.deepEqual( swap( slow, fast ), { DMG: 36, DELAY: 40, BANE_DMG: 10, SV_DISEASE: 52,
	ACCURACY: 27.5, SV_CORRUPTION: 2, HP: 10, STR: 1, WIS: 1 } );
assert.deepEqual( swap( fast, slow ), { DMG: 27, DELAY: 21, HP: 105, STR: 19, WIS: 19,
	ACCURACY: 27.5, SV_CORRUPTION: 13, SV_DISEASE: 5 } );
assert.deepEqual( engine.amplificationBonuses( heavy, { ...slow, HASTE: 40, ATTACK: 45,
	RANGE: 100, DMG_BONUS: 12, BACKSTAB_DMG: 10, ACCURACY: 5, COLD_DMG: 4 } ),
	{ DMG: 4, SV_CORRUPTION: 2, SV_DISEASE: 5 } );
assert.equal( engine.amplificationBonuses( { DMG: 9, DELAY: 20 }, slow ).DMG, 1, '1.5 is an estimated half-down tie' );
assert.equal( engine.amplificationBonuses( { DMG: 9, DELAY: 21 }, slow ).DMG, 2 );
assert.equal( swap( { DMG: 18, DELAY: 22 }, { DMG: 51, DELAY: 53 } ).DMG, 41 );
assert.equal( engine.scaleStat( 'DMG', 18, 11, slot ), 41 );
assert.equal( swap( { ...slow, SV_VOID: 2, HP: null }, fast ).SV_VOID, 13 );
assert.equal( swap( { ...slow, HP: null }, fast ).HP, null );
assert.deepEqual( swap( slow, fast, 10 ), engine.scaleItemStats( slow, 10 ) );
assert.deepEqual( engine.scaleItemStats( slow, 11, { ...slot, slots: 'AMMO', amplificationDonor: fast } ),
	engine.scaleItemStats( slow, 11, { slots: 'AMMO' } ) );
for ( const invalid of [ null, {}, { DMG: 0, DELAY: 20 }, { DMG: 1, DELAY: null },
	{ ...fast, DELAY: -5 }, { ...fast, ATK_DELAY: 40 }, { ...fast, DMG: Number.MAX_SAFE_INTEGER } ] ) {
	assert.equal( engine.amplificationBonuses( slow, invalid ), null );
	assert.deepEqual( swap( slow, invalid ), engine.scaleItemStats( slow, 11 ) );
}
const oldRules = clone( rules );
const weaponRow = ( title, stats, classes = [ 'WAR' ] ) => ( { title, stats, classes, slots: [ 'PRIMARY' ] } );
const host = weaponRow( 'Test host', slow, [ 'WAR', 'RNG' ] );
const good = weaponRow( 'Test maul', { DMG: 51, DELAY: 53, STR: 5 } );
const betterHP = weaponRow( 'Z test maul', { DMG: 51, DELAY: 53, HP: 50 } );
const archer = weaponRow( 'Archer dagger', fast, [ 'RNG' ] );
const pool = [ host, good, betterHP, archer, weaponRow( 'Test_host', fast ),
	weaponRow( 'Test rod', { DMG: 60, DELAY: 40 }, [ 'NEC' ] ),
	{ ...weaponRow( 'Event', { DMG: 175, DELAY: 20 } ), event: true },
	weaponRow( 'Unknown', fast, [] ), weaponRow( 'Bad', { DMG: 9 } ),
	weaponRow( 'Dupe', fast ), weaponRow( 'dupe', fast ), { ...weaponRow( 'Ammo', fast ), slots: [ 'AMMO' ] } ];
// Every weapon slot mask in both directions, including the wiki's text format.
const slotsOf = mask => [ 'PRIMARY', 'SECONDARY', 'RANGE' ].filter( ( slot, i ) => mask & ( 1 << i ) );
for ( let a = 1; a <= 7; ++a ) {
	for ( let b = 1; b <= 7; ++b ) {
		const expected = slotsOf( a & b );
		const combos = engine.rankAmplificationDonors( { ...host, slots: slotsOf( a ).join( ', ' ) },
			[ { ...good, slots: slotsOf( b ) } ], 'WAR' );
		assert.deepEqual( combos.ranked.map( row => row.resultSlots ), expected.length ? [ expected ] : [] );
		assert.equal( combos.upgrades, expected.length ? 1 : 0 );
		assert.equal( !!combos.best, !!expected.length );
	}
}
for ( const slots of [ null, undefined, '', [], 'ALL', 'AMMO', 'NOT_PRIMARY', [ 'CHEST' ], [ [ 'PRIMARY' ] ] ] ) {
	assert.equal( engine.rankAmplificationDonors( { ...host, slots }, [ good ], 'WAR' ), null );
	assert.deepEqual( engine.rankAmplificationDonors( host, [ { ...good, slots } ], 'WAR' ).ranked, [] );
}
assert.deepEqual( engine.amplificationSlots( 'primary / ranged', [ 'RANGE', 'AMMO', 'RANGE' ] ), [ 'RANGE' ] );
assert.deepEqual( engine.amplificationSlots( 'PRIMARY', 'SECONDARY RANGE' ), [] );
assert.deepEqual( engine.amplificationSlots( 'RANGE AMMO', [ 'RANGE', 'PRIMARY', 'AMMO' ] ), [ 'RANGE', 'AMMO' ] );
assert.deepEqual( engine.amplificationSlots( 'RANGE AMMO', 'RANGE' ), [ 'RANGE' ] );
assert.deepEqual( engine.amplificationSlots( 'BACK PRIMARY', 'BACK RANGE' ), [] );
assert.deepEqual( engine.amplificationSlots( 'PRIMARY SECONDARY WAIST', 'PRIMARY WAIST' ), [ 'PRIMARY', 'WAIST' ] );
const ranking = engine.rankAmplificationDonors( host, pool, 'WAR' );
assert.deepEqual( ranking.ranked.map( r => r.item.title ), [ 'Z test maul', 'Test maul' ] );
assert.deepEqual( [ ranking.empty, ranking.own, ranking.best.damage, ranking.best.delta, ranking.upgrades, ranking.ties ],
	[ 31, 34, 39, 5, 2, 2 ] );
assert.deepEqual( ranking.best.changes, { HP: 10, SV_DISEASE: -5 } );
assert.equal( engine.rankAmplificationDonors( host, pool, 'RNG' ).best.item, archer );
const combined = engine.rankAmplificationDonors( host, pool, [ 'RNG', 'WAR', 'NEC' ] );
assert.deepEqual( combined.ranked.map( row => row.item.title ), [ 'Z test maul', 'Test maul', 'Archer dagger' ] );
assert.equal( combined.best.damage, 39 );
assert.equal( engine.rankAmplificationDonors( host, pool, [ 'RNG', 'NEC' ] ).best.item, archer );
for ( const invalid of [ [], [ 'NEC', 'MAG' ], [ 'WAR', 'BAD' ], [ [ 'WAR' ] ] ] ) {
	assert.equal( engine.rankAmplificationDonors( host, pool, invalid ), null );
}
assert.equal( engine.rankAmplificationDonors( host, pool, 'NEC' ), null );
assert.equal( engine.rankAmplificationDonors( host, pool, '' ), null );
assert.equal( engine.rankAmplificationDonors( host, [], 'WAR' ).best, null );
const sameDmg = engine.rankAmplificationDonors( weaponRow( 'Same', { DMG: 18, DELAY: 22 } ), [ good ], 'WAR' );
assert.equal( sameDmg.best, null );
assert.equal( sameDmg.ties, 1 );
assert.equal( sameDmg.ranked[ 0 ].delta, 0 );
const split = weaponRow( 'Slow weapon', heavy, [ 'NEC', 'WAR' ] );
assert.equal( engine.rankAmplificationDonors( split, pool, 'NEC' ).best.delta, 17 );
assert.equal( engine.rankAmplificationDonors( split, pool, 'WAR' ).best.delta, 11 );
assert.equal( engine.rankAmplificationDonors( split, pool, [ 'WAR', 'NEC', 'RNG' ] ).best.delta, 17 );
const restricted = weaponRow( 'Bardic blade', slow, [ 'BRD', 'ROG', 'ENC' ] );
const rogueOnly = weaponRow( 'Shaman exalt', fast, [ 'SHM', 'ROG', 'BER' ] );
const eligibleDonors = combo => engine.rankAmplificationDonors( restricted, [ rogueOnly ], combo ).ranked;
assert.deepEqual( eligibleDonors( [ 'BRD', 'WAR', 'ENC' ] ), [] );
assert.deepEqual( eligibleDonors( [ 'BRD', 'SHM', 'ENC' ] ), [], 'different classes cannot qualify each side' );
assert.deepEqual( eligibleDonors( [ 'BRD', 'ROG', 'ENC' ] )[ 0 ].resultClasses, [ 'ROG' ] );
assert.deepEqual( engine.amplificationClasses( [ 'WAR', 'NONE' ], [ 'WAR' ] ), [] );
assert.deepEqual( engine.amplificationClasses( [ 'WAR' ], [] ), [] );
assert.deepEqual( engine.amplificationClasses( [ 'WAR' ], [ 'ROG' ] ), [] );
assert.deepEqual( engine.amplificationClasses( [ 'WAR', 'ROG', 'BRD' ], [ 'BRD', 'ROG' ] ), [ 'ROG', 'BRD' ] );
assert.deepEqual( engine.rankAmplificationDonors( restricted, [
	weaponRow( 'Dual class', fast, [ 'ENC', 'BRD' ] )
], [ 'ENC' ] ).ranked[ 0 ].resultClasses, [ 'BRD', 'ENC' ], 'selection never narrows the actual item classes' );
oldRules.revision = 5;
delete oldRules.amplification.donorPercent;
assert.equal( core.createEngine( oldRules ).scaleStat( 'DMG', 4, 11, slot ), 8 );
// Paired +11 examine windows, same base and other Exaltations in both views.
const ring = { AC: 20, HP: 5, MP: 20, END: 20, STR: 5, WT: 0.1 };
assert.deepEqual( engine.scaleItemStats( ring, 11 ),
	{ AC: 42, HP: 16, MP: 42, END: 42, STR: 16, WT: 0.1, SV_CORRUPTION: 11 } );
assert.deepEqual( engine.scaleItemStats( ring, 11, slot ),
	{ AC: 46, HP: 17, MP: 46, END: 46, STR: 17, WT: 0.1, SV_CORRUPTION: 13 } );
const fist = { DMG: 16, DELAY: 22, DMG_BONUS: 13, WT: 0.5 };
assert.deepEqual( engine.scaleItemStats( fist, 10 ),
	{ DMG: 32, DELAY: 22, DMG_BONUS: 13, WT: 0.1, ACCURACY: 25 } );
assert.deepEqual( engine.scaleItemStats( fist, 11 ),
	{ DMG: 33, DELAY: 22, DMG_BONUS: 13, WT: 0.1, ACCURACY: 27.5 } );
assert.deepEqual( engine.scaleItemStats( fist, 11, slot ),
	{ DMG: 36, DELAY: 22, DMG_BONUS: 13, WT: 0.1, ACCURACY: 27.5, SV_CORRUPTION: 2 } );
assert.deepEqual( engine.scaleItemStats( bow, 11, slot ), {
	DMG: 103, HP: 115, STR: 17, RANGE: 310, WT: 0.1, ACCURACY: 27.5, SV_CORRUPTION: 13
} );
assert.deepEqual( engine.scaleItemStats( bow, 10, slot ), engine.scaleItemStats( bow, 10 ) );
assert.deepEqual( engine.scaleItemStats( { DMG: 60, INT: -200, MP: -500, SV_MAGIC: 10 }, 11, { ...slot, ...amplified } ),
	{ DMG: 138, INT: -460, MP: -1150, SV_MAGIC: 23, ACCURACY: 27.5, SV_CORRUPTION: 2 } );
assert.deepEqual( engine.scaleItemStats( { DMG: 11, COLD_DMG: 4 }, 11, { ...slot, slots: [ 'AMMO' ] } ),
	{ DMG: 23, COLD_DMG: 4, SV_CORRUPTION: 2 } );
assert.deepEqual( engine.scaleItemStats( { DMG: 11 }, 11, { ...slot, slots: 'RANGE AMMO' } ),
	{ DMG: 25, ACCURACY: 27.5, SV_CORRUPTION: 2 } );
assert.deepEqual( engine.scaleItemStats( { HP: -25, SV_VOID: 25, HASTE: 5, BACKSTAB: 12 }, 11, slot ),
	{ HP: 0, SV_VOID: 36, HASTE: 16, BACKSTAB: 20 } );
let weightCases = 0;
// Independent integer oracle for every displayed base tenth through weight100.
for ( let tenths = 0; tenths <= 1000; tenths++ ) {
	for ( let rank = 0; rank <= 11; rank++ ) {
		const expected = Math.floor( ( tenths * ( 100 - 9 * rank ) + 99 ) / 100 ) / 10;
		assert.equal( engine.scaleStat( 'WT', tenths / 10, rank ), expected,
			`decimal ceiling for ${tenths}/10 at rank ${rank}` );
		weightCases++;
	}
}
// Genuine fractional ranks keep the reviewed logarithmic reduction unchanged.
for ( let rank = 1; rank < 10; rank++ ) {
	for ( let fraction = 1; fraction < 2 ** rank; fraction++ ) {
		for ( const base of [ 0.2, 0.3, 1, 2.5, 5, 100 ] ) {
			const expected = Math.max( 0, Math.ceil( base * ( 1 - 0.09 *
				( Math.log( 2 ** rank + fraction ) / Math.LN2 ) ) * 10 ) / 10 );
			assert.equal( engine.scaleStat( 'WT', base, rank, { fraction } ), expected );
			weightCases++;
		}
	}
}
// The arithmetic works with reviewed decimal rates/precision, not hardcoded9%.
for ( const [ rate, thousandths ] of [ [ 0, 0 ], [ 0.003, 3 ], [ 0.07, 70 ], [ 0.1, 100 ] ] ) {
	for ( const precision of [ 0, 1, 2, 3 ] ) {
		const customRules = clone( rules ); customRules.weight.perLog2 = rate; customRules.weight.precision = precision;
		const custom = core.createEngine( customRules ), factor = 10n ** BigInt( precision );
		for ( const hundredths of [ 11, 25, 100, 255, 500, 1001 ] ) {
			for ( let rank = 1; rank <= 10; rank++ ) {
				const numerator = BigInt( hundredths ) * BigInt( 1000 - thousandths * rank ) * factor;
				const expected = Number( ( numerator + 99999n ) / 100000n ) / Number( factor );
				assert.equal( custom.scaleStat( 'WT', hundredths / 100, rank ), expected );
				weightCases++;
			}
		}
	}
}
for ( const [ full, fraction, expected ] of [ [ 0, 0, 0 ], [ 1, 0, 2.5 ], [ 4, 1, 10.2 ],
	[ 4, 8, 11.4 ], [ 5, 4, 12.9 ], [ 8, 1, 20 ], [ 10, 0, 25 ] ] ) {
	assert.equal( engine.accuracyBonus( full, fraction ), expected );
}
assert.equal( engine.scaleStat( 'ACCURACY', 1.5, 5, { fraction: 4, weapon: true, accuracyPercent: true } ), 14.4 );
assert.equal( engine.scaleStat( 'ACCURACY', 4, 5, { weapon: true } ), 4, 'untyped Accuracy stays unchanged' );
assert.equal( engine.scaleStat( 'HP', null, 4 ), null, 'unknown stats stay unknown' );
assert.equal( engine.voidEligible( { STR: 0, DEX: 0 } ), false, 'zero fields do not qualify' );
assert.equal( engine.voidEligible( { STR: 4, DEX: null } ), false, 'unknown fields do not qualify' );
assert.equal( engine.voidEligible( [ 'STR', 'Strength' ] ), false, 'aliases count once' );
assert.equal( engine.voidBonus( [ 'STR', 'DEX' ], 5 ), 5 );
assert.equal( engine.voidBonus( [ 'HP', 'AC' ], 5 ), 5 );
assert.equal( engine.voidEligible( { AC: 0, HP: 0 } ), false, 'zero fields do not qualify' );
for ( const test of [
	{ name: 'Diamondine Earring', stats: { AC: 2, HP: 12, STR: 3 }, rank: 5, expected: 5 },
	{ name: 'Talisman of Kejaar Kerrath', stats: { HP_REGEN: 2, MANA_REGEN: 2, END_REGEN: 2 }, rank: 5, expected: 5 },
	{ name: 'Serpent Tooth', stats: { STR: 3, DMG: 13, BACKSTAB: 13 }, rank: 8, expected: 0 },
	{ name: 'Glowing Iron Pike', stats: { DMG: 9, DELAY: 36 }, rank: 4, expected: 0 },
	{ name: 'Single armor field', stats: { AC: 15 }, rank: 3, expected: 0 }
] ) {
	assert.equal( engine.voidBonus( test.stats, test.rank ), test.expected, `${test.name}: observed Void eligibility` );
	const scaled = engine.scaleItemStats( test.stats, test.rank );
	assert.equal( Object.prototype.hasOwnProperty.call( scaled, 'SV_CORRUPTION' ), test.expected > 0,
		`${test.name}: generated Void presence` );
	if ( test.expected ) { assert.equal( scaled.SV_CORRUPTION, test.expected ); }
}
for ( const excluded of [ 'HASTE', 'ATK', 'DMG', 'BACKSTAB', 'DELAY', 'WT' ] ) {
	assert.equal( engine.voidEligible( { AC: 2, [ excluded ]: 5 } ), false, `${excluded} cannot be a second Void qualifier` );
}
const voidAliases = [ 'SV_CORRUPTION', 'SV Corruption', 'SV.Corruption', 'SVCorruption',
	'SV_VOID', 'SV Void', 'SV.Void', 'SVVoid', 'Void', 'Corruption', 'ResistVoid', 'ResistCorruption' ];
for ( const alias of voidAliases ) {
	assert.equal( engine.canonicalStatKey( alias ), 'SV_CORRUPTION', `${alias}: canonical identity` );
	for ( const base of [ 0, -3, 3, 20, null ] ) {
		for ( const [ full, fraction, rank ] of [ [ -2, 10, 0 ], [ 0, 5, 0 ], [ 5, 31, 5 ], [ 11, 1, 11 ] ] ) {
			const stats = { STR: 5, DEX: 5, [ alias ]: base };
			assert.deepEqual( engine.scaleItemStats( stats, full, { fraction } ), {
				STR: rank ? 5 + rank : 5, DEX: rank ? 5 + rank : 5,
				[ alias ]: base > 0 ? base + rank : base
			}, `${alias}/${base}: exact explicit field suppresses a generated duplicate at ${full}+${fraction}` );
		}
	}
	assert.deepEqual( engine.scaleItemStats( { [ alias ]: 3 }, 5 ), { [ alias ]: 8 },
		`${alias}: intrinsic scaling does not require contextual qualifiers` );
	assert.equal( engine.voidEligible( { AC: 2, [ alias ]: 3 } ), false,
		`${alias}: intrinsic Void is not a second generated-Void qualifier` );
}
assert.deepEqual( engine.scaleItemStats( { AC: 0, HP: 0 }, 5, { fraction: 31 } ),
	{ AC: 0, HP: 0 }, 'zeroes do not generate Void' );
assert.deepEqual( engine.scaleItemStats( { DMG: 3 }, 5, { slots: [ 'AMMO' ] } ),
	{ DMG: 4 }, 'an absent unqualified field is not assumed to have base zero' );
let voidParityCases = 0;
for ( let full = 0; full <= 11; full++ ) {
	for ( let fraction = 0; fraction < ( full > 0 && full < 10 ? 2 ** full : 1 ); fraction++ ) {
		for ( const base of [ null, 0, 1, 3, 10, 11, 25, 100, -3, -10, -11, -25, -100 ] ) {
			assert.equal( engine.scaleStat( 'SV_CORRUPTION', base, full, { fraction } ),
				base > 0 ? base + full : base,
				`intrinsic Void flat scaling for ${base} at ${full}+${fraction}` );
			voidParityCases++;
		}
	}
}
assert.equal( engine.weaponEligible( { DMG: 18 }, [ 'AMMO' ] ), false );
assert.equal( engine.weaponEligible( { DMG: 18 }, [ 'RANGE', 'AMMO' ] ), true );
assert.equal( engine.weaponEligible( { COLD_DMG: 18 }, [ 'PRIMARY' ] ), false );
assert.deepEqual( engine.scaleItemStats( { BACKSTAB_DMG: 12, DMG: 20, STR: 0, DEX: 5, HP: null },
	5, { slots: [ 'PRIMARY' ] } ), { BACKSTAB_DMG: 15, DMG: 30, STR: 0, DEX: 10, HP: null, ACCURACY: 12.5 } );
assert.deepEqual( engine.scaleItemStats( { STR: 0, DEX: 5, SV_CORRUPTION: 3 }, 0 ),
	{ STR: 0, DEX: 5, SV_CORRUPTION: 3 }, 'tier zero does not generate contextual fields' );

for ( const mutate of [ value => { value.schemaVersion = 2; }, value => { value.engineVersion = 1; },
	value => { value.engineVersion = 3; },
	value => { value.maxTier = 10; }, value => { value.mergeMaxTier = 11; }, value => { value.amplification.percent = -1; }, value => { value.revision = 0; }, value => { value.extra = 1; },
	value => { value.primary.divisor = 0; }, value => { value.weight.perLog2 = 10; },
	value => { value.accuracy.precision = 4; }, value => { value.flat.perTier = NaN; },
	value => { value.range.perTier = -1; }, value => { value.primary = []; },
	value => { value.void.minimumQualifiers = 20; } ] ) {
	const invalid = clone( rules ); mutate( invalid );
	assert.equal( core.validateRules( invalid ), false );
	assert.throws( () => core.createEngine( invalid ), /Unsupported/ );
}
const changed = clone( rules ); changed.revision++; changed.range.perTier = 20;
const changedEngine = core.createEngine( changed ); changed.range.perTier = 99;
assert.equal( changedEngine.scaleStat( 'RANGE', 100, 2 ), 140, 'validated rules own an immutable copy' );
assert.equal( engine.scaleStat( 'RANGE', 100, 2 ), 120, 'existing engine remains stable during review' );
assert.equal( Object.isFrozen( changedEngine.rules.range ), true );

const browser = {};
vm.runInNewContext( fs.readFileSync( path.join( directory, 'item-scaling-core.js' ), 'utf8' ), browser );
assert.equal( browser.EQLItemScalingCore.createEngine( rules ).scaleStat( 'BACKSTAB', 12, 5 ), 15,
	'the exact same bytes run as a browser script without require/eval of downloaded data' );
assert.equal( browser.EQLItemScalingCore.createEngine( rules ).scaleStat( 'WT', 2.5, 8 ), 0.7,
	'the browser engine uses the same exact decimal weight ceiling' );
assert.equal( browser.EQLItemScalingCore.createEngine( rules ).scaleStat( 'SVVoid', 25, 5, { fraction: 16 } ), 30,
	'the browser and CommonJS engine preserve the same intrinsic Void base' );
console.log( `Shared item scaling: ${cases.length} stat cases, ${weightCases} weight boundaries/states, ${voidParityCases} intrinsic Void/save states, contextual fields, strict JSON validation, versioning and browser/CommonJS parity pass.` );

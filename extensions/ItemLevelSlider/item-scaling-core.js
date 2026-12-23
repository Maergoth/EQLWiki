/**
 * Shared EQL item scaling kernel. The wiki owns this source and its JSON rules.
 * Consumers vendor the exact kernel and rules from reviewed source at release time.
 * Copyright (c) 2026 Maergoth. SPDX-License-Identifier: MIT
 * See item-scaling-core.LICENSE for the complete license.
 */
( function ( root, factory ) {
	'use strict';
	var api = factory();
	if ( typeof module === 'object' && module.exports ) {
		module.exports = api;
	}
	root.EQLItemScalingCore = api;
}( typeof globalThis !== 'undefined' ? globalThis : this, function () {
	'use strict';
	var PRIMARY = [ 'AC', 'HP', 'MP', 'END', 'STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA',
		'SV_MAGIC', 'SV_FIRE', 'SV_COLD', 'SV_POISON', 'SV_DISEASE' ];
	var FLAT = [ 'HP_REGEN', 'MANA_REGEN', 'END_REGEN', 'HASTE' ];
	var DONOR_STATS = [ 'HP', 'STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA',
		'SV_MAGIC', 'SV_FIRE', 'SV_COLD', 'SV_POISON', 'SV_DISEASE' ];
	var VOID_QUALIFIERS = PRIMARY.concat( [ 'HP_REGEN', 'MANA_REGEN', 'END_REGEN' ] );
	var ALIASES = {
		ATK_DELAY: 'DELAY', ATTACK_DELAY: 'DELAY',
		DAMAGE: 'DMG', BASE_DMG: 'DMG', MANA: 'MP', ENDURANCE: 'END', ENDUR: 'END',
		BACKSTAB_DMG: 'BACKSTAB', BACKSTAB_DAMAGE: 'BACKSTAB', WEIGHT: 'WT',
		STRENGTH: 'STR', STAMINA: 'STA', AGILITY: 'AGI', DEXTERITY: 'DEX',
		WISDOM: 'WIS', INTELLIGENCE: 'INT', CHARISMA: 'CHA',
		MAGIC: 'SV_MAGIC', FIRE: 'SV_FIRE', COLD: 'SV_COLD', POISON: 'SV_POISON', DISEASE: 'SV_DISEASE',
		RESISTMAGIC: 'SV_MAGIC', RESISTFIRE: 'SV_FIRE', RESISTCOLD: 'SV_COLD',
		RESISTPOISON: 'SV_POISON', RESISTDISEASE: 'SV_DISEASE', RESISTCORRUPTION: 'SV_CORRUPTION',
		SV_VOID: 'SV_CORRUPTION', SVVOID: 'SV_CORRUPTION', SVCORRUPTION: 'SV_CORRUPTION',
		VOID: 'SV_CORRUPTION', CORRUPTION: 'SV_CORRUPTION', RESISTVOID: 'SV_CORRUPTION',
		HPREGEN: 'HP_REGEN', MANAREGEN: 'MANA_REGEN',
		ENDURANCEREGEN: 'END_REGEN', ENDURANCE_REGEN: 'END_REGEN', ENDUR_REGEN: 'END_REGEN',
		MP_REGEN: 'MANA_REGEN', HP_REGENERATION: 'HP_REGEN', MANA_REGENERATION: 'MANA_REGEN',
		ENDURANCE_REGENERATION: 'END_REGEN'
	};
	function canonicalStatKey( key ) {
		key = String( key || '' ).trim().replace( /[\s.-]+/g, '_' ).toUpperCase();
		return Object.prototype.hasOwnProperty.call( ALIASES, key ) ? ALIASES[ key ] : key;
	}
	function statFamily( key ) {
		key = canonicalStatKey( key );
		if ( PRIMARY.indexOf( key ) !== -1 ) { return 'primary'; }
		if ( key === 'SV_CORRUPTION' || FLAT.indexOf( key ) !== -1 ) { return 'flat'; }
		return ( { DMG: 'damage', BACKSTAB: 'backstab', RANGE: 'range', WT: 'weight' } )[ key ] || null;
	}
	function exactKeys( object, keys ) {
		return object && typeof object === 'object' && !Array.isArray( object ) &&
			Object.keys( object ).length === keys.length && keys.every( function ( key ) {
				return Object.prototype.hasOwnProperty.call( object, key );
			} );
	}
	function numberIn( value, min, max, integer ) {
		return typeof value === 'number' && Number.isFinite( value ) && value >= min && value <= max &&
			( !integer || Number.isInteger( value ) );
	}
	/** Unknown algorithms/fields and unreasonable coefficients fail closed. */
	function validateRules( rules ) {
		if ( !exactKeys( rules, [ 'schemaVersion', 'engineVersion', 'revision', 'maxTier', 'mergeMaxTier', 'amplification', 'primary',
			'damage', 'backstab', 'range', 'flat', 'weight', 'accuracy', 'void' ] ) ||
			rules.schemaVersion !== 1 || rules.engineVersion !== 2 || rules.maxTier !== 11 || rules.mergeMaxTier !== 10 ||
			!numberIn( rules.revision, 1, Number.MAX_SAFE_INTEGER, true ) ) { return false; }
		var sections = [
			[ 'amplification', { percent: [ 0, 100, true ], voidBonus: [ 0, 100, true ] } ],
			[ 'primary', { smallThreshold: [ 1, 100, true ], divisor: [ 1, 1000 ] } ],
			[ 'damage', { divisor: [ 1, 1000 ] } ], [ 'backstab', { divisor: [ 1, 1000 ] } ],
			[ 'range', { perTier: [ 0, 1000, true ] } ], [ 'flat', { perTier: [ 0, 100, true ] } ],
			[ 'weight', { perLog2: [ 0, 0.1 ], minimumBase: [ 0, 10 ], precision: [ 0, 3, true ] } ],
			[ 'accuracy', { perLog2: [ 0, 100 ], precision: [ 0, 3, true ] } ],
			[ 'void', { minimumQualifiers: [ 1, VOID_QUALIFIERS.length, true ], perTier: [ 0, 100, true ] } ]
		];
		// A cached wiki page may briefly have the previous revision's config.
		if ( rules.revision >= 6 ) { sections[ 0 ][ 1 ].donorPercent = [ 1, 100, true ]; }
		return sections.every( function ( section ) {
			var value = rules[ section[ 0 ] ], fields = section[ 1 ];
			return exactKeys( value, Object.keys( fields ) ) && Object.keys( fields ).every( function ( key ) {
				var bounds = fields[ key ];
				return numberIn( value[ key ], bounds[ 0 ], bounds[ 1 ], bounds[ 2 ] );
			} );
		} );
	}
	function freeze( value ) {
		Object.keys( value ).forEach( function ( key ) {
			if ( value[ key ] && typeof value[ key ] === 'object' ) { freeze( value[ key ] ); }
		} );
		return Object.freeze( value );
	}

	function decimalFraction( value ) {
		var parts = String( value ).split( /e/i ), decimal = parts[ 0 ].split( '.' ),
			numerator = Number( decimal.join( '' ) ), power = ( decimal[ 1 ] || '' ).length - Number( parts[ 1 ] || 0 ), denominator;
		while ( power > 0 && numerator % 10 === 0 ) { numerator /= 10; power--; }
		if ( power < 0 ) { numerator *= Math.pow( 10, -power ); power = 0; }
		denominator = Math.pow( 10, power );
		return Number.isSafeInteger( numerator ) && Number.isSafeInteger( denominator ) ?
			{ numerator: numerator, denominator: denominator } : null;
	}
	// Whole ranks have an exact decimal result before display ceiling. Integer
	// remainder avoids turning 7.000000000000001 into an extra displayed tenth,
	// without snapping genuinely fractional values down with an epsilon.
	function wholeRankWeight( base, rank, perRank, factor ) {
		var weight = decimalFraction( base ), rate = decimalFraction( perRank ), remaining, numerator, denominator, remainder;
		if ( !weight || !rate || !Number.isSafeInteger( rate.numerator * rank ) ) { return null; }
		remaining = rate.denominator - rate.numerator * rank;
		numerator = weight.numerator * remaining;
		denominator = weight.denominator * rate.denominator;
		if ( !Number.isSafeInteger( numerator ) || !Number.isSafeInteger( numerator * factor ) ||
			!Number.isSafeInteger( denominator ) || denominator <= 0 ) { return null; }
		numerator *= factor;
		remainder = numerator % denominator;
		return ( ( numerator - remainder ) / denominator + ( remainder > 0 ? 1 : 0 ) ) / factor;
	}
	function createEngine( input ) {
		if ( !validateRules( input ) ) { throw new TypeError( 'Unsupported EQL item scaling rules.' ); }
		var rules = freeze( JSON.parse( JSON.stringify( input ) ) );
		function normalizeRank( full, fraction ) {
			full = Math.max( 0, Math.min( rules.maxTier, Math.floor( Number( full ) || 0 ) ) );
			var denom = Math.pow( 2, full );
			fraction = full === 0 || full >= rules.mergeMaxTier ? 0 :
				Math.max( 0, Math.min( denom - 1, Math.floor( Number( fraction ) || 0 ) ) );
			return { full: full, fraction: fraction, denom: denom };
		}
		function effectiveLevel( full, fraction ) {
			var state = normalizeRank( full, fraction );
			return state.full + state.fraction / state.denom;
		}
		function mergeLevel( state ) {
			return state.fraction ? Math.log2( state.denom + state.fraction ) : state.full;
		}
		function accuracyBonus( full, fraction ) {
			var state = normalizeRank( full, fraction ), factor = Math.pow( 10, rules.accuracy.precision );
			return state.full <= 0 ? 0 : Math.floor( factor * rules.accuracy.perLog2 * mergeLevel( state ) + 1e-9 ) / factor;
		}
		function voidEligible( stats ) {
			var keys = Array.isArray( stats ) ? stats : Object.keys( stats || {} ).filter( function ( key ) {
				return Number.isFinite( Number( stats[ key ] ) ) && Number( stats[ key ] ) > 0;
			} ), found = {};
			keys.forEach( function ( key ) {
				key = canonicalStatKey( key );
				if ( VOID_QUALIFIERS.indexOf( key ) !== -1 ) { found[ key ] = true; }
			} );
			return Object.keys( found ).length >= rules.void.minimumQualifiers;
		}
		function voidBonus( stats, full, amplified ) {
			var rank = normalizeRank( full, 0 ).full;
			return ( voidEligible( stats ) ? rank * rules.void.perTier : 0 ) +
				( rank === rules.maxTier && amplified === true ? rules.amplification.voidBonus : 0 );
		}
		// Calculate the donor at the last merge rank, independent of the host.
		// Compare integer remainders so exactly half a point stays down.
		function damageBonus( base, delay, hostDelay ) {
			var damage = scaleStat( 'DMG', base, rules.mergeMaxTier );
			var numerator = damage * hostDelay * rules.amplification.donorPercent;
			var denominator = delay * 100;
			if ( !Number.isSafeInteger( numerator ) || !Number.isSafeInteger( denominator ) ) { return null; }
			var remainder = numerator % denominator;
			return ( numerator - remainder ) / denominator + ( remainder > denominator / 2 ? 1 : 0 );
		}
		function donorStat( key, base ) {
			return Math.floor( scaleStat( key, base, rules.mergeMaxTier ) * rules.amplification.donorPercent / 100 );
		}
		function normalizedWeapon( stats ) {
			var result = Object.create( null );
			Object.keys( stats || {} ).forEach( function ( raw ) {
				var key = canonicalStatKey( raw ), value = stats[ raw ];
				if ( key !== 'DMG' && key !== 'DELAY' && DONOR_STATS.indexOf( key ) < 0 && key !== 'SV_CORRUPTION' ) { return; }
				result[ key ] = Number.isSafeInteger( value ) && ( !( key in result ) || result[ key ] === value ) ? value : null;
			} );
			return result.DMG > 0 && result.DELAY > 0 ? result : null;
		}
		/** Inputs are unranked weapon stats. An unresolved swap cannot imply a self donor. */
		function amplificationBonuses( hostStats, donorStats ) {
			var host = normalizedWeapon( hostStats ), donor = normalizedWeapon( donorStats );
			if ( !host || !donor || !rules.amplification.donorPercent ) { return null; }
			var damage = damageBonus( donor.DMG, donor.DELAY, host.DELAY );
			if ( damage === null ) { return null; }
			var bonuses = { DMG: damage };
			if ( !( 'SV_CORRUPTION' in host ) ) { bonuses.SV_CORRUPTION = rules.amplification.voidBonus; }
			DONOR_STATS.forEach( function ( key ) {
				if ( donor[ key ] > 0 && host[ key ] !== null ) {
					var bonus = donorStat( key, donor[ key ] );
					if ( bonus ) { bonuses[ key ] = bonus; }
				}
			} );
			return bonuses;
		}
		function amplification( key, base, state, options ) {
			if ( state.full !== rules.maxTier || options.amplified !== true ) { return 0; }
			var slots = Array.isArray( options.slots ) ? options.slots.join( ' ' ) : String( options.slots || '' );
			if ( /^\s*AMMO(?:\s+AMMO)*\s*$/i.test( slots ) ) { return 0; }
			if ( rules.amplification.donorPercent && base > 0 ) {
				// A weapon's own delay cancels out of the ratio.
				if ( key === 'DMG' ) { return damageBonus( base, 1, 1 ) || 0; }
				if ( options.weapon && DONOR_STATS.indexOf( key ) !== -1 ) { return donorStat( key, base ); }
			}
			return Math.floor( Math.abs( base ) * rules.amplification.percent / 100 );
		}
		function weaponEligible( stats, slots ) {
			var damage = Object.keys( stats || {} ).some( function ( key ) {
				return canonicalStatKey( key ) === 'DMG' && Number( stats[ key ] ) > 0;
			} );
			var slotText = ( Array.isArray( slots ) ? slots.join( ' ' ) : String( slots || '' ) ).toUpperCase();
			return damage && !( /\bAMMO\b/.test( slotText ) && !/\b(?:PRIMARY|SECONDARY|RANGE)\b/.test( slotText ) );
		}
		function scaleStat( key, base, full, options ) {
			options = options || {};
			if ( base === null ) { return null; }
			key = canonicalStatKey( key );
			base = Number( base );
			var state = normalizeRank( full, options.fraction );
			if ( !Number.isFinite( base ) || state.full <= 0 ) { return base; }
			var family = statFamily( key );
			if ( family === 'primary' ) {
				if ( base === 0 ) { return 0; }
				var magnitude = Math.abs( base ), small = magnitude <= rules.primary.smallThreshold;
				if ( base < 0 && options.amplifyNegatives !== true ) {
					return Math.min( 0, base + ( small ? state.full :
						Math.floor( magnitude * mergeLevel( state ) / rules.primary.divisor ) ) );
				}
				// Neg=yes mirrors the positive curve, including truncation before restoring the sign.
				var scaled = small ? magnitude + state.full :
					Math.floor( magnitude + magnitude * mergeLevel( state ) / rules.primary.divisor );
				scaled += amplification( key, base, state, options );
				return base < 0 ? -scaled : scaled;
			}
			if ( family === 'damage' || family === 'backstab' ) {
				var level = family === 'damage' ? mergeLevel( state ) : effectiveLevel( state.full, state.fraction );
				return base > 0 ? base + Math.floor( base * level / rules[ family ].divisor ) +
					amplification( key, base, state, options ) : base;
			}
			if ( family === 'range' ) { return base > 0 ? base + rules.range.perTier * state.full : base; }
			if ( family === 'flat' ) { return base > 0 ? base + rules.flat.perTier * state.full : base; }
			if ( family === 'weight' && base > rules.weight.minimumBase ) {
				var factor = Math.pow( 10, rules.weight.precision ), whole = state.fraction === 0 ?
					wholeRankWeight( base, state.full, rules.weight.perLog2, factor ) : null;
				if ( whole !== null ) { return Math.max( 0, whole ); }
				return Math.max( 0, Math.ceil( base * ( 1 - rules.weight.perLog2 * mergeLevel( state ) ) * factor ) / factor );
			}
			if ( key === 'ACCURACY' && options.weapon && options.accuracyPercent ) {
				return base + accuracyBonus( state.full, state.fraction );
			}
			return base;
		}
		/** Preserve caller keys; generated fields use the app's canonical names. */
		function scaleItemStats( stats, full, options ) {
			stats = stats || {}; options = options || {};
			var result = {}, keys = Object.keys( stats ), weapon = weaponEligible( stats, options.slots ), accuracyKey;
			var swapping = options.amplified === true && options.amplificationDonor !== undefined &&
				normalizeRank( full, 0 ).full === rules.maxTier;
			var self = swapping ? false : options.amplified;
			keys.forEach( function ( key ) {
				if ( canonicalStatKey( key ) === 'ACCURACY' ) { accuracyKey = key; }
				Object.defineProperty( result, key, { value: scaleStat( key, stats[ key ], full, {
					fraction: options.fraction, weapon: weapon, accuracyPercent: options.accuracyPercent,
					amplifyNegatives: options.amplifyNegatives, amplified: self, slots: options.slots
				} ), writable: true, enumerable: true, configurable: true } );
			} );
			if ( normalizeRank( full, 0 ).full > 0 ) {
				if ( weapon && !accuracyKey ) { result.ACCURACY = accuracyBonus( full, options.fraction ); }
				// Explicit Void scales from its own base; only generate a missing field.
				var generatedVoid = voidBonus( stats, full, self );
				if ( generatedVoid && !keys.some( function ( key ) { return canonicalStatKey( key ) === 'SV_CORRUPTION'; } ) ) {
					result.SV_CORRUPTION = generatedVoid;
				}
			}
			if ( swapping && weapon ) {
				var bonuses = amplificationBonuses( stats, options.amplificationDonor );
				Object.keys( bonuses || {} ).forEach( function ( key ) {
					var source = keys.find( function ( raw ) { return canonicalStatKey( raw ) === key; } ) || key;
					if ( result[ source ] === undefined ) { result[ source ] = 0; }
					if ( Number.isFinite( result[ source ] ) ) { result[ source ] += bonuses[ key ]; }
				} );
			}
			return result;
		}
		// Adapters expand ALL and ALL EXCEPT before calling. The final item
		// keeps the whole intersection, independently of the viewing character.
		function validClasses( codes ) {
			return Array.isArray( codes ) && codes.length > 0 && codes.length <= 16 &&
				codes.every( function ( code ) {
					return typeof code === 'string' &&
						/^(WAR|CLR|PAL|RNG|SHD|DRU|MNK|BRD|ROG|SHM|NEC|WIZ|MAG|ENC|BST|BER)$/.test( code );
				} );
		}
		function amplificationClasses( weapon, donor ) {
			if ( !validClasses( weapon ) || !validClasses( donor ) ) { return []; }
			return weapon.filter( function ( code, index ) {
				return weapon.indexOf( code ) === index && donor.includes( code );
			} );
		}
		// Catalog rows carry arrays. Item cards provide the text of the Slot line.
		// Preserve the extra equip slots of multi-use weapons. A shared extra
		// slot alone never qualifies a pair of weapons for amplification.
		var weaponPositions = [ 'PRIMARY', 'SECONDARY', 'RANGE' ];
		var itemPositions = weaponPositions.concat( [
			'AMMO', 'EAR', 'HEAD', 'FACE', 'NECK', 'SHOULDERS', 'ARMS', 'BACK', 'WRIST',
			'HANDS', 'FINGER', 'CHEST', 'LEGS', 'WAIST', 'FEET', 'CHARM', 'POWER SOURCE'
		] );
		function isWeaponSlot( slot ) { return weaponPositions.includes( slot ); }
		function weaponSlots( slots ) {
			var values = typeof slots === 'string' ?
				slots.replace( /\bPOWER\s+SOURCE\b/gi, 'POWER_SOURCE' ).split( /[\s,\/|]+/ ) : slots;
			if ( !Array.isArray( values ) ) { return []; }
			var normalized = values.map( function ( value ) {
				return typeof value === 'string' ? value.trim().toUpperCase()
					.replace( /^RANGED$/, 'RANGE' ).replace( /^POWER_SOURCE$/, 'POWER SOURCE' ) : '';
			} );
			if ( !normalized.some( isWeaponSlot ) ) { return []; }
			return itemPositions.filter( function ( slot ) { return normalized.includes( slot ); } );
		}
		function amplificationSlots( weapon, donor ) {
			var allowed = weaponSlots( donor );
			var shared = weaponSlots( weapon ).filter( function ( slot ) { return allowed.includes( slot ); } );
			return shared.some( isWeaponSlot ) ? shared : [];
		}
		// Check the build against the resulting item before ranking or searching.
		function rankAmplificationDonors( host, donors, classes ) {
			var codes = Array.isArray( classes ) ? classes : [ classes ];
			if ( !host || !amplificationClasses( host.classes, codes ).length ) { return null; }
			function identity( item ) {
				return item && typeof item.title === 'string' ?
					item.title.replace( /[_\s]+/g, ' ' ).trim().toLowerCase() : '';
			}
			var title = identity( host );
			var hostSlots = weaponSlots( host.slots );
			if ( !title || !Array.isArray( donors ) || !hostSlots.length ||
				!amplificationBonuses( host.stats, host.stats ) ) { return null; }
			var options = { slots: host.slots, amplifyNegatives: host.amplifyNegatives === true };
			var empty = scaleItemStats( host.stats, rules.maxTier, options );
			options.amplified = true;
			var own = scaleItemStats( host.stats, rules.maxTier, options );
			var ownBonuses = {}, ranked = [], byTitle = new Map();
			Object.keys( own ).forEach( function ( raw ) {
				var key = canonicalStatKey( raw );
				if ( key === 'DMG' ) { return; }
				var change = own[ raw ] - ( empty[ raw ] || 0 );
				if ( Number.isFinite( change ) && change ) { ownBonuses[ key ] = change; }
			} );
			if ( !Number.isFinite( empty.DMG ) || !Number.isFinite( own.DMG ) ) { return null; }
			donors.forEach( function ( item ) {
				var key = identity( item );
				if ( key && key !== title ) { byTitle.set( key, byTitle.has( key ) ? null : item ); }
			} );
			byTitle.forEach( function ( item ) {
				if ( !item || item.event ) { return; }
				var resultClasses = amplificationClasses( host.classes, item.classes );
				if ( !resultClasses.some( function ( code ) { return codes.includes( code ); } ) ) { return; }
				var resultSlots = amplificationSlots( hostSlots, item.slots );
				if ( !resultSlots.length ) { return; }
				var bonuses = amplificationBonuses( host.stats, item.stats );
				if ( !bonuses ) { return; }
				var damage = empty.DMG + bonuses.DMG, changes = {};
				Object.keys( Object.assign( {}, ownBonuses, bonuses ) ).forEach( function ( key ) {
					var delta = ( bonuses[ key ] || 0 ) - ( ownBonuses[ key ] || 0 );
					if ( key !== 'DMG' && delta ) { changes[ key ] = delta; }
				} );
				ranked.push( { item: item, damage: damage, delta: damage - own.DMG,
					bonuses: bonuses, changes: changes, resultClasses: resultClasses, resultSlots: resultSlots } );
			} );
			ranked.sort( function ( a, b ) {
				return b.damage - a.damage || ( b.bonuses.HP || 0 ) - ( a.bonuses.HP || 0 ) ||
					a.item.title.localeCompare( b.item.title, 'en' );
			} );
			var best = ranked.length && ranked[ 0 ].delta > 0 ? ranked[ 0 ] : null;
			return { empty: empty.DMG, own: own.DMG, ranked: ranked, best: best, ownBonuses: ownBonuses,
				upgrades: ranked.filter( function ( row ) { return row.delta > 0; } ).length,
				ties: ranked.filter( function ( row ) { return row.damage === ( best ? best.damage : own.DMG ); } ).length };
		}
		return Object.freeze( { rules: rules, revision: rules.revision, normalizeRank: normalizeRank,
			rankAmplificationDonors: rankAmplificationDonors,
			amplificationClasses: amplificationClasses,
			weaponSlots: weaponSlots,
			amplificationSlots: amplificationSlots,
			amplificationBonuses: amplificationBonuses,
			canonicalStatKey: canonicalStatKey, statFamily: statFamily, effectiveLevel: effectiveLevel,
			accuracyBonus: accuracyBonus, voidEligible: voidEligible, voidBonus: voidBonus,
			weaponEligible: weaponEligible, scaleStat: scaleStat, scaleItemStats: scaleItemStats } );
	}
	return Object.freeze( { schemaVersion: 1, engineVersion: 2, validateRules: validateRules,
		createEngine: createEngine, canonicalStatKey: canonicalStatKey, statFamily: statFamily } );
} ) );

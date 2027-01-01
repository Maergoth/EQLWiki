/**
 * ItemLevelSlider - EQLegends item level scaling
 *
 * Formula ownership: item-scaling-core.js + item-scaling-rules.json.
 * This adapter retains only template parsing, slider positions and presentation.
 * See README.md for shared consumers, formula assumptions and update procedure.
 *
 * Slider mapping:
 *   The slider uses a compressed exponential visual curve.
 *   It is not one physical slider unit per fractional state.
 *   +/- buttons still move by one exact fractional state.
 */

( function ( $, mw ) {
	'use strict';

	var scaling = window.EQLItemScalingCore.createEngine( mw.config.get( 'wgEQLItemScalingRules' ) );
	var MAX_FULL_LEVEL = scaling.rules.maxTier;
	var STORAGE_KEY = 'ils-default-level-v2';
	var LEGACY_STORAGE_KEY = 'ils-default-level';
	var CLASS_NAMES = {
		WAR: 'Warrior', PAL: 'Paladin', RNG: 'Ranger', SHD: 'Shadow Knight',
		BRD: 'Bard', ROG: 'Rogue', MNK: 'Monk', SHM: 'Shaman', CLR: 'Cleric',
		DRU: 'Druid', NEC: 'Necromancer', WIZ: 'Wizard', MAG: 'Magician',
		ENC: 'Enchanter', BST: 'Beastlord', BER: 'Berserker'
	};
	var donorRequest;

	var SLIDER_MAX = 10000;
	var SLIDER_CURVE = 0.25;
	var SLIDER_BASE_WEIGHT = 0.25;

	var sliderCounter = 0;

	var configuredDefaultLevel = mw.config.get( 'wgItemLevelDefault', 0 );
	var configuredDefaultFraction = mw.config.get( 'wgItemLevelDefaultFraction', 0 );

	var scalableStats = [
		'ENDURANCE REGENERATION',
		'MANA REGENERATION',
		'HP REGENERATION',
		'ENDURANCE REGEN',
		'ENDUR REGEN',
		'END REGEN',
		'MANA REGEN',
		'MP REGEN',
		'HP REGEN',

		'SV DISEASE',
		'SV POISON',
		'SV MAGIC',
		'SV COLD',
		'SV FIRE',
		'SV CORRUPTION',
		'SV VOID',
		'SVCORRUPTION',
		'SVVOID',
		'RESISTCORRUPTION',
		'RESISTVOID',
		'CORRUPTION',
		'VOID',

		'BACKSTAB DAMAGE',
		'BACKSTAB DMG',
		'BACKSTAB',
		'ACCURACY',

		'DAMAGE',
		'DMG',

		'AC',
		'HP',
		'MP',
		'MANA',
		'ENDUR',
		'END',

		'STR',
		'STA',
		'AGI',
		'DEX',
		'WIS',
		'INT',
		'CHA',

		'MAGIC',
		'FIRE',
		'COLD',
		'POISON',
		'DISEASE',

		'RANGE',

		'HASTE',
		'WEIGHT',
		'WT'
	];

	function canonicalStatKey( statName ) {
		return scaling.canonicalStatKey( statName );
	}

	function buildStatRegex() {
		var sorted = scalableStats.slice().sort( function ( a, b ) {
			return b.length - a.length;
		} );

		var escaped = sorted.map( function ( s ) {
			var label = s.replace( /[.*+?^${}()|[\]\\]/g, '\\$&' );
			return /^SV (?:VOID|CORRUPTION)$/.test( s ) ? label.replace( ' ', '[.\\s_]+' ) : label;
		} );

		return new RegExp(
			'(\\b(?:' + escaped.join( '|' ) + ')\\b)' +
			'(:\\s*)' +
			'([+\\-]?)' +
			'(\\d+(?:\\.\\d+)?)' +
			'(\\s*%?)',
			'gi'
		);
	}

	function getStatLinePrefix( html, offset ) {
		var before = String( html || '' ).slice( 0, offset );
		var boundaryRegex = /(?:<br\b[^>]*>|<\/(?:div|p|li|td|tr)>|\r?\n)/gi;
		var match;
		var boundaryEnd = 0;
		var segment;

		while ( ( match = boundaryRegex.exec( before ) ) !== null ) {
			boundaryEnd = boundaryRegex.lastIndex;
		}

		segment = before.slice( boundaryEnd )
			.replace( /<[^>]*>/g, '' )
			.replace( /&nbsp;/gi, ' ' )
			.replace( /\u00a0/g, ' ' )
			.replace( /\s+/g, ' ' )
			.trim();

		return segment;
	}

	function isStandaloneDamageField( html, offset ) {
		/*
		 * DMG is only scalable when it is the actual field label:
		 *     DMG: 11
		 *
		 * Do not treat the DMG token inside these as weapon damage:
		 *     Cold DMG: 4
		 *     Backstab DMG: 15
		 *     Bane DMG: 3
		 */
		return getStatLinePrefix( html, offset ) === '';
	}

	function buildLevelStates() {
		var states = [
			{
				full: 0,
				fraction: 0,
				denom: 1
			}
		];

		for ( var full = 1; full <= MAX_FULL_LEVEL; full++ ) {
			var denom = Math.pow( 2, full );
			var maxFraction = full >= scaling.rules.mergeMaxTier ? 0 : denom - 1;

			for ( var fraction = 0; fraction <= maxFraction; fraction++ ) {
				states.push( {
					full: full,
					fraction: fraction,
					denom: denom
				} );
			}
		}

		return states;
	}

	function getSliderLevelWeight( full ) {
		if ( full <= 0 ) {
			return SLIDER_BASE_WEIGHT;
		}

		return Math.pow( 2, full * SLIDER_CURVE );
	}

	function buildSliderBands() {
		var bands = [];
		var total = 0;
		var full;
		var weight;

		for ( full = 0; full < MAX_FULL_LEVEL; full++ ) {
			weight = getSliderLevelWeight( full );

			bands.push( {
				full: full,
				start: total,
				end: total + weight,
				weight: weight
			} );

			total += weight;
		}

		return {
			bands: bands,
			total: total
		};
	}

	var levelStates = buildLevelStates();
	var sliderBands = buildSliderBands();

	function getSliderBandByFullLevel( full ) {
		var i;

		for ( i = 0; i < sliderBands.bands.length; i++ ) {
			if ( sliderBands.bands[ i ].full === full ) {
				return sliderBands.bands[ i ];
			}
		}

		return null;
	}

	function stateToSliderPosition( state ) {
		var band;
		var fractionProgress;
		var weightedPosition;

		if ( !state || state.full <= 0 ) {
			return 0;
		}

		if ( state.full >= MAX_FULL_LEVEL ) {
			return SLIDER_MAX;
		}

		band = getSliderBandByFullLevel( state.full );

		if ( !band ) {
			return 0;
		}

		fractionProgress = state.fraction / state.denom;
		weightedPosition = band.start + ( band.weight * fractionProgress );

		return Math.round( weightedPosition / sliderBands.total * SLIDER_MAX );
	}

	/*
	 * Keep the exact visual position assigned to every valid level state.
	 * There are fewer states than slider positions, so these positions are
	 * unique and can be decoded with a small binary search.
	 *
	 * This also makes stateToSliderPosition -> sliderPositionToStateIndex a
	 * stable round trip at whole-level band boundaries.
	 */
	var stateSliderPositions = levelStates.map( stateToSliderPosition );

	function sliderPositionToStateIndex( position ) {
		var low = 0;
		var high = stateSliderPositions.length - 1;
		var middle;
		var middlePosition;
		var lowerDistance;
		var upperDistance;

		position = parseInt( position, 10 );

		if ( isNaN( position ) || position <= 0 ) {
			return 0;
		}

		if ( position >= SLIDER_MAX ) {
			return stateSliderPositions.length - 1;
		}

		while ( low <= high ) {
			middle = Math.floor( ( low + high ) / 2 );
			middlePosition = stateSliderPositions[ middle ];

			if ( middlePosition === position ) {
				return middle;
			}

			if ( middlePosition < position ) {
				low = middle + 1;
			} else {
				high = middle - 1;
			}
		}

		if ( low >= stateSliderPositions.length ) {
			return stateSliderPositions.length - 1;
		}

		if ( high < 0 ) {
			return 0;
		}

		lowerDistance = position - stateSliderPositions[ high ];
		upperDistance = stateSliderPositions[ low ] - position;

		return upperDistance < lowerDistance ? low : high;
	}

	function getEffectiveLevel( state ) {
		return state ? scaling.effectiveLevel( state.full, state.fraction ) : 0;
	}

	function clampIndex( index ) {
		index = parseInt( index, 10 );

		if ( isNaN( index ) ) {
			return 0;
		}

		return Math.max( 0, Math.min( levelStates.length - 1, index ) );
	}

	function findStateIndex( full, fraction ) {
		full = parseInt( full, 10 );
		fraction = parseInt( fraction, 10 );

		if ( isNaN( full ) ) {
			full = 0;
		}

		if ( isNaN( fraction ) ) {
			fraction = 0;
		}

		full = Math.max( 0, Math.min( MAX_FULL_LEVEL, full ) );

		if ( full === 0 || full >= scaling.rules.mergeMaxTier ) {
			fraction = 0;
		}

		for ( var i = 0; i < levelStates.length; i++ ) {
			if ( levelStates[ i ].full === full && levelStates[ i ].fraction === fraction ) {
				return i;
			}
		}

		for ( var j = 0; j < levelStates.length; j++ ) {
			if ( levelStates[ j ].full === full && levelStates[ j ].fraction === 0 ) {
				return j;
			}
		}

		return 0;
	}

	function getConfiguredDefaultIndex() {
		var full = parseInt( configuredDefaultLevel, 10 );
		var fraction = parseInt( configuredDefaultFraction, 10 );

		if ( isNaN( full ) ) {
			full = 0;
		}

		if ( isNaN( fraction ) ) {
			fraction = 0;
		}

		return findStateIndex( full, fraction );
	}

	function loadSavedIndex( fallbackIndex ) {
		try {
			var stored = localStorage.getItem( STORAGE_KEY );

			if ( stored !== null ) {
				var parsed = JSON.parse( stored );

				if (
					parsed &&
					typeof parsed === 'object' &&
					parsed.full !== undefined &&
					parsed.fraction !== undefined
				) {
					return findStateIndex( parsed.full, parsed.fraction );
				}
			}

			var oldStored = localStorage.getItem( LEGACY_STORAGE_KEY );

			if ( oldStored !== null ) {
				var oldLevel = parseInt( oldStored, 10 );

				if ( !isNaN( oldLevel ) ) {
					return findStateIndex( oldLevel, 0 );
				}
			}
		} catch ( e ) {}

		return fallbackIndex;
	}

	function saveState( state ) {
		try {
			localStorage.setItem( STORAGE_KEY, JSON.stringify( {
				full: state.full,
				fraction: state.fraction
			} ) );
		} catch ( e ) {}
	}

	function formatLevelLabel( state ) {
		if ( !state || state.full === 0 ) {
			return '0';
		}

		if ( state.full >= scaling.rules.mergeMaxTier ) {
			return String( state.full );
		}

		return state.full + ' + ' + state.fraction + '/' + state.denom;
	}

	function trimNumber( value, decimals ) {
		var text = Number( value ).toFixed( decimals );
		return text.replace( /\.?0+$/, '' );
	}

	function formatSignedValue( value, originalSign, statKey ) {
		var text;

		if ( statKey === 'WT' ) {
			return Number( value ).toFixed( 1 );
		}

		if ( Math.abs( value - Math.round( value ) ) < 0.0000001 ) {
			text = String( Math.round( value ) );
		} else {
			text = trimNumber( value, 3 );
		}

		if ( value > 0 && originalSign === '+' ) {
			return '+' + text;
		}

		return text;
	}

	function valuesDiffer( a, b ) {
		return Math.abs( Number( a ) - Number( b ) ) > 0.0000001;
	}

	function placeRatioAtLineEnd() {
		var parent = this;
		var rowEnd;

		// Pass inline formatting around DMG and keep Ratio last. The final
		// line of a block may have no trailing <br>.
		do {
			rowEnd = $( parent ).nextAll( 'br, p, div, .ils-void-resist' )[ 0 ];
			parent = parent.parentElement;
		} while ( !rowEnd && !parent.matches( '.itemdata, p, div, li, td, th' ) );
		parent.insertBefore( this, rowEnd || null );
	}

	function arrangeDamageRow( $itemdata ) {
		var $ratio = $itemdata.find( '.ils-ratio' ).each( placeRatioAtLineEnd ).first();
		var $armor = $itemdata.find( '.ils-damage-ac' );
		var $backstab = $itemdata.find( '.ils-stat[data-ils-stat="BACKSTAB"]' );
		var $bonus = $itemdata.find( '.eql-generated-damage-bonus' ).first();
		var node;
		var match;
		var field;
		var before;
		var after;

		// Move the original stat so rank changes and resets still update it.
		if ( $armor.length === 1 && $backstab.length === 1 ) {
			$armor.prepend( '\u00a0\u00a0' ).insertAfter( $backstab );
		}

		if ( !$ratio.length ) {
			return;
		}

		if ( !$bonus.length ) {
			// Explicit values remain authoritative; move their existing text only.
			var walker = document.createTreeWalker( $itemdata[ 0 ], NodeFilter.SHOW_TEXT );
			var bonusRegex = /\b(?:DMG|Damage)\s+Bon(?:us)?\s*:\s*[+\-]?\d+(?:\.\d+)?(?:\s*@\s*lvl\s*\d+)?/i;
			while ( ( node = walker.nextNode() ) ) {
				match = node.nodeValue.match( bonusRegex );
				if ( !match ) {
					continue;
				}
				node = node.splitText( match.index );
				node.splitText( match[ 0 ].length );
				field = document.createElement( 'span' );
				field.className = 'ils-damage-bonus';
				node.parentNode.replaceChild( field, node );
				field.appendChild( node );
				$bonus = $( field );
				break;
			}
		}

		if ( !$bonus.length ) {
			return;
		}

		// Remove the old row's break only when the bonus occupied that row alone.
		before = $bonus[ 0 ].previousSibling;
		after = $bonus[ 0 ].nextSibling;
		while ( before && before.nodeType === 3 && !before.nodeValue.trim() ) {
			before = before.previousSibling;
		}
		while ( after && after.nodeType === 3 && !after.nodeValue.trim() ) {
			after = after.nextSibling;
		}
		if ( ( !before || before.nodeName === 'BR' ) && after && after.nodeName === 'BR' ) {
			$( after ).remove();
		}
		if ( !/^\s/.test( $bonus.text() ) ) {
			$bonus.prepend( '\u00a0\u00a0' );
		}
		$bonus.insertBefore( $ratio );
	}

	function instrumentStats( $itemdata ) {
		var html = $itemdata.html();
		var regex = buildStatRegex();
		var rawText = $itemdata.clone().find( 'br' ).replaceWith( '\n' ).end().text();
		var delay = weaponDelay( rawText );
		var foundQualifiers = {};
		var hasAccuracyField = /\bAccuracy\s*:/i.test( rawText );
		var hasExplicitVoid = /\b(?:(?:SV[.\s_]*)?(?:VOID|CORRUPTION)|RESIST(?:VOID|CORRUPTION))\s*:/i.test( rawText );

		if ( $itemdata.attr( 'data-ils-instrumented' ) === '1' ) {
			return;
		}

		$itemdata.attr( 'data-ils-instrumented', '1' );

		html = html.replace( regex, function ( match, statName, colon, sign, num, pct, offset, sourceHtml ) {
			var baseVal = parseFloat( num );
			var statKey = canonicalStatKey( statName );

			/*
			 * The generic stat regex can see the "DMG:" token inside labels such as
			 * "Cold DMG:" or "Backstab DMG:". Only instrument a standalone DMG field.
			 */
			if ( statKey === 'DMG' && !isStandaloneDamageField( sourceHtml, offset ) ) {
				return match;
			}

			// Legacy unitless Accuracy is not a percentage bonus.
			if ( statKey === 'ACCURACY' && pct.indexOf( '%' ) === -1 ) {
				return match;
			}

			foundQualifiers[ statKey ] = sign === '-' ? -baseVal : baseVal;

			var span = statName + colon +
				'<span class="ils-stat' + ( statKey === 'ACCURACY' ? ' ils-accuracy-value' : '' ) + '" ' +
					'data-ils-base="' + baseVal + '" ' +
					'data-ils-sign="' + sign + '" ' +
					'data-ils-stat="' + statKey + '">' +
					sign + num +
				'</span>' + pct;

			if ( statKey === 'DMG' && delay > 0 ) {
				var ratio = trimNumber( baseVal / delay, 3 );

				span += '<span class="ils-ratio" data-ils-delay="' + delay + '">' +
					'&nbsp;&nbsp;<span class="ils-ratio-label">Ratio:</span> ' +
					'<span class="ils-ratio-value">(' + ratio + ')</span>' +
				'</span>';
			}

			if ( statKey === 'AC' && /\bBACKSTAB\b/i.test( rawText ) &&
				/^(?:DMG|DAMAGE):/i.test( getStatLinePrefix( sourceHtml, offset ) ) ) {
				span = '<span class="ils-damage-ac">' + span + '</span>';
			}

			if ( statKey === 'ACCURACY' ) {
				span = '<span class="ils-accuracy">' + span + '</span>';
			}

			return span;
		} );

		html += '<span class="ils-void-resist" data-ils-svvoid-eligible="' +
			( !hasExplicitVoid && scaling.voidEligible( foundQualifiers ) ? '1' : '0' ) + '"></span>';
		$itemdata.data( 'ils-void-bases', hasExplicitVoid ? null : foundQualifiers );
		var bases = Object.assign( { DELAY: delay }, foundQualifiers );
		if ( hasExplicitVoid && !( 'SV_CORRUPTION' in bases ) ) { bases.SV_CORRUPTION = null; }
		$itemdata.data( 'ils-bases', bases );
		$itemdata.data( 'ils-classes', weaponClasses( rawText ) );

		$itemdata.html( html );
		arrangeDamageRow( $itemdata );

		var $damage = $itemdata.find( '.ils-stat[data-ils-stat="DMG"]' ).first();
		var slots = slotLine( rawText );
		$itemdata.data( 'ils-slots', slots );
		var weapon = scaling.weaponEligible( {
			DMG: $damage.length ? Number( $damage.attr( 'data-ils-base' ) ) : 0
		}, slots );
		$itemdata.attr( 'data-ils-weapon', weapon ? '1' : '0' );

		if ( weapon && !hasAccuracyField ) {
			var $accuracy = $( '<span class="ils-accuracy ils-generated-accuracy" hidden>' +
				'<span class="ils-accuracy-label">Accuracy:</span> ' +
				'<span class="ils-stat ils-accuracy-value" data-ils-base="0" data-ils-sign="+" data-ils-stat="ACCURACY">+0</span>%' +
				'</span>' );
			var $rowEnd = $damage.nextAll( 'br' ).first();
			if ( $rowEnd.length ) {
				$accuracy.insertAfter( $rowEnd );
			} else {
				$itemdata.append( $accuracy );
			}
		}
	}

	function weaponDelay( text ) {
		var delays = [];
		text.replace( /\bRecast\s+Delay:/gi, '' ).replace( /\bDelay:\s*(\d+(?:\.\d+)?)\b/gi,
			function ( _, value ) { delays.push( Number( value ) ); } );
		return delays.length && delays.every( function ( value ) { return value === delays[ 0 ]; } ) ? delays[ 0 ] : 0;
	}

	function slotLine( text ) {
		var lines = text.match( /\bSlot[ \t]*:[^\r\n]*/gi );
		return lines && lines.length === 1 ? lines[ 0 ].split( ':' )[ 1 ].trim() : '';
	}

	function weaponClasses( text ) {
		var lines = text.match( /\bClass[ \t]*:[^\r\n]*/gi );
		if ( !lines || lines.length !== 1 ) { return []; }
		var value = lines[ 0 ].split( ':' )[ 1 ].trim().toUpperCase();
		var all = Object.keys( CLASS_NAMES );
		if ( value === 'ALL' ) { return all; }
		var exclusion = /^ALL\s+EXCEPT\s+/;
		var codes = value.replace( exclusion, '' ).split( /[,\s]+/ );
		if ( !codes.every( function ( code ) { return all.includes( code ); } ) ) { return []; }
		return exclusion.test( value ) ? all.filter( function ( code ) {
			return !codes.includes( code );
		} ) : Array.from( new Set( codes ) );
	}

	// Shared between cards. No page request until a weapon reaches +11 and the
	// reader explicitly opts into Amplified. A failed lookup can be retried.
	function getDonors() {
		if ( !donorRequest ) {
			donorRequest = new mw.Api().get( {
				action: 'eqlamplificationdonors', formatversion: 2
			}, { timeout: 10000 } ).then( function ( data ) {
				var items = data.eqlamplificationdonors && data.eqlamplificationdonors.items;
				if ( Array.isArray( items ) && items.length ) { return items; }
				donorRequest = null;
				return null;
			}, function () {
				donorRequest = null;
				return null;
			} );
		}
		return donorRequest;
	}

	function signedDelta( value ) {
		return ( value < 0 ? '−' : '+' ) + Math.abs( value );
	}

	function statLabel( key ) {
		if ( /^(STR|STA|INT|WIS|AGI|DEX|CHA)$/.test( key ) ) { return 'Heroic ' + key; }
		if ( key === 'SV_CORRUPTION' ) { return 'SV Void'; }
		if ( key.startsWith( 'SV_' ) ) { return 'SV ' + key[ 3 ] + key.slice( 4 ).toLowerCase(); }
		if ( key === 'BACKSTAB' ) { return 'Backstab'; }
		return key;
	}

	// The character lookup is private and independent of the shared donor list.
	// Only an explicit gesture changes the preference. A character choice follows
	// that sheet when its classes change. Guest choices stay on this wiki/browser.
	var classPreferences;
	function donorClasses() {
		if ( classPreferences ) { return classPreferences; }
		var option = 'userjs-eql-amp-classes-v1';
		var key = 'ils-classes-v1:' + encodeURIComponent( mw.config.get( 'wgWikiID' ) ||
			location.host + ( mw.config.get( 'wgScriptPath' ) || '' ) ) + ':anon';
		var userId = Number( mw.config.get( 'wgUserId' ) ) || 0;
		var name = mw.config.get( 'wgUserName' );
		var account = userId > 0 && name && !mw.config.get( 'wgUserIsTemp' );
		var guest = !userId && !name && !mw.config.get( 'wgUserIsTemp' );
		var saved, api, revision = 0;
		var state = classPreferences = { codes: [], profiles: [], active: '', notice: '', choose: choose,
			sameUser: sameUser, loadProfiles: loadProfiles };

		function sameUser() {
			return ( Number( mw.config.get( 'wgUserId' ) ) || 0 ) === userId &&
				mw.config.get( 'wgUserName' ) === name && !mw.config.get( 'wgUserIsTemp' );
		}
		function valid( codes ) {
			return Array.isArray( codes ) && codes.length > 0 && codes.length <= 3 &&
				new Set( codes ).size === codes.length && codes.every( function ( code ) {
					return typeof code === 'string' && Object.prototype.hasOwnProperty.call( CLASS_NAMES, code );
				} );
		}
		function notify() {
			$( '.ils-class-picker' ).trigger( 'ilsClasses' );
		}
		function failed( version ) {
			if ( revision !== version ) { return; }
			state.notice = 'Class selection could not be saved. It applies here only.';
			notify();
		}
		function choose( codes, id ) {
			if ( codes.length && !valid( codes ) ) { return; }
			var current = ++revision;
			state.loading = false;
			state.codes = codes;
			state.active = id || '';
			state.notice = '';
			saved = id || codes.join( ',' ) || 'any';
			notify();
			if ( !sameUser() ) { failed( current ); return; }
			try {
				if ( guest ) {
					localStorage.setItem( key, saved );
				} else if ( account ) {
					// MediaWiki serializes saveOption requests for rapid checkbox changes.
					api.saveOption( option, saved, { assert: 'user', assertuser: name } ).then( function () {
						if ( current === revision && sameUser() ) { mw.user.options.set( option, saved ); }
					}, function () { failed( current ); } );
				} else {
					failed( current );
				}
			} catch ( e ) { failed( current ); }
		}
		try {
			if ( account ) { saved = mw.user.options.get( option ); }
			if ( guest ) { saved = localStorage.getItem( key ); }
		} catch ( e ) { /* Keep working without browser storage. */ }
		var manual = typeof saved === 'string' ? saved.split( ',' ) : [];
		if ( valid( manual ) ) { state.codes = manual; }
		function loadProfiles() {
			if ( !account || state.request ) { return state.request; }
			api = new mw.Api();
			state.loading = !state.codes.length && saved !== 'any';
			state.request = api.get( { action: 'eqlplayers', myclasses: 1, formatversion: 2, assert: 'user', assertuser: name },
				{ timeout: 5000 } ).then( function ( data ) {
				state.loading = false;
				var rows = data && data.eqlplayers && data.eqlplayers.characters;
				if ( sameUser() && Array.isArray( rows ) ) {
					state.profiles = rows.filter( function ( row ) {
						return row && typeof row.id === 'string' && /^\d+:[a-f0-9]{16}$/.test( row.id ) &&
							typeof row.name === 'string' && typeof row.server === 'string' && valid( row.classes );
					} );
					var profile = state.profiles.find( function ( row ) { return row.id === saved; } );
					if ( !revision && !state.codes.length && saved !== 'any' ) {
						if ( !profile && state.profiles.length === 1 ) { profile = state.profiles[ 0 ]; }
						if ( profile ) {
							state.codes = profile.classes;
							state.active = profile.id;
						}
					}
				}
				notify();
			}, function () {
				if ( state.loading && !revision ) { state.notice = 'Character unavailable. Choose classes manually.'; }
				state.loading = false;
				notify();
			} );
			return state.request;
		}
		state.loading = !!account && !state.codes.length && saved !== 'any';
		return state;
	}

	// Equipment By Class requests the same default without opening a picker,
	// fetching weapons, or writing its temporary filters back to the player.
	function equipmentClassDefaults() {
		var state = donorClasses();
		return Promise.resolve( state.loading ? state.loadProfiles() : null ).then( function () {
			return state.sameUser() ? state.codes.map( function ( code ) { return CLASS_NAMES[ code ]; } ) : [];
		} );
	}

	function classPicker( $panel, onChange ) {
		var state = donorClasses();
		state.loadProfiles();
		var $picker = $( '<div class="ils-class-picker">' +
			'<div class="ils-class-head"><button type="button" class="ils-class-toggle" aria-expanded="true">' +
			'<b>Classes</b><span></span></button>' +
			'<button type="button" class="ils-clear">Clear</button></div>' +
			'<div class="ils-class-body"><div class="ils-characters"></div>' +
			'<div class="ils-class-grid" role="group" aria-label="Character classes, up to three"></div></div>' +
			'<div class="ils-class-notice" role="status"></div></div>' ).prependTo( $panel );
		var $grid = $picker.find( '.ils-class-grid' );
		var $profiles = $picker.find( '.ils-characters' );
		var $toggle = $picker.find( '.ils-class-toggle' );
		var $body = $picker.find( '.ils-class-body' );
		var previous, lastSelection;
		function expand( open ) {
			var codes = state.codes;
			var moveFocus = !open && $body[ 0 ].contains( document.activeElement );
			$toggle.attr( 'aria-expanded', String( open ) ).find( 'span' ).text( !codes.length ? 'Any · up to 3' :
				open ? codes.length + ' of 3' : codes.join( ' / ' ) );
			$body.prop( 'hidden', !open );
			$picker.find( '.ils-clear' ).prop( 'hidden', !open || !codes.length );
			if ( moveFocus ) { $toggle.trigger( 'focus' ); }
		}
		$toggle.on( 'click', function () { expand( $body.prop( 'hidden' ) ); } );
		Object.keys( CLASS_NAMES ).forEach( function ( code ) {
			var $label = $( '<label>' ).attr( 'title', CLASS_NAMES[ code ] ).appendTo( $grid );
			$( '<input type="checkbox" class="ils-donor-class">' ).val( code )
				.attr( 'aria-label', CLASS_NAMES[ code ] ).appendTo( $label );
			$label.append( document.createTextNode( code ) );
		} );
		$grid.on( 'change', 'input', function () {
			state.choose( $grid.find( ':checked' ).map( function () { return this.value; } ).get() );
		} );
		$picker.find( '.ils-clear' ).on( 'click', function () {
			state.choose( [] );
			$grid.find( 'input' ).first().trigger( 'focus' );
		} );
		function sync() {
			var codes = state.codes;
			var selection = state.active + '/' + codes.join( ',' );
			// A late profile response or save notification must not close a reopened editor.
			if ( selection !== lastSelection ) {
				lastSelection = selection;
				expand( codes.length < 3 );
			}
			$grid.find( 'input' ).each( function () {
				this.checked = codes.includes( this.value );
				this.disabled = !this.checked && codes.length === 3;
			} );
			if ( previous !== state.profiles ) {
				previous = state.profiles;
				$profiles.empty();
				previous.forEach( function ( row ) {
					$( '<button type="button">' ).text( row.name + ' · ' + row.server )
						.attr( 'title', row.classes.join( ' / ' ) ).val( row.id ).appendTo( $profiles )
						.on( 'click', function () { state.choose( row.classes, row.id ); } );
				} );
			}
			$profiles.find( 'button' ).each( function () {
				this.setAttribute( 'aria-pressed', String( this.value === state.active ) );
			} );
			$picker.find( '.ils-class-notice' ).text( state.notice );
			return onChange( codes, state.loading );
		}
		$picker.on( 'ilsClasses', sync );
		return sync();
	}

	function classLabel( codes ) {
		if ( codes.length === Object.keys( CLASS_NAMES ).length ) { return 'ALL'; }
		return codes.length === 1 ? codes[ 0 ] + ' only' : codes.join( ' / ' );
	}

	function slotRestriction( host, slots ) {
		if ( slots.length === host.slots.length ) { return ''; }
		return ' · ' + slots.map( function ( slot ) {
			return slot === 'RANGE' ? 'Ranged' : slot[ 0 ] + slot.slice( 1 ).toLowerCase();
		} ).join( ' / ' ) + ( slots.length === 1 ? ' only' : '' );
	}

	function rankedPicker( $panel, host, donors, refresh ) {
		var results, selection, rankedFor;
		$panel.html(
			'<div class="ils-no-match" role="status"></div>' +
			'<div class="ils-donor-result"><div class="ils-donor-head"><strong></strong>' +
			'<button type="button" class="ils-self"></button></div>' +
			'<div class="ils-donor-field"><img hidden alt="" width="32" height="32">' +
			'<label class="ils-donor-choice"><span aria-hidden="true"></span>' +
			'<select aria-label="Amplification donor" class="ils-donor-select"></select></label></div>' +
			'<div role="status" class="ils-estimate">' +
			'<div class="ils-donor-summary"><span></span><b></b></div>' +
			'<div class="ils-donor-details"></div><div class="ils-donor-changes"></div></div></div>'
		);
		var $heading = $panel.find( 'strong' ), $reset = $panel.find( '.ils-self' );
		var $choices = $panel.find( '.ils-donor-select' ), $icon = $panel.find( 'img' );
		var $comparison = $panel.find( '.ils-donor-summary' );
		var $details = $panel.find( '.ils-donor-details' ), $changes = $panel.find( '.ils-donor-changes' );

		function select( row ) {
			selection = row;
			var item = row ? row.item : host;
			var damage = row ? row.damage : results.own;
			var delta = damage - results.own;
			var top = results.best ? results.best.damage : results.own;
			var tied = results.ties > ( results.best ? 1 : 0 );
			$heading.text( damage !== top ? 'Preview' : tied ? 'Tied for best' : 'Best damage' );
			$reset.text( row ? 'Use own' : 'Best donor' ).prop( 'hidden', !row && !results.best );
			$choices.val( row ? item.title : '' );
			$panel.find( '.ils-donor-choice span' ).text( row ? item.title : 'Own amplification' );
			$icon.prop( 'hidden', true );
			if ( item.iconUrl ) {
				var url = new URL( item.iconUrl, location.href );
				if ( url.origin === location.origin ) { $icon.attr( 'src', url.href ).prop( 'hidden', false ); }
			}
			$comparison.find( 'span' ).text( results.own + ' → ' + damage + ' DMG' );
			$comparison.find( 'b' ).toggleClass( 'ils-gain', delta > 0 ).toggleClass( 'ils-loss', delta < 0 )
				.text( delta ? signedDelta( delta ) + ' DMG (' + signedDelta( Number( ( delta * 100 / results.own ).toFixed( 1 ) ) ) +
					'%) vs own' : row ? 'Same damage as own' : 'Own amplification' );
			var detail = 'Estimate · Ratio ' + ( damage / host.stats.DELAY ).toFixed( 3 );
			if ( row ) {
				detail += ' · Usable by ' + classLabel( row.resultClasses ) + slotRestriction( host, row.resultSlots );
			}
			$details.text( detail );
			$changes.empty();
			if ( row && Object.keys( row.changes ).length ) {
				$changes.append( $( '<span>' ).text( 'Other changes vs own' ) );
				Object.keys( row.changes ).sort( function ( a, b ) {
					return Math.sign( row.changes[ b ] ) - Math.sign( row.changes[ a ] );
				} ).forEach( function ( key ) {
					var change = row.changes[ key ];
					$( '<span>' ).addClass( change > 0 ? 'ils-gain' : 'ils-loss' )
						.text( signedDelta( change ) + ' ' + statLabel( key ) ).appendTo( $changes );
				} );
			}
		}

		function rank( codes, loading ) {
			var allowed = host.classes.filter( function ( code ) { return !codes.length || codes.includes( code ); } );
			var key = loading ? 'loading' : allowed.join( ',' );
			if ( rankedFor === key ) { return true; }
			var update = rankedFor !== undefined;
			rankedFor = key;
			$panel.find( '.ils-donor-result' ).prop( 'hidden', !!loading || !allowed.length );
			$panel.find( '.ils-no-match' ).text( loading ? 'Checking character…' :
				allowed.length ? '' : 'No matching class. This weapon requires ' + host.classes.join( ' / ' ) + '.' );
			if ( loading || !allowed.length ) {
				selection = null;
				results = null;
				$choices.empty().prop( 'disabled', true );
				if ( update ) { refresh(); }
				return true;
			}
			results = scaling.rankAmplificationDonors( host, donors, allowed );
			if ( !results ) { return false; }
			var options = document.createDocumentFragment(), group;
			options.appendChild( new Option( 'Own amplification · ' + results.own + ' DMG', '' ) );
			results.ranked.forEach( function ( row ) {
				var label = row.delta > 0 ? 'More damage' : row.delta < 0 ? 'Less damage' : 'Same damage';
				if ( !group || group.label !== label ) {
					group = document.createElement( 'optgroup' );
					group.label = label;
					options.appendChild( group );
				}
				var restriction = row.resultClasses.length < host.classes.length ?
					' · ' + classLabel( row.resultClasses ) : '';
				restriction += slotRestriction( host, row.resultSlots );
				group.appendChild( new Option( row.item.title + ' · ' +
					( row.delta ? signedDelta( row.delta ) + ' DMG' : 'Tie' ) + restriction, row.item.title ) );
			} );
			$choices[ 0 ].replaceChildren( options );
			$choices.prop( 'disabled', !results.ranked.length );
			select( results.best );
			if ( update ) { refresh(); }
			return true;
		}

		$icon.on( 'error', function () { $icon.prop( 'hidden', true ); } );
		if ( !classPicker( $panel, rank ) ) { return null; }
		$choices.on( 'change', function () {
			if ( !results ) { return; }
			var title = this.value;
			select( results.ranked.find( function ( row ) { return row.item.title === title; } ) );
			refresh();
		} );
		$reset.on( 'click', function () {
			if ( !results ) { return; }
			select( selection ? null : results.best );
			refresh();
			if ( this.hidden ) { $choices.trigger( 'focus' ); }
		} );
		return function ( enabled ) { return enabled && selection; };
	}

	// Read only a single, named mainspace card. Keep remote HTML inert and
	// never insert its elements or attributes into the live page.
	function readDonor( page ) {
		if ( !page || typeof page.title !== 'string' || typeof page.text !== 'string' || page.text.length > 1000000 ) { return null; }
		var parsed = mw.Title.newFromText( page.title );
		if ( !parsed || parsed.getNamespaceId() !== 0 ) { return null; }
		var template = document.createElement( 'template' );
		template.innerHTML = page.text;
		var cards = Array.from( template.content.querySelectorAll( '.itemtopbg + .itembg > .itemdata' ) )
			.filter( function ( node ) {
				var title = node.parentNode.previousElementSibling.querySelector( '.itemtitle' );
				return title && title.textContent.trim() === page.title && !node.closest( '.hb, .itemdata .itembg' );
			} );
		if ( cards.length !== 1 ) { return null; }
		var card = cards[ 0 ], stats = {};
		card.querySelectorAll( 'br' ).forEach( function ( br ) { br.replaceWith( '\n' ); } );
		var text = card.textContent.replace( /\u00a0/g, ' ' );
		var slots = scaling.weaponSlots( slotLine( text ) );
		stats.DELAY = weaponDelay( text );
		text.split( /\r?\n/ ).forEach( function ( line ) {
			if ( !/^\s*(?:DMG|DAMAGE|AC|HP|MP|MANA|END|STR|STA|AGI|DEX|WIS|INT|CHA|SV \w+)\s*:/i.test( line ) ) { return; }
			line.replace( buildStatRegex(), function ( _, label, colon, sign, num, pct, offset ) {
				var key = canonicalStatKey( label );
				if ( key === 'DMG' && line.slice( 0, offset ).trim() ) { return; }
				stats[ key ] = key in stats ? null : Number( sign + num );
			} );
		} );
		return { title: page.title, stats: stats, classes: weaponClasses( text ), slots: slots };
	}

	function donorPicker( $bar, $card, refresh ) {
		var stats = $card.data( 'ils-bases' );
		if ( $card.attr( 'data-ils-weapon' ) !== '1' ||
			$card.closest( '#itemHoverContainer, .hb, .eql-equipment-builder-results' ).length ||
			!scaling.amplificationBonuses( stats, stats ) ) { return null; }
		var $panel = $( '<div class="ils-donor" hidden></div>' ).insertAfter( $bar );
		var $title = $card.parent().prev( '.itemtopbg' ).find( '.itemtitle' );
		var host = {
			title: $title.length === 1 ? $title.text().trim() : '',
			stats: stats, classes: $card.data( 'ils-classes' ), slots: scaling.weaponSlots( $card.data( 'ils-slots' ) ),
			amplifyNegatives: $card.attr( 'data-ils-neg' ) === '1',
			iconUrl: $card.find( '.itemicon img' ).first().attr( 'src' )
		};
		var loading = false, pick;
		if ( !host.title || !host.classes.length || !host.slots.length ||
			$card.find( '[data-ils-stat="DMG"]' ).length !== 1 ) {
			pick = manualPicker( $panel, host, refresh );
		}
		return function ( enabled ) {
			$panel.prop( 'hidden', !enabled );
			if ( pick ) { return pick( enabled ); }
			if ( enabled && !loading ) {
				loading = true;
				$panel.text( 'Comparing donors…' );
				donorClasses().loadProfiles();
				getDonors().then( function ( items ) {
					loading = false;
					if ( $panel.prop( 'hidden' ) || !$panel[ 0 ].isConnected ) { return; }
					pick = items && rankedPicker( $panel, host, items, refresh ) || manualPicker( $panel, host, refresh );
					refresh();
				} );
			}
			return null;
		};
	}

	// Unidentified cards and unavailable catalogs retain the explicit page lookup.
	function manualPicker( $panel, card, refresh ) {
		var host = card.stats;
		var mounted = false, codes = [], loading = false;
		$panel.html(
			'<div class="ils-donor-line"><label>Donor<input type="search" placeholder="This weapon" ' +
			'aria-label="Search for a donor weapon" autocomplete="off" maxlength="170"></label>' +
			'<button type="button" class="ils-self" hidden>Use own</button></div>' +
			'<div class="ils-choices"></div><div role="status" class="ils-estimate"></div>' );
		var $query = $panel.find( 'input' ), $reset = $panel.find( '.ils-self' ),
			$choices = $panel.find( '.ils-choices' ), $status = $panel.find( '.ils-estimate' );
		var timer, seq = 0, donor = null, api;
		var own = scaling.scaleStat( 'DMG', host.DMG, MAX_FULL_LEVEL, { amplified: true } );
		function clear() {
			clearTimeout( timer );
			seq++;
			$choices.empty();
		}
		function request( params, done ) {
			var id = ++seq;
			api = api || new mw.Api();
			api.get( Object.assign( { formatversion: 2 }, params ), { timeout: 8000 } ).then( function ( data ) {
				if ( id === seq ) { done( data ); }
			}, function () {
				if ( id === seq ) { $status.text( 'Lookup failed. Try another search.' ); }
			} );
		}
		function choose( title ) {
			clear();
			$query.val( title ).trigger( 'focus' );
			$status.text( 'Checking weapon…' );
			request( { action: 'parse', page: title, prop: 'text', redirects: 1, disableeditsection: 1 }, function ( data ) {
				var item = readDonor( data.parse );
				if ( !item || !scaling.amplificationBonuses( host, item.stats ) ) {
					$status.text( 'No single weapon with damage and delay found.' );
					return;
				}
				if ( item.title === card.title ) {
					$reset.trigger( 'click' );
					return;
				}
				donor = item;
				$query.val( item.title );
				refresh();
			} );
		}
		$query.on( 'input', function () {
			clear();
			donor = null;
			refresh();
			var value = this.value.trim();
			if ( value.length < 2 ) { return; }
			$status.text( 'Searching…' );
			timer = setTimeout( function () {
				request( { action: 'query', list: 'prefixsearch', pssearch: value, psnamespace: 0, pslimit: 6 }, function ( data ) {
					var matches = data.query && data.query.prefixsearch || [];
					$status.text( matches.length ? 'Select a title to check eligibility' : 'No matching titles' );
					matches.forEach( function ( row ) {
						if ( row.ns !== 0 || !row.title ) { return; }
						$( '<button type="button"></button>' ).text( row.title )
							.on( 'click', function () { choose( row.title ); } ).appendTo( $choices );
					} );
				} );
			}, 230 );
		} ).on( 'keydown', function ( event ) {
			if ( event.key === 'Enter' || event.key === 'ArrowDown' ) {
				event.preventDefault();
				$choices.find( 'button' ).first().trigger( event.key === 'Enter' ? 'click' : 'focus' );
			}
		} );
		$reset.on( 'click', function () { $query.val( '' ).trigger( 'input' ).trigger( 'focus' ); } );
		$panel.on( 'keydown', function ( event ) {
			if ( event.key === 'Escape' ) { event.preventDefault(); $reset.trigger( 'click' ); }
		} );
		return function ( enabled ) {
			if ( !enabled ) {
				clear();
				donor = null;
				$query.val( '' );
				return null;
			}
			if ( !mounted ) {
				classPicker( $panel, function ( selected, pending ) {
					codes = selected;
					loading = pending;
					if ( mounted ) { refresh(); }
				} );
				mounted = true;
			}
			var allowed = codes.length ? scaling.amplificationClasses( card.classes, codes ) : card.classes;
			$query.prop( 'disabled', !!loading || !allowed.length || !card.slots.length );
			$reset.prop( 'hidden', !$query.val() );
			if ( loading || !allowed.length || !card.slots.length ) {
				clear();
				$status.text( loading ? 'Checking character…' : !card.slots.length ?
					'Weapon slots unavailable. Cannot verify a swap.' : !card.classes.length ?
					'Weapon classes unavailable. Cannot verify a swap.' :
					'No matching class. This weapon requires ' + card.classes.join( ' / ' ) + '.' );
				return null;
			}
			var message = 'Estimate · Own amplification ' + own + ' DMG';
			if ( donor ) {
				var slots = scaling.amplificationSlots( card.slots, donor.slots );
				if ( !slots.length ) {
					$status.text( donor.slots.length ? 'No shared weapon slot. This swap is unavailable.' :
						'Donor slots unavailable. Cannot verify a swap.' );
					return null;
				}
				var shared = scaling.amplificationClasses( card.classes, donor.classes );
				if ( !shared.some( function ( code ) { return allowed.includes( code ); } ) ) {
					$status.text( !donor.classes.length ? 'Donor classes unavailable. Cannot verify a swap.' :
						!shared.length ? 'No shared class. This swap is unavailable.' :
						'Usable by ' + classLabel( shared ) + '. No match for your classes.' );
					return null;
				}
				var result = scaling.scaleItemStats( host, MAX_FULL_LEVEL, {
					amplified: true, amplificationDonor: donor.stats
				} );
				$status.text( 'Estimate · ' + own + ' → ' + result.DMG + ' DMG · Ratio ' +
					trimNumber( result.DMG / host.DELAY, 3 ) + ' · Usable by ' + classLabel( shared ) +
					slotRestriction( card, slots ) );
				return { item: donor, resultClasses: shared, resultSlots: slots };
			}
			$status.text( message );
			return null;
		};
	}

	// Replace only complete plain-text lines. Keep authored markup intact
	// and restore its original punctuation and spacing when the preview ends.
	function showRestriction( $card, key, base, result, pattern, parse ) {
		var narrowed = result && result.length < base.length;
		var line = $card.data( key );
		if ( !line && narrowed ) {
			var walker = document.createTreeWalker( $card[ 0 ], NodeFilter.SHOW_TEXT ), node, match;
			while ( ( node = walker.nextNode() ) ) {
				match = node.nodeValue.match( pattern );
				if ( !match || parse( match[ 0 ] ).join() !== base.join() ) { continue; }
				var text = node.splitText( match.index + match[ 0 ].length - match[ 1 ].length );
				text.splitText( match[ 1 ].length );
				var span = document.createElement( 'span' );
				text.replaceWith( span );
				line = { span: span, original: text.nodeValue };
				$card.data( key, line );
				break;
			}
		}
		if ( line ) {
			line.span.textContent = narrowed ? result.join( ' ' ) : line.original;
			line.span.classList.toggle( 'ils-modified', !!narrowed );
		}
	}

	function applyLevel( $container, state, amplified, preview ) {
		var effective = getEffectiveLevel( state );
		var weapon = $container.attr( 'data-ils-weapon' ) === '1';
		var amplifyNegatives = $container.attr( 'data-ils-neg' ) === '1';
		var bases = $container.data( 'ils-bases' );
		var transfer = preview && scaling.amplificationBonuses( bases, preview.item.stats );
		showRestriction( $container, 'ils-class-line', $container.data( 'ils-classes' ), preview && preview.resultClasses,
			/\bClass[ \t]*:[ \t]*([A-Za-z,\u00a0 \t]+)(?=\r?\n|$)/i, weaponClasses );
		showRestriction( $container, 'ils-slot-line', scaling.weaponSlots( $container.data( 'ils-slots' ) ),
			preview && preview.resultSlots, /\bSlot[ \t]*:[ \t]*([A-Za-z,\/|\u00a0 \t]+)(?=\r?\n|$)/i,
			function ( text ) { return scaling.weaponSlots( slotLine( text ) ); } );
		$container.find( '.ils-extra' ).remove();

		$container.find( '.ils-stat' ).each( function () {
			var $span = $( this );
			var baseAbs = parseFloat( $span.attr( 'data-ils-base' ) );
			var originalSign = $span.attr( 'data-ils-sign' ) || '';
			var statKey = $span.attr( 'data-ils-stat' );
			var signedBase = originalSign === '-' ? -baseAbs : baseAbs;
			var options = {
				fraction: state.fraction, weapon: weapon, accuracyPercent: statKey === 'ACCURACY',
				amplifyNegatives: amplifyNegatives, amplified: amplified && !transfer, slots: $container.data( 'ils-slots' )
			};
			var newVal = scaling.scaleStat( statKey, signedBase, state.full, options );
			if ( transfer && transfer[ statKey ] ) { newVal += transfer[ statKey ]; }
			var shown = newVal;
			if ( amplified && /^(STR|STA|INT|WIS|AGI|DEX|CHA)$/.test( statKey ) ) {
				options.amplified = false;
				shown = scaling.scaleStat( statKey, signedBase, state.full, options );
			}

			$span
				.text( formatSignedValue( shown, originalSign, statKey ) )
				.attr( 'data-ils-current-value', newVal );
			if ( shown !== newVal ) {
				$span.append( $( '<span class="ils-amp-bonus"></span>' )
					.text( ' ' + formatSignedValue( newVal - shown, '+', statKey ) ) );
			}

			if ( effective > 0 && valuesDiffer( newVal, signedBase ) ) {
				$span.addClass( 'ils-modified' );
			} else {
				$span.removeClass( 'ils-modified' );
			}
		} );

		$container.find( '.ils-generated-accuracy' ).prop( 'hidden', effective <= 0 );

		$container.find( '.ils-ratio' ).each( function () {
			var $ratio = $( this );
			var ratioDelay = parseFloat( $ratio.attr( 'data-ils-delay' ) );

			if ( !ratioDelay ) {
				return;
			}

			var $dmgSpan = $container.find( '.ils-stat[data-ils-stat="DMG"]' ).first();

			if ( !$dmgSpan.length ) {
				return;
			}

			var dmgVal = parseFloat( $dmgSpan.attr( 'data-ils-current-value' ) );
			var baseDmg = parseFloat( $dmgSpan.attr( 'data-ils-base' ) );

			if ( isNaN( dmgVal ) || dmgVal <= 0 ) {
				return;
			}

			var $ratioVal = $ratio.find( '.ils-ratio-value' );

			$ratioVal.text( '(' + trimNumber( dmgVal / ratioDelay, 3 ) + ')' );

			if ( valuesDiffer( dmgVal, baseDmg ) ) {
				$ratioVal.addClass( 'ils-modified' );
			} else {
				$ratioVal.removeClass( 'ils-modified' );
			}
		} );

		var $vr = $container.find( '.ils-void-resist' );
		if ( transfer ) {
			var $extra = $( '<span class="ils-extra ils-modified"></span>' );
			Object.keys( transfer ).forEach( function ( key ) {
				if ( key === 'SV_CORRUPTION' || key in bases ) { return; }
				var heroic = /^(STR|STA|INT|WIS|AGI|DEX|CHA)$/.test( key );
				$( '<span></span>' ).toggleClass( 'ils-amp-bonus', heroic )
					.text( ( heroic ? 'Heroic ' : '' ) + key.replace( '_', ' ' ) + ': +' + transfer[ key ] ).appendTo( $extra );
			} );
			if ( $extra.children().length ) { $extra.insertBefore( $vr ); }
		}

		if ( $vr.length ) {
			var voidBases = $container.data( 'ils-void-bases' );
			var bonus = voidBases && scaling.voidBonus( voidBases, state.full, amplified );

			if ( bonus ) {
				$vr
					.text( 'SV VOID: +' + bonus )
					.addClass( 'ils-vr-active ils-modified' );
			} else {
				$vr
					.text( '' )
					.removeClass( 'ils-vr-active ils-modified' );
			}
		}
	}

	function insertSlider( $itemtop, $itemdata, index, list ) {
		var sliderId = 'ils-slider-' + index;
		var labelId = 'ils-label-' + index;
		var defaultIndex = getConfiguredDefaultIndex();
		var savedIndex = loadSavedIndex( defaultIndex );
		var initialState = levelStates[ savedIndex ];
		var currentIndex = savedIndex;

		var $sliderWrap = $(
			'<div class="ils-slider-container">' +
				'<label class="ils-slider-label" for="' + sliderId + '">Item Level:</label>' +
				'<button type="button" class="ils-step-button ils-step-down" aria-label="Decrease item level">−</button>' +
				'<input type="range" id="' + sliderId + '" class="ils-slider" min="0" max="' + SLIDER_MAX + '" step="1" value="' + stateToSliderPosition( initialState ) + '">' +
				'<button type="button" class="ils-step-button ils-step-up" aria-label="Increase item level">+</button>' +
				'<span class="ils-level-display" id="' + labelId + '">' + formatLevelLabel( initialState ) + '</span>' +
				'<span class="ils-level-pct"></span>' +
				'<label class="ils-amplification" hidden title="Preview a filled +11 Amplification slot">' +
					'<input type="checkbox" class="ils-amplified"> Amplified</label>' +
			'</div>'
		);

		if ( list ) {
			$sliderWrap.addClass( 'eql-equipment-list-level-master' ).appendTo( list.control );
		} else {
			var $itembg = $itemtop.next( '.itembg' );
			var $itembot = $itembg.next( '.itembotbg' );
			var $wrapper = $( '<div class="ils-item-wrapper"></div>' );
			$itemtop.before( $wrapper );
			$wrapper.append( $sliderWrap ).append( $itemtop ).append( $itembg ).append( $itembot );
		}

		var $slider = $sliderWrap.find( '.ils-slider' );
		var $label = $sliderWrap.find( '#' + labelId );
		var $pct = $sliderWrap.find( '.ils-level-pct' );
		var $amplified = $sliderWrap.find( '.ils-amplified' );
		var pick = !list && donorPicker( $sliderWrap, $itemdata, function () { setSliderIndex( currentIndex, false ); } );

		function updatePctDisplay( state ) {
			var effective = getEffectiveLevel( state );

			if ( effective <= 0 ) {
				$pct.text( '' );
				return;
			}

			$pct.text( '(+' + trimNumber( Math.min( scaling.rules.mergeMaxTier, effective ) * 10, 3 ) + '%)' );
		}

		function setSliderIndex( newIndex, persist ) {
			newIndex = clampIndex( newIndex );
			currentIndex = newIndex;

			var state = levelStates[ newIndex ];
			var atMax = state.full === MAX_FULL_LEVEL;

			$slider.val( stateToSliderPosition( state ) );
			$slider.attr( 'aria-valuetext', formatLevelLabel( state ) );
			$sliderWrap.toggleClass( 'ils-at-max', atMax );
			$amplified.parent().prop( 'hidden', !atMax );
			$amplified.prop( 'disabled', !atMax );
			$pct.prop( 'hidden', atMax );
			$label.text( formatLevelLabel( state ) );
			updatePctDisplay( state );
			var amplified = atMax && $amplified.prop( 'checked' );
			if ( list ) {
				list.update( state, amplified );
			} else {
				applyLevel( $itemdata, state, amplified, pick && pick( amplified ) );
			}

			if ( persist ) {
				saveState( state );
			}
		}

		function getCurrentIndex() {
			return currentIndex;
		}

		if ( !list && ( String( mw.config.get( 'skin' ) ).toLowerCase() === 'eqlimmersive' || document.body.classList.contains( 'skin-eqlimmersive' ) ) &&
			mw.config.get( 'wgAction' ) === 'view' && !mw.config.get( 'wgDiffNewId' ) &&
			mw.config.get( 'wgRevisionId' ) === mw.config.get( 'wgCurRevisionId' ) &&
			mw.config.get( 'wgNamespaceNumber' ) === 0 && !$itemtop.closest( '.hb, .eql-tutorial' ).length ) {
			var title = $itemtop.find( '.itemtitle' ).first().text().trim() || mw.config.get( 'wgTitle' );
			if ( title && /\bSlot\s*:/i.test( $itemdata.text() ) ) {
				$wrapper.addClass( 'ils-equip-frame' );
				$sliderWrap.addClass( 'ils-equippable' );
				$( '<button type="button" class="ils-equip">Equip</button>' ).on( 'click', function () {
					var state = levelStates[ getCurrentIndex() ];
					if ( window.eqlOpenCharacter ) {
						window.eqlOpenCharacter( { item: title, tier: state.full, fraction: state.fraction, from: 'slider' } );
					}
				} ).appendTo( $sliderWrap );
			}
		}

		$amplified.on( 'change', function () {
			setSliderIndex( currentIndex, false );
		} );

		$slider.on( 'input', function () {
			setSliderIndex( sliderPositionToStateIndex( this.value ), true );
		} );
		// A temporary tutorial preview must not replace the reader's saved rank.
		$slider.on( 'eql-tutorial-preview', function ( event ) {
			var rank = event.originalEvent.detail;
			setSliderIndex( rank ? findStateIndex( rank.full, rank.fraction ) : sliderPositionToStateIndex( this.value ), false );
		} );

		$sliderWrap.find( '.ils-step-down' ).on( 'click', function () {
			setSliderIndex( getCurrentIndex() - 1, true );
		} );

		$sliderWrap.find( '.ils-step-up' ).on( 'click', function () {
			setSliderIndex( getCurrentIndex() + 1, true );
		} );

		setSliderIndex( savedIndex, false );
	}

	// A search needs one rank control, even with thousands of results. Store
	// only populated numeric cells. Item cards are fetched on hover or focus.
	var listLevels = new WeakMap();
	window.eqlEquipmentListSlider = function ( table, control ) {
		if ( !table || !control || listLevels.has( table ) ) { return; }
		var cells = [];
		table.querySelectorAll( 'tr[data-eql-slots]' ).forEach( function ( row ) {
			var slots = row.dataset.eqlSlots;
			var damage = row.querySelector( '[data-eql-damage]' );
			var weapon = scaling.weaponEligible( { DMG: damage ? Number( damage.dataset.eqlDamage ) : 0 }, slots );
			var negative = row.dataset.ilsNeg === '1';
			for ( var cell of row.cells ) {
				var key = cell.dataset.eqlStat;
				if ( !key ) { continue; }
				var text = key === 'DMG' ? cell.dataset.eqlDamage : cell.textContent.trim();
				if ( !text || !Number.isFinite( Number( text ) ) ) { continue; }
				var delay = Number( cell.dataset.eqlDelay );
				if ( key === 'DMG' && !( delay > 0 && Number( text ) > 0 ) ) { continue; }
				cells.push( { cell: cell, key: key, base: Number( text ), sign: text[ 0 ], delay: delay,
					slots: slots, weapon: weapon, negative: negative } );
			}
		} );
		if ( !cells.length ) { return; }

		function update( state, amplified ) {
			listLevels.set( table, { state: state, amplified: amplified } );
			cells.forEach( function ( value ) {
				var cell = value.cell;
				var scaled = scaling.scaleStat( value.key, value.base, state.full, {
					fraction: state.fraction, weapon: value.weapon, amplifyNegatives: value.negative,
					amplified: amplified, slots: value.slots
				} );
				var display = formatSignedValue( scaled, value.sign, value.key );
				if ( value.key === 'DMG' ) {
					var ratio = scaled / value.delay;
					cell.dataset.sortValue = String( ratio );
					$( cell ).data( 'sortValue', ratio );
					var label = document.createElement( 'span' );
					label.className = 'ddb';
					label.textContent = '(' + trimNumber( ratio, 3 ) + ') ';
					cell.replaceChildren( label, display + ' / ' + value.delay );
				} else if ( cell.textContent.trim() !== display ) {
					cell.textContent = display;
				}
				cell.classList.toggle( 'ils-modified', valuesDiffer( scaled, value.base ) );
			} );
		}
		insertSlider( null, null, sliderCounter++, { control: control, update: update } );
		control.hidden = false;
		control.classList.add( 'eql-equipment-list-level-control-ready' );
	};

	function initItemLevelSliders( root ) {
		var $root = root ? $( root ) : $( document );
		var $itemBoxes = $root.find( '.itemtopbg' );

		if ( $root.is && $root.is( '.itemtopbg' ) ) {
			$itemBoxes = $itemBoxes.add( $root );
		}

		if ( $itemBoxes.length === 0 ) {
			return;
		}

		$itemBoxes.each( function () {
			var $itemtop = $( this );
			var $itembg = $itemtop.next( '.itembg' );
			var $itemdata = $itembg.find( '.itemdata' );

			if ( $itemdata.length === 0 ) {
				return;
			}

			if ( $itemtop.closest( '.ils-item-wrapper' ).length ) {
				return;
			}

			if ( $itemtop.attr( 'data-ils-ready' ) === '1' ) {
				return;
			}

			$itemtop.attr( 'data-ils-ready', '1' );

			instrumentStats( $itemdata );
			insertSlider( $itemtop, $itemdata, sliderCounter++ );
		} );
	}

	window.eqlItemLevelSliderRefresh = function ( root ) {
		initItemLevelSliders( root || document );
	};

	$( function () {
		initItemLevelSliders( document );
	} );

	if ( window.mw && mw.hook ) {
		var classDefaults = mw.hook( 'eql.equipmentClassDefaults' );
		if ( classDefaults.fire ) { classDefaults.fire( equipmentClassDefaults ); }
		// Equipment previews follow their list. Other transient previews stay at +0.
		mw.hook( 'eql.itemPreview' ).add( function ( $content, link ) {
			var preview = link && listLevels.get( link.closest( 'table' ) );
			$content.find( '.itemdata' ).each( function () {
				instrumentStats( $( this ) );
				if ( preview ) { applyLevel( $( this ), preview.state, preview.amplified ); }
			} );
		} );

		mw.hook( 'wikipage.content' ).add( function ( $content ) {
			initItemLevelSliders( $content );
		} );
	}

}( jQuery, mediaWiki ) );

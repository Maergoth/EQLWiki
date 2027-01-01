/* global mw */
// This script and classslotequip-builder.js share a ResourceLoader closure.
var eqlEquipmentComparison = ( function () {
	'use strict';

	var codes = [ '', 'BRD', 'BST', 'BER', 'CLR', 'DRU', 'ENC', 'MAG', 'MNK',
		'NEC', 'PAL', 'RNG', 'ROG', 'SHD', 'SHM', 'WAR', 'WIZ' ];
	var labels = { best: 'Best in slot', extraordinary: 'Extraordinary', significant: 'Significant',
		upgrade: 'Upgrade', sidegrade: 'Sidegrade', downgrade: 'Lower score', open: 'Empty slot' };
	var moduleName = 'ext.classSlotEquip.scores';
	var epsilon = 1e-7;

	function signed( n ) {
		return ( n > 0 ? '+' : '' ) + Number( n.toFixed( 1 ) );
	}

	function baseItem( title, base ) {
		return Object.assign( {}, base, { name: title, wikiTitle: title } );
	}

	var tables = new WeakMap(), observer;

	function filtering() {
		var classes = document.body.classList;
		if ( classes.contains( 'eql-era-filter-off' ) ) { return false; }
		if ( [ 'on', 'outline', 'hide' ].some( function ( mode ) {
			return classes.contains( 'eql-era-filter-' + mode );
		} ) ) { return true; }
		if ( window.eqlEraFilter && window.eqlEraFilter.getMode ) {
			return window.eqlEraFilter.getMode() !== 'off';
		}
		// Immersive defaults to On. Other skins without the control show all eras.
		return classes.contains( 'skin-eqlimmersive' ) || !mw.config.get( 'skin' );
	}

	function excludedKeys() {
		var out = mw.config.get( 'wgEQLEraOutKeys', [] ) || [];
		var excluded = new Set( out.map( function ( key ) { return String( key ).toLowerCase(); } ) );
		// The live PageEra setting and the older category key spell this differently.
		if ( excluded.has( 'warrensfearhaterevamp' ) ) { excluded.add( 'warrensfearhatererevamp' ); }
		return excluded;
	}

	// Body classes reflect the live skin control even when preferences cannot
	// be stored. Keep no reference to replaced tables or their character data.
	function filterRows( results ) {
		var table = results.querySelector( 'table.eoTable' );
		if ( !table ) { return null; }
		if ( tables.has( table ) ) { return tables.get( table ); }
		var view = { active: null, excluded: excludedKeys() };
		var rows = table.querySelectorAll( 'tr[data-eql-equipment-eras]' );
		var future = Array.from( rows ).filter( function ( row ) {
			return row.dataset.eqlEquipmentEras.split( ' ' ).some( function ( key ) { return view.excluded.has( key ); } );
		} );
		var empty;
		if ( rows.length && rows.length === future.length ) {
			empty = document.createElement( 'p' );
			empty.setAttribute( 'role', 'status' );
			empty.textContent = 'No matching items in the current era.';
			table.before( empty );
		}
		view.update = function () {
			var active = filtering();
			if ( active === view.active ) { return; }
			view.active = active;
			if ( empty ) { empty.hidden = !active; table.hidden = active; }
			future.forEach( function ( row ) { row.hidden = active; } );
			if ( view.rerank ) { view.rerank(); }
		};
		tables.set( table, view );
		table.dataset.eqlEraTable = '1';
		view.update();
		if ( !observer ) {
			observer = new MutationObserver( function () {
				document.querySelectorAll( 'table[data-eql-era-table]' ).forEach( function ( current ) {
					var entry = tables.get( current );
					if ( entry ) { entry.update(); }
				} );
			} );
			observer.observe( document.body, { attributes: true, attributeFilter: [ 'class' ] } );
		}
		return view;
	}

	// The Wiki's Any filter searches all normal slots. Universal slots still
	// contribute to worn haste and lore, but are not alternate destinations.
	function rank( engine, profile, worn, records, classes, slotName, policy, excluded ) {
		var slotKind = slotName === 'Fingers' ? 'FINGER' : slotName.toUpperCase();
		var virtual = [ 'One-Handed', 'Two-Handed', 'Bard Instrument' ].indexOf( slotName ) !== -1;
		var byName = new Map(), byPosition = new Map(), candidates = new Set();
		records.forEach( function ( pair ) {
			if ( pair[ 1 ] && pair[ 1 ].stats ) {
				var item = baseItem( pair[ 0 ], pair[ 1 ] );
				if ( ( item.eraKeys || [] ).some( function ( key ) { return excluded.has( key ); } ) ) {
					item.unavailable = true;
				}
				// PageEra controls each gate independently. A desktop expansion
				// ceiling could reject an open sub-era or Unknown with the filter Off.
				if ( !excluded.size || ( item.eraKeys || [] ).length ) { delete item.era; }
				byName.set( pair[ 0 ], item );
				candidates.add( pair[ 0 ] );
			}
		} );
		worn.forEach( function ( item ) {
			if ( item.base && !byName.has( item.title ) ) {
				byName.set( item.title, baseItem( item.title, item.base ) );
			}
		} );
		var snapshot = { equipment: {}, candidates: [], metadata: profile };
		engine.CHARACTER_SLOTS.forEach( function ( slot ) {
			byPosition.set( slot.label.replace( 'Any slot ', 'Any ' ), slot.id );
		} );
		profile.equipment.forEach( function ( entry ) {
			var id = byPosition.get( entry.slot );
			if ( id && entry.title ) {
				snapshot.equipment[ id ] = id;
				snapshot.candidates.push( { id: id, name: entry.title, wikiTitle: entry.title } );
			}
		} );
		var empty = profile.equipment.filter( function ( entry ) {
			return entry.title === null;
		} ).map( function ( entry ) { return byPosition.get( entry.slot ); } );
		var gear = engine.upgradeGear( {
			emptySlots: empty,
			pack: { items: Array.from( byName.values() ) }, snapshot: snapshot, classes: classes,
			era: excluded.has( 'kunark' ) ? 'Classic' : excluded.has( 'velious' ) ? 'Kunark' :
				excluded.has( 'luclin' ) ? 'Velious' : 'Luclin',
			eraAllowed: function ( era ) { return !excluded.has( era.toLowerCase() ); }
		} );
		var winners = new Map(), equipped = new Map();
		gear.slots.forEach( function ( slot ) {
			if ( slot.universal || ( !virtual && slotName !== 'Any' && slot.kind !== slotKind ) ) {
				slot.options = [];
				return;
			}
			slot.options = slot.options.filter( function ( option ) { return candidates.has( option.wikiTitle ); } );
			if ( slot.current ) {
				equipped.set( slot.current.wikiTitle, slot );
			}
		} );
		var ranking = engine.rankUpgrades( gear, { includeDowngrades: true, priorities: policy && policy.weights || undefined } );
		ranking.rows.forEach( function ( row ) {
			// A virtual skill category cannot establish a slot-wide winner.
			if ( row.best && virtual ) { row.band = engine.upgradeBand( row.percent, false, row.open ); }
			var name = row.option.wikiTitle;
			var previous = winners.get( name );
			if ( !previous || row.gain > previous.gain + epsilon ||
				( Math.abs( row.gain - previous.gain ) <= epsilon && row.best && !previous.best ) ) {
				winners.set( name, row );
			}
		} );
		equipped.forEach( function ( slot, name ) {
			if ( winners.has( name ) && winners.get( name ).gain > epsilon ) { return; }
			winners.set( name, { slot: slot, worn: true, percent: 0, gain: 0,
				band: !virtual && ranking.bestWorn.has( slot.id ) ? 'best' : 'sidegrade' } );
		} );
		return winners;
	}

	function showGain( cell, row, engine ) {
		var value = document.createElement( 'span' );
		delete cell.dataset.eqlSlot;
		delete cell.dataset.eqlUnit;
		if ( !row ) {
			cell.textContent = '—';
			cell.title = 'No eligible swap or missing base stats';
			cell.dataset.sortValue = '-1000000000';
			return;
		}
		var percent = row.percent;
		cell.dataset.eqlSlot = row.slot.label;
		cell.dataset.eqlUnit = row.worn ? 'equipped' : ( percent === null ? 'points' : 'percent' );
		var number = percent === null ? signed( row.gain ) + ' pts' :
			percent && Math.abs( percent ) < 0.1 ? ( percent < 0 ? '−' : '+' ) + '<0.1%' : signed( percent ) + '%';
		value.textContent = row.worn ? 'Equipped' : number;
		cell.className = 'eql-gear-gain eql-gear-' + row.band;
		cell.dataset.sortValue = String( percent === null ? row.gain : percent );
		var description = row.slot.label + ' · ' + labels[ row.band ] + ' at +0' +
			( row.band === 'best' ? ' · Within 5% of the top score' : '' );
		if ( !row.worn ) {
			description += '\n' + ( row.replaced.map( function ( g ) { return g.name; } ).join( ' + ' ) || 'Empty' ) +
				' → ' + row.option.name + '\n' + signed( row.gain ) + ' points';
			var changes = engine.upgradeChanges( row ).map( function ( stat ) {
				if ( stat.key === 'HAND_RATING' ) {
					return 'Combined rating ' + stat.from.toFixed( 4 ) + ' → ' + stat.to.toFixed( 4 );
				}
				if ( stat.key === 'EFFECT' ) { return signed( stat.points ) + ' effect bonus points'; }
				return signed( stat.delta ) + ' ' + ( stat.key === 'RATIO' ? 'damage / delay' : engine.characterStatLabel( stat.key ) );
			} );
			if ( changes.length ) { description += '\n' + changes.join( ' · ' ); }
		}
		cell.title = description;
		value.setAttribute( 'aria-label', value.textContent + '. ' + description );
		cell.appendChild( value );
		if ( row.band === 'best' ) {
			var badge = document.createElement( 'small' );
			badge.textContent = 'Best in slot';
			cell.appendChild( badge );
		}
	}

	function decorate( results, data, state ) {
		var container = results.querySelector( '.eql-equipment-bases' );
		if ( !container ) { return; }
		var source = container.textContent;
		container.remove();
		var table = results.querySelector( 'table.eoTable' );
		if ( !table || !table.rows.length || !data || !data.sameUser() ) { return; }
		var records = JSON.parse( source );
		var view = filterRows( results );
		function winnersForView() {
			return rank( data.engine, data.profile, data.worn, records, data.classes, state.slot, data.policy,
				view.active ? view.excluded : new Set() );
		}
		var winners = winnersForView();
		table.dataset.eqlCharacter = data.profile.name;
		var link = document.getElementById( 'eql-gear-weights' );
		if ( link ) {
			link.title = data.policy ? 'Using Stat weights revision ' + data.policy.revisionId :
				'Community weights unavailable. Using the bundled class weights for this search.';
		}
		var header = document.createElement( 'th' );
		header.textContent = 'Upgrade';
		header.dataset.sortType = 'number';
		header.scope = 'col';
		header.title = 'Estimated change at +0 vs ' + data.profile.name + '. Orange is within 5% of the best slot score before filters. Grey is within 5% of your gear.';
		table.rows[ 0 ].cells[ 0 ].after( header );
		var cells = [];
		table.querySelectorAll( 'tr.eql-equipment-item-row[data-eql-base-id]' ).forEach( function ( tr ) {
			var pair = records[ Number( tr.dataset.eqlBaseId ) ];
			var cell = document.createElement( 'td' );
			var name = pair && pair[ 0 ];
			cell.className = 'eql-gear-gain';
			showGain( cell, winners.get( name ), data.engine );
			tr.cells[ 0 ].after( cell );
			cells.push( { cell: cell, name: name } );
		} );
		// Initialize before wikipage.content attaches the default sorter.
		// Its saved sort list follows manual header changes on later era switches.
		var order = {};
		order[ header.cellIndex ] = 'desc';
		window.jQuery( table ).tablesorter( { sortList: [ order ] } );
		view.rerank = function () {
			if ( !data.sameUser() || !table.isConnected ) { return; }
			var next = winnersForView();
			cells.forEach( function ( entry ) {
				var previous = winners.get( entry.name ), row = next.get( entry.name );
				if ( ( previous && previous.band ) === ( row && row.band ) ) { return; }
				entry.cell.replaceChildren();
				entry.cell.className = 'eql-gear-gain';
				showGain( entry.cell, row, data.engine );
				// MediaWiki reads its cached jQuery value after the first sort.
				if ( window.jQuery ) {
					window.jQuery( entry.cell ).data( 'sortValue', entry.cell.dataset.sortValue );
				}
			} );
			winners = next;
			var sorter = window.jQuery && window.jQuery( table ).data( 'tablesorter' );
			if ( sorter && sorter.sort && table.querySelector( 'th.headerSortUp, th.headerSortDown' ) ) { sorter.sort(); }
		};
	}

	function attach( env ) {
		var name = mw.config.get( 'wgUserName' );
		var account = name && Number( mw.config.get( 'wgUserId' ) ) > 0 && env.sameUser();
		var saved, select, api, profiles = [];
		function guideLink( id, title, label ) {
			var link = document.createElement( 'a' );
			link.id = id;
			link.className = 'eql-gear-hint';
			link.href = mw.util.getUrl( title );
			link.textContent = label;
			env.actions.appendChild( link );
		}
		guideLink( 'eql-gear-weights', 'Stat_weights', 'Stat weights' );
		function uploadLink() {
			guideLink( 'eql-gear-upload', 'Eye_of_Zomm_(Tool)#Share_a_character', 'Upload your character with Eye of Zomm' );
		}
		function code( full ) { return codes[ env.names.indexOf( full ) ]; }
		function fullNames( list ) {
			return list.map( function ( id ) { return env.names[ codes.indexOf( id ) ]; } );
		}
		function valid( list ) {
			return Array.isArray( list ) && list.length && list.length <= 3 && new Set( list ).size === list.length &&
				list.every( function ( id ) { return codes.indexOf( id ) > 0; } );
		}
		try {
			if ( account ) {
				saved = mw.user.options.get( 'userjs-eql-amp-classes-v1' );
			} else if ( env.sameUser() ) {
				var wiki = mw.config.get( 'wgWikiID' ) || location.host + ( mw.config.get( 'wgScriptPath' ) || '' );
				saved = localStorage.getItem( 'ils-classes-v1:' + encodeURIComponent( wiki ) + ':anon' );
			}
		} catch ( e ) { /* Account defaults remain optional. */ }
		var manual = typeof saved === 'string' ? saved.split( ',' ) : [];
		if ( valid( manual ) ) { env.apply( fullNames( manual ) ); }
		if ( !account || !mw.Api ) {
			if ( !name ) { uploadLink(); }
			return null;
		}
		api = new mw.Api();
		var identity = { assert: 'user', assertuser: name, formatversion: 2 };
		var ready = Promise.resolve( api.get( Object.assign( { action: 'eqlplayers', mygear: 1 }, identity ),
			{ timeout: 5000 } ) ).then( function ( response ) {
			var rows = response && response.eqlplayers && response.eqlplayers.characters;
			if ( !env.sameUser() || !Array.isArray( rows ) ) { return; }
			profiles = rows.filter( function ( p ) {
				return p && valid( p.classes ) && /^\d+:[a-f0-9]{16}$/.test( p.id ) &&
					typeof p.name === 'string' && typeof p.server === 'string' && Array.isArray( p.equipment ) &&
					p.equipment.length === 24 && new Set( p.equipment.map( function ( v ) { return v.slot; } ) ).size === 24;
			} );
			if ( !profiles.length ) {
				if ( !rows.length ) { uploadLink(); }
				return;
			}
			var chosen = profiles.find( function ( p ) { return p.id === saved; } );
			if ( !chosen && profiles.length === 1 && !/^\d+:[a-f0-9]{16}$/.test( saved ) ) { chosen = profiles[ 0 ]; }
			if ( !chosen && valid( manual ) ) {
				var matches = profiles.filter( function ( p ) {
					return p.classes.length === manual.length && manual.every( function ( c ) { return p.classes.includes( c ); } );
				} );
				if ( matches.length === 1 ) { chosen = matches[ 0 ]; }
			}
			var field = env.makeSelect( 'eql-equipment-compare', 'Compare with', [ '' ], '', { '': 'No comparison' } );
			select = field.querySelector( 'select' );
			profiles.forEach( function ( p ) {
				var option = document.createElement( 'option' );
				option.textContent = p.name + ' · ' + p.server;
				option.value = p.id;
				select.appendChild( option );
			} );
			if ( chosen ) {
				select.value = chosen.id;
				if ( !valid( manual ) && saved !== 'any' ) { env.apply( fullNames( chosen.classes ) ); }
			}
			select.addEventListener( 'change', function () {
				var chosen = profiles.find( function ( p ) { return p.id === select.value; } );
				if ( chosen && env.sameUser() ) { env.apply( fullNames( chosen.classes ), true ); }
			} );
			env.actions.prepend( field );
		} ).catch( function () { /* Preserve ordinary search if the sheet is unavailable. */ } );

		function prepare( state ) {
			if ( !env.sameUser() || state.slot === 'Ammo' || ( select && !select.value ) || !pending && !profiles.length ) { return null; }
			return ready.then( function () {
				var profile = profiles.find( function ( p ) { return select && p.id === select.value; } );
				if ( !env.sameUser() || !profile ) { return null; }
				var titles = Array.from( new Set( profile.equipment.map( function ( item ) { return item.title; } ).filter( Boolean ) ) );
				// Recheck worn article revisions on every search, even in a long-lived tab.
				var request = titles.length ? Promise.resolve( api.post( Object.assign( {
					action: 'eqlcharactereffects', basegear: 1, titles: titles.join( '|' )
				}, identity ), { timeout: 5000 } ) ).then( function ( response ) {
					var items = response.eqlcharactereffects.items;
					if ( !Array.isArray( items ) ) { throw new Error( 'Missing equipment' ); }
					return items;
				} ) : Promise.resolve( [] );
				// One read per search. Only the public policy is requested, and every
				// candidate in the results uses the same validated revision.
				var settings = Promise.resolve( api.get( { action: 'eqlstatweights', formatversion: 2 },
					{ timeout: 3000, cache: false } ) ).then( function ( response ) {
					return response && response.eqlstatweights;
				} ).catch( function () { return null; } );
				return Promise.all( [ request, mw.loader.using( [ moduleName, 'jquery.tablesorter' ] ), settings ] ).then( function ( values ) {
					if ( !env.sameUser() || select.value !== profile.id ) { return null; }
					var engine = mw.loader.require( moduleName );
					return { profile: profile, worn: values[ 0 ], engine: engine, policy: engine.validateStatWeights( values[ 2 ] ), sameUser: env.sameUser,
						classes: [ state.classA, state.classB, state.classC ].filter( Boolean ).map( code ) };
				} );
			} ).catch( function () { return null; } );
		}
		var pending = true;
		ready.then( function () { pending = false; } );
		return { prepare: prepare };
	}
	return { attach: attach, decorate: decorate, filterRows: filterRows };
}() );

/* EQLImmersive equipment saved from explicit Equipment By Class searches. */
( function () {
	'use strict';

	function element( tag, cls, text ) {
		var node = document.createElement( tag );
		node.className = cls || '';
		if ( text ) { node.textContent = text; }
		return node;
	}

	function link( title, label ) {
		var node = element( 'a', '', label || title );
		node.href = mw.util.getUrl( title );
		return node;
	}

	function sword() {
		var svg = document.createElementNS( 'http://www.w3.org/2000/svg', 'svg' );
		svg.setAttribute( 'aria-hidden', 'true' );
		svg.setAttribute( 'viewBox', '0 0 28 28' );
		svg.setAttribute( 'width', '25' );
		svg.setAttribute( 'height', '25' );
		[ 'M7 18 19 4l6-1-1 6-14 12M4 16l8 8M7 21l-4 4',
			'M15 15h11v11H15z', 'm17.5 20 2.6 2.6 4-5' ].forEach( function ( d, i ) {
			var path = document.createElementNS( svg.namespaceURI, 'path' );
			path.setAttribute( 'd', d );
			path.setAttribute( 'class', [ 'blade', 'box', 'tick' ][ i ] );
			svg.appendChild( path );
		} );
		return svg;
	}

	// Read one public, rendered item only on add. Unlike the first bullet in search,
	// this also includes reciprocal drops. Never insert wiki HTML into the dialog.
	async function details( title ) {
		var controller = new AbortController();
		var timeout = setTimeout( function () { controller.abort(); }, 5000 );
		try {
			var response = await fetch( mw.util.getUrl( title, { action: 'render' } ), {
				signal: controller.signal, mode: 'same-origin', credentials: 'same-origin'
			} );
			if ( !response.ok ) { return null; }
			var html = await response.text();
			if ( html.length > 512000 ) { return null; }
			var template = document.createElement( 'template' );
			template.innerHTML = html;
			var doc = template.content;
			var image = doc.querySelector( 'img[src*="/Item_"]' );
			var icon = image && image.getAttribute( 'src' ).match( /\/images\/[0-9a-f]\/[0-9a-f]{2}\/Item_\d{1,8}\.png$/ );
			var heading = doc.querySelector( '#Drops_From' ), drops = new Map();
			var node = heading && ( heading.closest( '.mw-heading' ) || heading ).nextElementSibling;
			while ( node && !node.matches( '.mw-heading, h1, h2, h3' ) ) {
				node.querySelectorAll( 'li' ).forEach( function ( li ) {
					var a = li.querySelector( 'a[title]:not(.new)' );
					if ( !a || a.closest( '.esec' ) ) { return; }
					var name = a.title.trim();
					if ( name && name.length <= 255 && !/[:#\u0000-\u001f]/.test( name ) ) {
						drops.set( name.toLowerCase(), name );
					}
				} );
				node = node.nextElementSibling;
			}
			return { icon: icon ? icon[ 0 ] : '', drops: Array.from( drops.values() ).slice( 0, 8 ), more: drops.size > 8 };
		} finally { clearTimeout( timeout ); }
	}

	function target( row, slot, sourceIndex ) {
		var gain = row.querySelector( '.eql-gear-gain' );
		var table = row.closest( 'table' );
		var unit = gain && gain.dataset.eqlUnit;
		var value = unit && Number( gain.dataset.sortValue );
		var slots = row.dataset.eqlSlots || '';
		var placement = gain && gain.dataset.eqlSlot;
		if ( !placement && [ 'Any', 'One-Handed', 'Two-Handed', 'Bard Instrument' ].includes( slot ) && slots ) {
			placement = slots.replace( /POWER SOURCE/g, 'POWER_SOURCE' ).split( ' ' ).map( function ( name ) {
				return name[ 0 ] + name.slice( 1 ).toLowerCase().replace( '_', ' ' );
			} ).join( ' / ' );
		}
		var source = sourceIndex >= 0 && row.cells[ sourceIndex ];
		return {
			slot: placement || slot, character: table.dataset.eqlCharacter || '',
			percent: unit === 'percent' || unit === 'equipped' ? value : null,
			points: unit === 'points' ? value : null, equipped: unit === 'equipped',
			best: !!gain && gain.classList.contains( 'eql-gear-best' ), drops: [], icon: '', more: false,
			source: source ? source.textContent.replace( /\s+/g, ' ' ).trim().slice( 0, 180 ) : ''
		};
	}

	function identity( title, gear ) {
		return JSON.stringify( [ title, gear.character, gear.slot ] );
	}

	function bindSearch( store, open ) {
		var controls = [], pending = new Map(), last;
		function sync( snapshot ) {
			if ( !controls.length ) { return; }
			if ( !controls[ 0 ].node.isConnected ) { controls = []; return; }
			var saved = new Map();
			snapshot.items.forEach( function ( item ) {
				if ( item.gear ) { saved.set( identity( item.title, item.gear ), item.id ); }
			} );
			var state = snapshot.status;
			var model = JSON.stringify( [ state.canWrite, state.ready, Array.from( saved.keys() ) ] );
			if ( model === last ) { return; }
			last = model;
			controls.forEach( function ( entry ) {
				entry.id = saved.get( entry.key );
				entry.node.disabled = state.ready && !state.canWrite;
				entry.node.setAttribute( 'aria-pressed', String( !!entry.id ) );
				entry.node.title = entry.id ? 'Remove ' + entry.title + ' from equipment list' : 'Add ' + entry.title + ' to equipment list';
				entry.node.setAttribute( 'aria-label', entry.node.title );
			} );
		}
		store.subscribe( function ( snapshot ) {
			sync( snapshot );
			if ( controls.length && snapshot.status.dirty && snapshot.status.state === 'error' ) {
				mw.notify( snapshot.status.message, { type: 'error', tag: 'eql-todo' } );
			}
		} );

		function toggle( entry ) {
			if ( entry.busy ) { return; }
			entry.busy = true;
			store.ready().then( function () {
				if ( !entry.node.isConnected ) { return; }
				if ( entry.id ) {
					pending.delete( entry.id );
					store.remove( entry.id );
					mw.notify( entry.title + ' removed from equipment list', { tag: 'eql-todo' } );
					return;
				}
				var item = store.add( { title: entry.title, gear: entry.read() } );
				var notice = element( 'span', '', item.title + ' added. ' );
				var view = element( 'button', 'eql-todo-view-gear', 'View list' );
				view.type = 'button';
				view.addEventListener( 'click', function () { open( entry.node, true ); } );
				notice.appendChild( view );
				mw.notify( notice, { tag: 'eql-todo' } );
				var request = details( item.title );
				pending.set( item.id, request );
				request.then( function ( result ) {
					if ( result && pending.get( item.id ) === request && store.getStatus().canWrite &&
						store.getItems().some( function ( saved ) { return saved.id === item.id; } ) ) {
						store.update( item.id, { details: result } );
					}
				} ).catch( function () { /* Retain the search source and fallback icon. */ } ).finally( function () {
					if ( pending.get( item.id ) === request ) { pending.delete( item.id ); }
				} );
			} ).catch( function ( error ) {
				mw.notify( store.getStatus().message || error.message, { type: 'error', tag: 'eql-todo' } );
			} ).finally( function () { entry.busy = false; } );
		}

		mw.hook( 'eql.equipmentResults' ).add( function ( table, slot ) {
			if ( !table || !table.isConnected || !table.rows.length || table.dataset.todoBound ) { return; }
			table.dataset.todoBound = '1';
			var index = Array.from( table.rows[ 0 ].cells ).findIndex( function ( cell ) { return cell.textContent.trim() === 'Drops From'; } );
			controls = [];
			last = null;
			table.querySelectorAll( 'tr.eql-equipment-item-row' ).forEach( function ( row ) {
				var cell = row.querySelector( '.eql-equipment-item-cell' );
				var a = cell && cell.querySelector( '.ih a' );
				if ( !a ) { return; }
				var node = element( 'button', 'eql-track-gear' );
				node.type = 'button';
				node.appendChild( sword() );
				var title = a.textContent.replace( /_/g, ' ' ).trim();
				var read = function () { return target( row, slot, index ); };
				var entry = { node: node, title: title, read: read, key: identity( title, read() ) };
				controls.push( entry );
				node.addEventListener( 'click', function ( event ) { event.stopPropagation(); toggle( entry ); } );
				cell.prepend( node );
			} );
			if ( !controls.length ) { return; }
			sync( { status: store.getStatus(), items: store.getItems() } );
			store.ready().catch( function () { /* Clicking the control retries the read. */ } );
		} );
	}

	function gainText( gear ) {
		if ( gear.equipped ) { return 'Equipped'; }
		var n = gear.percent === null ? gear.points : gear.percent;
		if ( n === null ) { return '—'; }
		var number = n && Math.abs( n ) < 0.1 ? '<0.1' : Number( Math.abs( n ).toFixed( 1 ) );
		return ( n > 0 ? '+' : n < 0 ? '−' : '' ) + number + ( gear.percent === null ? ' pts' : '%' );
	}

	function compare( a, b ) {
		var x = a.gear, y = b.gear;
		// Keep percentages and raw points in their own groups.
		return a.done - b.done || ( x.percent === null ) - ( y.percent === null ) ||
			y.percent - x.percent || ( x.points === null ) - ( y.points === null ) ||
			y.points - x.points || a.title.localeCompare( b.title ) || x.slot.localeCompare( y.slot );
	}

	function sources( item ) {
		var gear = item.gear;
		var line = element( 'div', 'eql-gear-source' );
		if ( !gear.drops.length ) {
			line.textContent = gear.source || 'Source unknown';
		} else {
			line.appendChild( link( gear.drops[ 0 ] ) );
			if ( gear.drops.length > 1 ) {
				var extra = element( 'details' );
				extra.appendChild( element( 'summary', '', '+' + ( gear.drops.length - 1 ) + ' more' ) );
				gear.drops.slice( 1 ).forEach( function ( title ) { extra.appendChild( link( title ) ); } );
				if ( gear.more ) {
					var all = link( item.title, 'All drops' );
					all.href += '#Drops_From';
					extra.appendChild( all );
				}
				line.appendChild( extra );
			}
		}
		return line;
	}

	window.EQLTodoGear = function ( store, open, mutate ) {
		bindSearch( store, open );
		var section = element( 'section', 'eql-todo-equipment' );
		var heading = element( 'h3', '', 'Equipment' );
		var total = element( 'span', 'eql-gear-total' );
		var list = element( 'ul', 'eql-saved-gear' );
		heading.appendChild( total );
		section.append( heading, list );
		section.setAttribute( 'aria-label', 'Equipment' );
		var previous, checkboxes = new Map();
		function draw( items ) {
			var targets = items.filter( function ( item ) { return item.gear; } ).sort( compare );
			var model = JSON.stringify( targets );
			if ( model === previous ) { return; }
			previous = model;
			checkboxes.clear();
			total.textContent = String( targets.length );
			list.replaceChildren();
			if ( !targets.length ) {
				var empty = element( 'li', 'eql-gear-empty' );
				empty.append( sword(), link( 'Equipment By Class', 'Find equipment' ) );
				list.appendChild( empty );
			}
			targets.forEach( function ( item ) {
				var gear = item.gear;
				var row = element( 'li', 'eql-saved-piece' );
				row.classList.toggle( 'eql-todo-done', item.done );
				var check = element( 'input' );
				check.type = 'checkbox';
				checkboxes.set( item.id, check );
				check.checked = item.done;
				check.disabled = !store.getStatus().canWrite;
				check.setAttribute( 'aria-label', 'Obtained ' + item.title );
				check.addEventListener( 'change', function () {
					if ( mutate( function () { store.update( item.id, { done: check.checked } ); } ) ) {
						checkboxes.get( item.id ).focus();
						if ( check.checked && window.eqlOpenCharacter ) {
							window.eqlOpenCharacter( { item: item.title, name: gear.character, slot: gear.slot, from: 'todo' } );
						}
					} else { check.checked = item.done; }
				} );
				var icon = element( 'span', 'eql-gear-art' );
				if ( gear.icon ) {
					var img = element( 'img' );
					img.alt = '';
					img.loading = 'lazy';
					img.addEventListener( 'error', function () { icon.replaceChildren( sword() ); } );
					img.src = gear.icon;
					icon.appendChild( img );
				} else { icon.appendChild( sword() ); }
				var info = element( 'div', 'eql-gear-info' );
				info.append( link( item.title ), element( 'span', 'eql-gear-slot',
					[ gear.slot, gear.character ].filter( Boolean ).join( ' · ' ) ), sources( item ) );
				var value = element( 'span', 'eql-saved-gain', gainText( gear ) );
				value.title = gear.equipped ? 'Equipped when saved' :
					( gear.percent === null && gear.points === null ? 'No comparison' : 'Upgrade when saved' );
				if ( gear.best ) { value.classList.add( 'is-best' ); }
				else if ( gear.percent >= 35 ) { value.classList.add( 'is-extraordinary' ); }
				else if ( gear.percent >= 15 ) { value.classList.add( 'is-significant' ); }
				else if ( gear.percent > 5 || gear.points > 0 ) { value.classList.add( 'is-gain' ); }
				else if ( gear.percent < -5 || gear.points < 0 ) { value.classList.add( 'is-loss' ); }
				var remove = element( 'button', 'eql-gear-remove', '×' );
				remove.type = 'button';
				remove.title = 'Remove ' + item.title;
				remove.setAttribute( 'aria-label', remove.title );
				remove.disabled = !store.getStatus().canWrite;
				remove.addEventListener( 'click', function () {
					var index = Array.from( list.children ).indexOf( row );
					if ( mutate( function () { store.remove( item.id ); } ) ) {
						var neighbor = list.children[ Math.min( index, list.children.length - 1 ) ];
						( neighbor.querySelector( 'button' ) || neighbor.querySelector( 'a' ) ).focus();
					}
				} );
				row.append( check, icon, info, value, remove );
				list.appendChild( row );
			} );
		}
		return { section: section, draw: draw };
	};
}() );

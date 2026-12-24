/* The browser navigates real wiki pages. Only a pair of guide indices crosses pages. */
'use strict';

const sections = require( './guide.js' );
const demonstrate = require( './examples.js' );
const root = '#wiki-tutorial';
const paths = {
	journal: 'M5 3h14v18H5z M3 7h4 M3 12h4 M3 17h4 M10 11l2 2 4-5',
	shield: 'M12 2l9 4v5q0 7-9 11-9-4-9-11V6z M12 6v11 M8 10h8',
	spark: 'M10 3q0 9 8 10-8 1-8 9-1-8-8-9 7-1 8-10z M19 2v6 M16 5h6',
	compass: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M8 16l2-6 6-2-2 6z M12 1v3 M12 20v3 M1 12h3 M20 12h3',
	search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
	quill: 'M3 21L16 8 M6 18l1-8 7-7h7v7l-3 3h-4l1 2-2 2z',
	people: 'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M2 21v-2a7 5 0 0 1 14 0v2 M17 5q6 3 0 7 M18 15q4 1 4 6',
	arrow: 'M4 12h16 M14 6l6 6-6 6'
};

function el( tag, name, text ) {
	const node = document.createElement( tag );
	if ( name ) { node.className = 'eql-tour-' + name; }
	if ( text ) { node.textContent = text; }
	return node;
}

function icon( name ) {
	const ns = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS( ns, 'svg' );
	svg.setAttribute( 'viewBox', '0 0 24 24' );
	svg.setAttribute( 'aria-hidden', 'true' );
	const path = document.createElementNS( ns, 'path' );
	path.setAttribute( 'd', paths[ name ] );
	svg.appendChild( path );
	return svg;
}

function visible( node ) {
	return node && node.isConnected && node.getClientRects().length && getComputedStyle( node ).visibility !== 'hidden';
}

function find( selector ) {
	if ( !selector ) { return null; }
	const first = document.querySelector( selector );
	if ( !first || visible( first ) ) { return first; }
	return Array.from( document.querySelectorAll( selector ) ).find( visible );
}

// Recalculate while asynchronous widgets and images settle. The guide itself lives
// in the top layer, so an article's overflow or stacking context can't cover it.
function spotlight( overlay, card, lesson, signal ) {
	const ring = el( 'div', 'spot' );
	ring.hidden = true;
	const note = card.querySelector( '.eql-tour-note' );
	overlay.prepend( ring );
	const start = Date.now();
	let base, follow, current, frame, timer;
	const header = document.querySelector( '.vector-header-container' );

	function position( target, center ) {
		const width = overlay.clientWidth;
		const height = overlay.clientHeight;
		overlay.style.setProperty( '--tour-card', card.offsetHeight + 'px' );
		const boundary = header ? Math.max( 0, header.getBoundingClientRect().bottom ) : 0;
		const room = Math.max( 42, height - card.offsetHeight - 44 );
		if ( center && !( header && header.contains( target ) ) ) {
			target.scrollIntoView( { block: 'center', inline: 'nearest', behavior: 'instant' } );
			const box = target.getBoundingClientRect();
			const desired = boundary + Math.max( 12, ( room - boundary - box.height ) / 2 );
			if ( box.top > boundary || box.bottom < 0 || box.height > room ) {
				window.scrollBy( { top: box.top - desired, behavior: 'instant' } );
			}
		}
		const rect = target.getBoundingClientRect();
		const topCard = rect.top > room - Math.min( rect.height, 60 ) && rect.top > height / 2;
		overlay.classList.toggle( 'is-above', topCard );
		const left = Math.max( 5, Math.min( width - 24, rect.left - 7 ) );
		const top = Math.max( topCard ? height - room : 5, Math.min( height - 26, rect.top - 6 ) );
		const right = Math.max( left + 18, Math.min( width - 5, rect.right + 7 ) );
		const bottom = Math.max( top + 18, Math.min( topCard ? height - 6 : room, rect.bottom + 6 ) );
		ring.style.cssText = 'left:' + left + 'px;top:' + top + 'px;width:' + ( right - left ) +
			'px;height:' + ( bottom - top ) + 'px';
		ring.hidden = false;
		overlay.classList.add( 'has-spot' );
		overlay.style.setProperty( '--tour-top', Math.max( 8, boundary + 10 ) + 'px' );
	}

	function refresh( force ) {
		if ( signal.aborted ) { return; }
		const elapsed = Date.now() - start;
		const primary = visible( base ) ? base : find( lesson.target );
		if ( primary && !base ) {
			base = primary;
			try {
				follow = demonstrate( lesson.example, base, signal, overlay );
			} catch ( error ) {
				// An optional example must never prevent exiting or advancing.
				mw.log.warn( 'Tutorial example unavailable', lesson.title, error );
			}
		}
		const child = follow && follow();
		const target = visible( child ) ? child : primary || ( elapsed > 900 && find( lesson.fallback ) );
		if ( target ) {
			note.textContent = !primary && !visible( child ) ? 'This control isn’t available in this view.' :
				lesson.example === 'amplify' && !document.querySelector( '.ils-donor' ) ?
					'Donor comparisons are available on the live wiki.' : '';
			position( target, force || current !== target );
			current = target;
		} else if ( elapsed > 3000 ) {
			ring.hidden = true;
			overlay.classList.remove( 'has-spot' );
			note.textContent = 'This control isn’t visible here. You can continue the tour.';
		} else if ( elapsed > 500 ) {
			note.textContent = 'Locating the control…';
		}
	}

	function settle() {
		refresh( false );
		if ( !signal.aborted && Date.now() - start < 12000 ) {
			timer = setTimeout( settle, current ? 400 : 120 );
		}
	}
	function schedule( event ) {
		cancelAnimationFrame( frame );
		frame = requestAnimationFrame( () => refresh( event.type === 'resize' ) );
	}
	window.addEventListener( 'resize', schedule );
	window.addEventListener( 'scroll', schedule, true );
	signal.addEventListener( 'abort', () => {
		window.removeEventListener( 'resize', schedule );
		window.removeEventListener( 'scroll', schedule, true );
		clearTimeout( timer );
		cancelAnimationFrame( frame );
		ring.remove();
		overlay.classList.remove( 'has-spot', 'is-above' );
	}, { once: true } );
	frame = requestAnimationFrame( settle );
}

function open( hash, onClose ) {
	const overlay = el( 'dialog', 'overlay' );
	overlay.setAttribute( 'aria-labelledby', 'eql-tour-title' );
	const card = el( 'div', 'card' );
	overlay.appendChild( card );
	const original = location.hash.startsWith( root ) ? '' : location.hash;
	const initial = document.activeElement;
	const initialScroll = window.scrollY;
	const linked = hash.split( '/' );
	const arrived = linked.length > 1;
	let controller, ended = false, leaving = false, visited = arrived;
	let previous = [], current;
	const handoff = 'eql-tour-path:' + ( mw.config.get( 'wgUserId' ) || 'guest' );

	// Keep Back faithful to jumps and skipped sections, even across articles.
	// Only section/lesson numbers are passed to the next page in this tab.
	try {
		const saved = JSON.parse( sessionStorage.getItem( handoff ) );
		sessionStorage.removeItem( handoff );
		if ( saved && saved.to === hash && Array.isArray( saved.path ) ) {
			previous = saved.path.filter( ( pair ) => Array.isArray( pair ) && pair.length === 2 &&
				pair.every( Number.isInteger ) && ( pair[ 0 ] === 0 && pair[ 1 ] === 0 ||
				sections[ pair[ 0 ] - 1 ] && pair[ 1 ] >= 0 && pair[ 1 ] <= sections[ pair[ 0 ] - 1 ].lessons.length ) );
		}
	} catch ( error ) { /* Without storage, Back follows the lesson order. */ }

	function clear() {
		if ( controller ) { controller.abort(); }
	}
	function exit( status ) {
		if ( ended ) { return; }
		ended = true;
		clear();
		window.removeEventListener( 'pagehide', unload );
		window.removeEventListener( 'hashchange', changed );
		overlay.close();
		overlay.remove();
		document.documentElement.classList.remove( 'eql-tour-active' );
		if ( location.hash.startsWith( root ) && !leaving ) {
			history.replaceState( history.state, '', location.pathname + location.search + original );
		}
		if ( !leaving ) {
			const focus = visible( initial ) && initial !== document.body ? initial :
				document.getElementById( 'vector-user-links-dropdown-label' );
			if ( focus ) { focus.focus( { preventScroll: true } ); }
			if ( !visited ) { window.scrollTo( 0, initialScroll ); }
		}
		onClose( status );
		if ( status === 'complete' ) {
			mw.notify( 'Tutorial complete. Revisit any topic from Wiki tutorial in the user menu.' );
		}
	}
	function unload() { leaving = true; exit(); }
	function changed() {
		if ( leaving ) { return; }
		if ( !location.hash.startsWith( root ) ) { exit( 'dismissed' ); }
		else { openLink( location.hash ); }
	}
	function button( name, label, callback ) {
		const node = el( 'button', name, label );
		node.classList.add( 'eql-tour-action' );
		node.type = 'button';
		node.addEventListener( 'click', callback );
		return node;
	}
	function link( name, label, section, step ) {
		const node = el( 'a', name, label );
		node.href = root + '/' + section + '/' + step;
		node.addEventListener( 'click', ( event ) => {
			event.preventDefault();
			go( section, step );
		} );
		return node;
	}
	function go( number, step, back ) {
		if ( ended || leaving ) { return; }
		if ( number > sections.length ) { exit( 'complete' ); return; }
		if ( !number ) { previous = []; }
		else if ( current && !back ) { previous.push( current ); }
		current = [ number, step ];
		const section = sections[ number - 1 ];
		const lesson = section && section.lessons[ step - 1 ];
		const key = root + ( number ? '/' + number + '/' + step : '' );
		if ( lesson && mw.config.get( 'wgPageName' ) !== lesson.page ) {
			const url = new URL( mw.util.getUrl( lesson.page ), location.href );
			if ( url.origin !== location.origin ) { return; }
			url.hash = key;
			try {
				sessionStorage.setItem( handoff, JSON.stringify( { to: key, path: previous.slice( -100 ) } ) );
			} catch ( error ) { /* Storage disabled. */ }
			// Replace intermediate history entries. Back should return to the article,
			// not require walking through dozens of pages in reverse.
			leaving = true;
			overlay.setAttribute( 'aria-busy', 'true' );
			if ( arrived ) {
				location.replace( url.href );
			} else {
				history.replaceState( history.state, '', location.pathname + location.search + original );
				location.assign( url.href );
			}
			return;
		}
		clear();
		controller = new AbortController();
		if ( lesson ) { visited = true; }
		if ( number || location.hash.startsWith( root ) ) {
			history.replaceState( history.state, '', location.pathname + location.search + key );
		}
		overlay.classList.toggle( 'is-lesson', !!lesson );
		card.replaceChildren();
		const head = el( 'div', 'head' );
		const emblem = el( 'span', 'emblem' );
		emblem.appendChild( icon( section ? section.icon : 'compass' ) );
		const trail = el( 'div', 'trail' );
		if ( section ) {
			trail.append( link( 'index', 'Overview', 0, 0 ), document.createTextNode( '  /  ' ) );
			const label = 'Section ' + number + ' of ' + sections.length;
			if ( lesson ) {
				trail.appendChild( link( 'index', label, number, 0 ) );
			} else {
				trail.appendChild( document.createTextNode( label ) );
			}
		} else {
			trail.textContent = 'EverQuest Legends Wiki';
		}
		const heading = el( 'h2', 'title', lesson ? lesson.title : section ? section.title : 'Welcome to the wiki' );
		heading.id = 'eql-tour-title';
		heading.tabIndex = -1;
		const end = button( 'end', 'Skip Tutorial', () => exit( 'dismissed' ) );
		head.append( emblem, trail, end, heading );
		const content = el( 'div', 'body' );
		content.appendChild( el( 'p', 'copy', lesson ? lesson.text : section ? section.intro :
			'Choose a section or take the full tour. We’ll visit real pages together. You can replay the tutorial from your user menu.' ) );
		if ( lesson && lesson.example === 'eoz' ) {
			const download = el( 'a', 'download', 'Get Eye of Zomm for Windows or Linux ↗' );
			download.href = 'https://github.com/Maergoth/EQL-EOZ/releases/latest';
			download.target = '_blank';
			download.rel = 'noopener noreferrer';
			content.appendChild( download );
		}
		if ( !lesson ) {
			const grid = el( 'div', 'grid' );
			( section ? section.lessons : sections ).forEach( ( entry, i ) => {
				const row = link( 'row', '', section ? number : i + 1, section ? i + 1 : 0 );
				const marker = el( 'span', 'marker' );
				if ( section ) {
					marker.textContent = String( i + 1 ).padStart( 2, '0' );
				} else {
					marker.appendChild( icon( entry.icon ) );
				}
				row.append( marker, el( 'span', 'label', entry.title ) );
				if ( !section ) { row.appendChild( el( 'span', 'total', entry.lessons.length + ' topics' ) ); }
				grid.appendChild( row );
			} );
			content.appendChild( grid );
		} else {
			const note = el( 'p', 'note' );
			note.setAttribute( 'role', 'status' );
			content.appendChild( note );
			const status = el( 'div', 'status' );
			const meter = el( 'span', 'meter' );
			const fill = el( 'span' );
			fill.style.width = ( 100 * step / section.lessons.length ) + '%';
			meter.appendChild( fill );
			status.append( meter, el( 'span', 'count', step + ' / ' + section.lessons.length ) );
			content.appendChild( status );
		}
		const footer = el( 'div', 'footer' );
		const next = button( 'next', 'Next', () => {
			if ( !number || step === section.lessons.length ) { go( number + 1, 0 ); }
			else { go( number, step + 1 ); }
		} );
		next.appendChild( icon( 'arrow' ) );
		if ( number ) {
			const back = button( 'back', 'Back', () => {
				const destination = previous.pop() || ( step ? [ number, step - 1 ] : [ 0, 0 ] );
				go( destination[ 0 ], destination[ 1 ], true );
			} );
			back.prepend( icon( 'arrow' ) );
			footer.append( back, button( 'skip', 'Skip Section', () => go( number + 1, 0 ) ) );
		} else {
			const count = sections.reduce( ( total, entry ) => total + entry.lessons.length, 0 );
			footer.appendChild( el( 'span', 'summary', sections.length + ' sections · ' + count + ' topics' ) );
		}
		footer.appendChild( next );
		card.append( head, content, footer );
		if ( !overlay.open ) { overlay.showModal(); }
		heading.focus( { preventScroll: true } );
		content.scrollTop = 0;
		if ( lesson ) { spotlight( overlay, card, lesson, controller.signal ); }
	}

	document.body.appendChild( overlay );
	document.documentElement.classList.add( 'eql-tour-active' );
	overlay.addEventListener( 'cancel', ( event ) => { event.preventDefault(); exit( 'dismissed' ); } );
	overlay.addEventListener( 'click', ( event ) => event.stopPropagation() );
	overlay.addEventListener( 'keydown', ( event ) => event.stopPropagation() );
	window.addEventListener( 'pagehide', unload );
	window.addEventListener( 'hashchange', changed );
	// A redirect, missing topic or obsolete bookmark falls back to the index.
	function openLink( value ) {
		const parts = value.split( '/' );
		const section = sections[ Number( parts[ 1 ] ) - 1 ];
		const step = Number( parts[ 2 ] );
		if ( section && ( step === 0 || ( section.lessons[ step - 1 ] &&
			section.lessons[ step - 1 ].page === mw.config.get( 'wgPageName' ) ) ) ) {
			go( Number( parts[ 1 ] ), step );
		} else {
			go( 0, 0 );
		}
	}
	try {
		openLink( hash );
	} catch ( error ) {
		exit();
		throw error;
	}
}

module.exports = { open };

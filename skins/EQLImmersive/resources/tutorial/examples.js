/* Temporary, read-only demonstrations. Each lesson owns one AbortController.
 * Never submit a form, activate a file picker or dispatch input to a saved field. */
'use strict';

const one = ( selector ) => document.querySelector( selector );

function example( name, target, signal, overlay ) {
	const undo = ( fn ) => signal.addEventListener( 'abort', fn, { once: true } );
	function set( input, value, event ) {
		if ( !input ) { return; }
		const old = input.value;
		function apply( next ) {
			input.value = next;
			if ( event ) { input.dispatchEvent( new Event( event, { bubbles: true } ) ); }
		}
		undo( () => apply( old ) );
		apply( value );
	}
	function mark( node, style ) {
		node.classList.add( style );
		undo( () => node.classList.remove( style ) );
	}
	function expand( control ) {
		if ( !control || control.getAttribute( 'aria-expanded' ) === 'true' || control.disabled ) { return; }
		control.click();
		undo( () => {
			if ( control.isConnected && control.getAttribute( 'aria-expanded' ) === 'true' ) { control.click(); }
		} );
	}

	switch ( name ) {
		case 'notes':
		case 'backup': {
			const panel = one( '#eql-todo-panel' );
			if ( !panel ) { break; }
			const sample = document.createElement( 'aside' );
			sample.className = 'eql-todo-panel eql-tour-sample';
			sample.inert = true;
			sample.textContent = 'Example task';
			panel.dispatchEvent( new CustomEvent( 'eql-tutorial-example', { detail: sample } ) );
			if ( !sample.childElementCount ) { break; }
			sample.classList.toggle( 'is-backup', name === 'backup' );
			overlay.appendChild( sample );
			undo( () => sample.remove() );
			break;
		}
		case 'heading':
			mark( target, 'eql-tour-heading' );
			break;
		case 'check':
			if ( !target.classList.contains( 'checked' ) ) { mark( target, 'checked' ); }
			break;
		case 'sky': {
			const input = target.querySelector( 'input' );
			if ( input && !input.value ) { set( input, '3' ); }
			break;
		}
		case 'classes': {
			const group = target.closest( '.class-guides-dropdown' );
			group.querySelectorAll( 'select' ).forEach( ( field, i ) => {
				set( field, [ 'Bard', 'Cleric', 'Warrior' ][ i ] );
			} );
			return () => group;
		}
		case 'player':
			expand( target );
			return () => one( '.eql-pl-detail-row:not([hidden]) .eql-character-equipment' );
		case 'publish':
			expand( target );
			return () => target.closest( '.eql-player-list-intro' );
		case 'score':
		case 'achievements':
			set( target.querySelector( 'select' ), name === 'score' ? 'gearScore' : 'achievementCount', 'change' );
			break;
		case 'gear':
		case 'listRank': {
			const results = one( '#eql-equipment-builder-results' );
			if ( results && results.childElementCount ) {
				return () => one( '#eql-equipment-list-level-control:not([hidden])' );
			}
			const fields = { 'class-a': 'Cleric', 'class-b': 'Druid', 'class-c': '', slot: 'Face', stat: 'WIS', 'weapon-type': '' };
			Object.keys( fields ).forEach( ( key ) => set( one( '#eql-equipment-' + key ), fields[ key ] ) );
			if ( name === 'listRank' ) {
				target.dispatchEvent( new CustomEvent( 'eql-tutorial-search', { bubbles: true, detail: { signal } } ) );
				return () => one( '#eql-equipment-list-level-control:not([hidden])' );
			}
			break;
		}
		case 'rank':
		case 'fraction':
		case 'amplify': {
			const input = target.querySelector( '.ils-slider' );
			const toggle = target.querySelector( '.ils-amplified' );
			if ( !input ) { break; }
			const value = input.value;
			const checked = toggle && toggle.checked;
			function show( detail ) {
				input.dispatchEvent( new CustomEvent( 'eql-tutorial-preview', { detail } ) );
			}
			undo( () => {
				if ( toggle ) { toggle.checked = checked; }
				input.value = value;
				show( null );
			} );
			if ( toggle ) { toggle.checked = name === 'amplify'; }
			show( { full: name === 'amplify' ? 11 : 4, fraction: name === 'fraction' ? 8 : 0 } );
			return () => target.closest( '.ils-item-wrapper' );
		}
		case 'drop':
			set( target.querySelector( '[name="q"]' ), 'flask' );
			break;
		case 'history':
			if ( !target.open ) {
				target.open = true;
				undo( () => { target.open = false; } );
			}
			break;
		case 'quest':
			set( target, 'Bracer', 'input' );
			break;
		case 'hover':
			mark( target, 'eql-tour-hover' );
			break;
		case 'spell': {
			const field = target.querySelector( 'input[type="range"]' );
			const card = target.closest( '.eql-spellpage' );
			if ( field && card && window.eqlSpellLevelSliderSetLevel ) {
				const level = Number( field.value );
				undo( () => window.eqlSpellLevelSliderSetLevel( level, card, false ) );
				window.eqlSpellLevelSliderSetLevel( 5, card, false );
			}
			break;
		}
		case 'search':
			// Keep the example local. No suggestion request, form submission or search history.
			set( target.querySelector( 'input[name="search"]' ), 'Raku' );
			break;
		case 'selection': {
			const text = target.firstChild;
			if ( !text || text.nodeType !== 3 || !text.textContent.startsWith( 'Dual Wield' ) ) { break; }
			const word = document.createElement( 'mark' );
			word.className = 'eql-tour-word';
			word.textContent = text.textContent.slice( 0, 10 );
			const tail = text.splitText( 10 );
			text.replaceWith( word );
			undo( () => { text.appendData( tail.data ); tail.remove(); word.replaceWith( text ); } );
			return () => word;
		}
		case 'menu':
		case 'forum':
			if ( !document.body.classList.contains( 'eql-main-menu-open' ) ) {
				target.click();
				undo( () => {
					if ( document.body.classList.contains( 'eql-main-menu-open' ) ) { target.click(); }
				} );
			}
			return () => one( name === 'forum' ? '#n-Wiki-Forum' : '#eql-main-menu-pin-toggle' );
		case 'icon':
			set( target.querySelector( '#eql-icon-id' ), '1183', 'input' );
			break;
		case 'finder':
			expand( target );
			return () => one( '.eql-iconfinder-paste' );
	}
}

module.exports = example;

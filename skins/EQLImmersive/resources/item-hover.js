/* EQLImmersive: item cards for both server-rendered and dynamically inserted links. */
$( function () {
	'use strict';

	var cards = new Map();
	var active = null;
	var container = $( '#itemHoverContainer' );
	if ( !container.length ) {
		container = $( '<div id="itemHoverContainer"><div id="itemHoverContent"></div></div>' )
			.appendTo( document.body );
	}
	var content = container.find( '#itemHoverContent' );

	function position() {
		var width = container[ 0 ].offsetWidth;
		var height = container[ 0 ].offsetHeight;
		var x = active.x + 20;
		var y = active.y + 20;
		if ( x + width > window.innerWidth ) {
			x = active.x - width - 20;
		}
		if ( y + height > window.innerHeight ) {
			y = active.y - height - 20;
		}
		container.css( {
			left: window.scrollX + Math.max( 0, x ),
			top: window.scrollY + Math.max( 0, y )
		} );
	}

	function hide() {
		var previous = active;
		if ( !previous ) {
			return;
		}
		active = null;
		previous.link.title = previous.title;
		if ( previous.request ) {
			previous.request.abort();
		}
		if ( previous.visible ) {
			container.removeClass( 'eql-item-preview' ).hide();
			content.empty();
		}
	}

	function show( hover, card ) {
		if ( active !== hover ) {
			return;
		}
		if ( !hover.link.isConnected ) {
			hide();
			return;
		}
		content.empty().append( card.clone() );
		mw.hook( 'eql.itemPreview' ).fire( content, hover.link );
		hover.visible = true;
		container.addClass( 'eql-item-preview' ).show();
		position();
	}

	// The recorded loot list can arrive well after DOM ready.
	$( document ).on( 'mouseenter focusin', 'span.ih a', function ( event ) {
		if ( active && active.link === this ) {
			return;
		}
		hide();
		if ( !this.title || this.classList.contains( 'new' ) ||
			this.hasAttribute( 'data-eql-merchant-spell-hover-ready' ) ) {
			return;
		}
		var rect = this.getBoundingClientRect();
		var hover = {
			link: this,
			title: this.title,
			x: event.type === 'focusin' ? rect.left : event.clientX,
			y: event.type === 'focusin' ? rect.bottom : event.clientY
		};
		active = hover;
		this.removeAttribute( 'title' );
		if ( cards.has( hover.title ) ) {
			show( hover, cards.get( hover.title ) );
			return;
		}

		hover.request = $.ajax( {
			url: mw.util.getUrl( 'Special:AjaxHoverHelper/' + hover.title, { type: 'item' } ),
			dataType: 'html',
			timeout: 10000
		} ).done( function ( html ) {
			hover.request = null;
			// Only use standalone card fragments. The helper can return errors with HTTP 200.
			var card = $( $.parseHTML( html ) ).filter(
				'.itemtopbg, .itembg, .itembotbg, .spell-examine-window, .spelltopbg, .spellbg, .spellbotbg'
			);
			if ( !card.is( '.itembg, .spell-examine-window, .spellbg' ) ) {
				if ( active === hover ) {
					hide();
				}
				return;
			}
			if ( cards.size >= 50 ) {
				cards.delete( cards.keys().next().value );
			}
			cards.set( hover.title, card );
			show( hover, card );
		} ).fail( function () {
			hover.request = null;
			if ( active === hover ) {
				hide();
			}
		} );
	} ).on( 'mousemove', 'span.ih a', function ( event ) {
		if ( active && active.link === this ) {
			active.x = event.clientX;
			active.y = event.clientY;
			if ( active.visible ) {
				position();
			}
		}
	} ).on( 'mouseleave focusout', 'span.ih a', function () {
		if ( active && active.link === this ) {
			hide();
		}
	} ).on( 'keydown', function ( event ) {
		if ( event.key === 'Escape' ) {
			hide();
		}
	} );

	// Magelo profile hover positioning.
	$( '.magelohb' ).mousemove( function ( e ) {
		var childContainer = $( this ).children( 'span.hb' );
		var tipWidth = childContainer.width();
		var tipHeight = childContainer.height();
		var mousex = e.pageX + 20;
		var mousey = e.pageY + 20;
		var tipVisX = $( window ).width() - ( mousex + tipWidth - 20 );
		var tipVisY = $( window ).height() - ( mousey + tipHeight - 20 );

		if ( tipVisX < 20 ) {
			if ( tipWidth > e.pageX - 20 ) {
				mousex = 0;
			} else {
				mousex = e.pageX - tipWidth - 20;
			}
		}

		if ( tipVisY < 20 ) {
			mousey = e.pageY - tipHeight - 20;
		}

		childContainer.css( {
			top: mousey,
			left: mousex,
			'z-index': '999'
		} );
	} );

	$( '.magelohb span.hb' ).each( function () {
		$( this ).css( { position: 'fixed' } );
	} );
} );

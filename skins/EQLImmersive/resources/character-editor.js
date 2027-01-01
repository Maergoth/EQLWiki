( function ( mw, model ) {
    'use strict';
    var user = mw.config.get( 'wgUserName' ), title = 'User:' + user;
    var owner = user && mw.config.get( 'wgNamespaceNumber' ) === 2 && mw.config.get( 'wgTitle' ) === user;
    var api = new mw.Api(), metadata = new Map(), engine = window.EQLItemScalingCore.createEngine( mw.config.get( 'wgEQLItemScalingRules' ) );
    var current = null, bound = false, saved = false;
    var tourKey = 'eql-character-tour-1-' + mw.config.get( 'wgWikiID' ) + '-' + mw.config.get( 'wgUserId' );
    var names = 'Warrior|Cleric|Paladin|Ranger|Shadow Knight|Druid|Monk|Bard|Rogue|Shaman|Necromancer|Wizard|Magician|Enchanter|Beastlord|Berserker'.split( '|' );
    var races = 'Barbarian|Dark Elf|Dwarf|Erudite|Froglok|Gnome|Half Elf|Halfling|High Elf|Human|Iksar|Ogre|Troll|Vah Shir|Wood Elf'.split( '|' );
    function el( tag, cls, text ) {
        var n = document.createElement( tag );
        if ( cls ) { n.className = cls; }
        if ( text !== undefined ) { n.textContent = text; }
        return n;
    }
    function button( text, fn, cls ) {
        var b = el( 'button', 'ec-btn ' + ( cls || '' ), text );
        b.type = 'button'; b.addEventListener( 'click', fn ); return b;
    }
    function link( label, page ) {
        var a = el( 'a', 'ec-link', label );
        a.href = mw.util.getUrl( page ); a.target = '_blank'; a.rel = 'noopener'; return a;
    }
    function field( parent, label, input ) {
        var wrap = el( 'label', 'ec-label' );
        wrap.append( el( 'span', '', label ), input ); parent.append( wrap ); return input;
    }
    function input( value, max ) {
        var n = el( 'input' ); n.value = value || ''; n.maxLength = max || 100; n.autocomplete = 'off'; return n;
    }
    function option( select, label, value ) { var o = el( 'option', '', label ); o.value = value; select.append( o ); }
    function group( parent, cls ) { var box = el( 'div', cls ); parent.append( box ); return box; }
    function status( wrap, text ) { wrap.textContent = text; wrap.hidden = !text; }
    function safe( value ) {
        return typeof value === 'string' && value.trim() && value.length <= 240 && !/[:#|\[\]{}<>\x00-\x1f]/.test( value );
    }
    function label( key ) { return model.slots[ model.keys.indexOf( key ) ]; }
    function remember() { try { localStorage.setItem( tourKey, 'done' ); } catch ( e ) {} }
    function showTour() { try { return !localStorage.getItem( tourKey ); } catch ( e ) { return true; } }
    function describe( f ) { return f.name + ' (' + f.server + ')'; }
    async function source() {
        var result = await api.get( { action: 'query', prop: 'revisions|info', rvslots: 'main', rvprop: 'ids|content|timestamp',
            curtimestamp: 1, titles: title, assert: 'user', assertuser: user, formatversion: 2, maxage: 0 } );
        var page = result.query.pages[ 0 ], rev = page.revisions && page.revisions[ 0 ];
        if ( page.ns !== 2 || page.title !== title || page.redirect || page.invalid ||
            !page.missing && ( page.contentmodel !== 'wikitext' || !rev || !rev.revid || !rev.slots.main || rev.texthidden ) ) {
            throw Error( 'Could not safely read your User page.' );
        }
        if ( owner && Number( mw.config.get( 'wgRevisionId' ) || 0 ) !== ( rev ? rev.revid : 0 ) ) {
            throw Error( 'Your page changed. Reload to see the latest character sheet.' );
        }
        var text = rev ? rev.slots.main.content : '';
        return { text: text, rows: model.parse( text ), start: result.curtimestamp, revision: rev && rev.revid };
    }
    async function write( page, row, changes ) {
        var next = await model.patch( page.text, row, changes );
        if ( next === page.text ) { throw Error( 'No changes to save.' ); }
        if ( model.parse( next ).length !== page.rows.length + ( row ? 0 : 1 ) ) { throw Error( 'Review this page in the source editor.' ); }
        var request = { action: 'edit', title: title, text: next, formatversion: 2, assert: 'user', assertuser: user,
            summary: row ? 'Update my character sheet' : 'Add a character sheet', watchlist: 'nochange', starttimestamp: page.start };
        // Use baserevid alone so even another edit by the same account conflicts.
        if ( page.revision ) { request.baserevid = page.revision; request.nocreate = 1; }
        else { request.createonly = 1; }
        var response = await api.postWithToken( 'csrf', request );
        if ( !response.edit || response.edit.result !== 'Success' ) { throw Error( 'Could not confirm this change. Check your User page.' ); }
    }
    // The suggestions list is capped. Fetch the matching cards in a single request.
    async function records( titles ) {
        var valid = Array.from( new Set( titles.filter( safe ) ) ).slice( 0, 24 );
        var need = valid.filter( function ( t ) { return !metadata.has( model.clean( t ) ); } );
        if ( need.length ) {
            var data = await api.post( { action: 'eqlcharactereffects', basegear: 1, titles: need.join( '|' ), formatversion: 2 } );
            if ( metadata.size > 180 ) { metadata.clear(); }
            data.eqlcharactereffects.items.forEach( function ( card ) {
                if ( safe( card.title ) && card.base && Array.isArray( card.base.slots ) && Array.isArray( card.base.classes ) ) {
                    metadata.set( model.clean( card.title ), card );
                }
            } );
        }
        return valid.map( function ( t ) { return metadata.get( model.clean( t ) ); } ).filter( Boolean );
    }
    function search( parent, hint, accept, choose ) {
        var q = input( '', 100 ), result = el( 'div', 'ec-results' ), timer, serial = 0;
        q.type = 'search'; q.placeholder = hint; q.setAttribute( 'aria-label', hint ); result.hidden = true;
        result.setAttribute( 'aria-live', 'polite' );
        function reset() { serial++; clearTimeout( timer ); result.replaceChildren(); result.hidden = true; }
        q.addEventListener( 'input', function () {
            reset();
            var value = q.value.trim(), stamp = serial;
            if ( value.length < 2 || !safe( value ) ) { return; }
            timer = setTimeout( async function () {
                if ( !q.isConnected ) { return; }
                status( result, 'Searching…' );
                try {
                    var data = await api.get( { action: 'opensearch', search: value, namespace: 0, limit: 14, redirects: 'resolve' } );
                    if ( stamp !== serial || !q.isConnected ) { return; }
                    var rows = ( await records( data[ 1 ] ) ).filter( accept ).slice( 0, 7 );
                    if ( stamp !== serial || !q.isConnected ) { return; }
                    result.replaceChildren();
                    if ( !rows.length ) { status( result, 'No compatible items found. Try a longer name.' ); }
                    rows.forEach( function ( r ) {
                        result.append( button( r.title, function () { reset(); choose( r ); }, 'ec-result' ) );
                    } );
                } catch ( e ) { if ( stamp === serial ) { status( result, 'Search unavailable. Try again.' ); } }
            }, 240 );
        } );
        q.addEventListener( 'keydown', function ( e ) {
            if ( e.key === 'Escape' && !result.hidden ) { e.preventDefault(); reset(); }
            if ( ( e.key === 'ArrowDown' || e.key === 'Enter' ) && result.querySelector( 'button' ) ) {
                e.preventDefault(); result.querySelector( 'button' ).focus();
            }
        } );
        parent.append( q, result );
        return q;
    }
    function itemStats( card, rank ) {
        var values = engine.scaleItemStats( card.base.stats || {}, rank.full, { fraction: rank.fraction, slots: card.base.slots } );
        return Object.keys( values ).filter( function ( k ) { return values[ k ] !== 0; } ).map( function ( key ) {
            var text = key === 'SV_CORRUPTION' ? 'SV Void' : key.replace( /_/g, ' ' );
            return text + ' ' + Number( values[ key ].toFixed( 3 ) ) + ( [ 'ACCURACY', 'HASTE' ].includes( key ) ? '%' : '' );
        } ).join( ' · ' );
    }
    function shell( target, req ) {
        if ( current && !current.close() ) { return null; }
        var opener = document.activeElement;
        var panel = el( target ? 'section' : 'dialog', 'ec-builder' + ( target ? ' ec-inline' : '' ) );
        var bar = group( panel, 'ec-bar' ), heading = el( 'h2', 'ec-heading' );
        heading.id = 'ec-title'; panel.setAttribute( 'aria-labelledby', heading.id );
        var x = button( '×', close, 'ec-close' ); x.setAttribute( 'aria-label', 'Close editor' );
        bar.append( heading, x );
        var body = group( panel, 'ec-body' ), error = group( panel, 'ec-error' );
        error.setAttribute( 'role', 'alert' ); error.hidden = true;
        var controls = group( panel, 'ec-actions' ), loading = false;
        function close() {
            if ( loading ) { return false; }
            if ( !target && panel.open ) { panel.close(); }
            panel.remove(); if ( current && current.panel === panel ) { current = null; }
            if ( opener && opener.isConnected ) { opener.focus( { preventScroll: true } ); }
            return true;
        }
        function message( e ) {
            status( error, e instanceof Error ? e.message :
                e === 'editconflict' || e === 'articleexists' ? 'Your page changed. Reload and review the latest version.' :
                    'Could not confirm the change. Check your sign-in and reload your User page.' );
        }
        async function save( page, row, changes ) {
            if ( loading || !panel.isConnected ) { return; }
            if ( saved ) { message( Error( 'Reload your page before editing again.' ) ); return; }
            loading = true; panel.inert = true; panel.setAttribute( 'aria-busy', 'true' );
            try {
                await write( page, row, changes );
                saved = owner; remember();
                var f = row ? row.fields : changes;
                var dest = mw.util.getUrl( title ) + '#eql-character?' + new URLSearchParams( { name: f.name, server: f.server } );
                if ( owner ) {
                    history.replaceState( null, '', dest ); location.reload(); return;
                }
                body.replaceChildren(); status( error, '' ); heading.textContent = 'Character saved';
                var view = link( 'View ' + f.name, title ); view.href = dest;
                body.append( view, el( 'p', 'ec-muted', 'Your User page can hold more characters. Choose Add character there anytime.' ) );
                controls.replaceChildren( button( 'Done', close, 'ec-primary' ) );
                view.focus();
            } catch ( e ) { message( e ); }
            finally { loading = false; panel.inert = false; panel.removeAttribute( 'aria-busy' ); }
        }
        panel.addEventListener( 'cancel', function ( event ) { event.preventDefault(); close(); } );
        if ( target ) {
            target.insertBefore( panel, target.querySelector( ':scope > .eql-character-players-cta' ) );
            panel.addEventListener( 'keydown', function ( e ) { if ( e.key === 'Escape' && !e.defaultPrevented ) { close(); } } );
        } else { document.body.append( panel ); panel.showModal(); }
        current = { panel: panel, heading: heading, body: body, controls: controls, close: close, save: save, message: message,
            clear: function () { status( error, '' ); }, req: req };
        return current;
    }
    function promptTitle( ui ) {
        if ( ui.req.from === 'todo' ) { ui.heading.textContent = 'Equip Item?'; }
        else if ( ui.req.item ) { ui.heading.replaceChildren( 'Equip to ', link( 'your character', title ), '?' ); }
        else { ui.heading.textContent = 'Character builder'; }
    }
    function dismiss( ui ) { return button( ui.req.from === 'todo' ? 'Just mark done' : 'Cancel', ui.close, 'ec-subtle' ); }
    function summary( parent, name, value ) {
        var box = group( parent, 'ec-box' ); box.append( el( 'small', '', name ), value ); return box;
    }
    function createFields( body, f, isNew ) {
        var info = group( body, 'ec-block' ), pair = group( info, 'ec-grid' );
        var name = field( pair, 'Character name', input( f.name, 120 ) ), server = field( pair, 'Server', input( f.server ) );
        name.readOnly = server.readOnly = !isNew;
        var other = group( info, 'ec-grid ec-extra' );
        var level = field( other, 'Level', input( f.level === '?' ? '' : f.level, 3 ) );
        var race = field( other, 'Race', el( 'select' ) ), aa = field( other, 'AA points', input( f.aa === '?' ? '' : f.aa, 10 ) );
        level.inputMode = aa.inputMode = 'numeric';
        option( race, 'Unknown', '' );
        races.concat( f.race && !races.includes( f.race ) ? [ f.race ] : [] ).forEach( function ( v ) { option( race, v, v ); } );
        race.value = f.race || '';
        var build = group( body, 'ec-block' ), trio = group( build, 'ec-classes' ), codes = ( f.classes || '' ).split( /\s*\/\s*/ );
        var picks = [ 0, 1, 2 ].map( function ( i ) {
            var select = field( trio, 'Class ' + ( i + 1 ), el( 'select' ) );
            option( select, 'Choose…', '' );
            names.forEach( function ( n, j ) { option( select, n, model.classes[ j ] ); } );
            select.value = model.classes.includes( codes[ i ] ) ? codes[ i ] : ''; return select;
        } );
        function selected() { return picks.map( function ( s ) { return s.value; } ); }
        function lock() {
            picks.forEach( function ( select ) {
                Array.from( select.options ).forEach( function ( o ) {
                    o.disabled = !!o.value && o.value !== select.value && selected().includes( o.value );
                } );
            } );
        }
        picks.forEach( function ( p ) { p.addEventListener( 'change', lock ); } ); lock();
        function values( basic ) {
            var v = { name: name.value.trim(), server: server.value.trim(), classes: selected().join( ' / ' ) };
            model.validate( v, basic );
            if ( level.value && ( !/^\d+$/.test( level.value ) || Number( level.value ) < 1 || Number( level.value ) > 100 ) ||
                aa.value && ( !/^\d+$/.test( aa.value ) || Number( aa.value ) > 1000000000 ) ) { throw Error( 'Review the level and AA points.' ); }
            if ( !isNew ) { delete v.name; delete v.server; }
            [ [ 'level', level.value ], [ 'race', race.value ], [ 'aa', aa.value ] ].forEach( function ( pair ) {
                if ( pair[ 1 ] !== ( f[ pair[ 0 ] ] || '' ) && ( pair[ 1 ] || f[ pair[ 0 ] ] ) ) { v[ pair[ 0 ] ] = pair[ 1 ] || null; }
            } );
            return v;
        }
        return { info: info, build: build, name: name, picks: picks, selected: selected, values: values };
    }
    function gearEditor( ui, parent, fields, first, fixed, picked, known ) {
        var req = ui.req, key = fixed || model.place( req.slot, first, fields );
        var original = fields[ key + '_item' ] || '', card = first, removed = false;
        var parts = group( parent, 'ec-block' ), slotPicker, rank, augments, augChanged, tierChanged, checkClasses;
        var title = function () { return card ? card.title : ''; };
        function start() {
            original = fields[ key + '_item' ] || '';
            var same = !removed && original && model.clean( original ) === model.clean( title() );
            augments = []; augChanged = !same; tierChanged = false;
            if ( same ) {
                for ( var i = 1; i <= 8; i++ ) {
                    var savedName = fields[ key + '_augment_' + i + '_item' ];
                    if ( savedName ) {
                        augments.push( { index: i, title: savedName, card: known.find( function ( r ) { return model.clean( r.title ) === model.clean( savedName ); } ) } );
                    }
                }
            }
            var useSlider = req.item && model.clean( req.item ) === model.clean( title() ) && Number.isInteger( req.tier );
            rank = engine.normalizeRank( useSlider ? req.tier : same ? fields[ key + '_tier' ] : 0,
                useSlider ? req.fraction : same ? fields[ key + '_fraction' ] : 0 );
            tierChanged = useSlider || !same;
            draw();
        }
        function draw() {
            ui.clear(); parts.replaceChildren();
            if ( !fixed && card ) {
                slotPicker = field( parts, 'Equip in', el( 'select' ) );
                model.keys.forEach( function ( k ) {
                    if ( !k.startsWith( 'any' ) && card.base.slots.includes( k.replace( /\d/, '' ).toUpperCase() ) ) {
                        option( slotPicker, label( k ) + ' · ' + ( fields[ k + '_item' ] || 'Empty' ), k );
                    }
                } );
                slotPicker.value = key;
                slotPicker.addEventListener( 'change', function () { key = slotPicker.value; start(); } );
            }
            var compare = group( parts, 'ec-grid ec-compare' );
            summary( compare, 'Currently equipped', original && safe( original ) ? link( original, original ) : original || 'Empty' );
            summary( compare, 'After saving', card ? link( title(), title() ) : removed ? 'Empty' : 'Choose an item' );
            if ( original && card && model.clean( original ) !== model.clean( title() ) &&
                Object.keys( fields ).some( function ( k ) { return k.startsWith( key + '_augment_' ) && k.endsWith( '_item' ) && fields[ k ]; } ) ) {
                parts.append( el( 'p', 'ec-muted', 'Replacing this item also removes its Exaltations.' ) );
            }
            if ( fixed ) {
                var find = group( parts, 'ec-search' );
                search( find, 'Search ' + label( key ).toLowerCase() + ' items…',
                    function ( row ) { return model.eligible( row, picked(), key ); },
                    function ( row ) { card = row; removed = false; start(); } );
                if ( original && !removed ) {
                    parts.append( button( 'Unequip', function () { removed = true; card = null; start(); }, 'ec-subtle' ) );
                }
            }
            if ( !card ) { return; }
            var reason = el( 'p', 'ec-muted' ); parts.append( reason );
            function check() {
                var valid = model.eligible( card, picked(), key );
                status( reason, valid ? '' : 'Requires ' + card.base.classes.join( ' / ' ) + ' · ' + card.base.slots.join( ' / ' ) );
            }
            checkClasses = check; check();
            var level = group( parts, 'ec-rank' ), slider = el( 'input' ), tag = el( 'output' ), details = el( 'div', 'ec-values' );
            slider.type = 'range'; slider.min = 0; slider.max = engine.rules.maxTier; slider.step = 1;
            slider.setAttribute( 'aria-label', 'Item level' ); slider.value = rank.full;
            level.append( el( 'span', '', 'Item level' ), slider, tag ); parts.append( details );
            var fraction = el( 'input' ), progress = group( parts, 'ec-rank' ), count = el( 'output' );
            fraction.type = 'range'; fraction.min = 0; fraction.step = 1; fraction.setAttribute( 'aria-label', 'Item XP' );
            progress.append( el( 'span', '', 'Item XP' ), fraction, count ); parts.insertBefore( progress, details );
            function preview() {
                tag.textContent = '+' + rank.full; slider.setAttribute( 'aria-valuetext', tag.textContent );
                progress.hidden = !rank.full || rank.full >= engine.rules.mergeMaxTier;
                fraction.max = rank.denom - 1; fraction.value = rank.fraction; count.textContent = rank.fraction + '/' + rank.denom;
                details.textContent = itemStats( card, rank );
            }
            slider.addEventListener( 'input', function () { rank = engine.normalizeRank( slider.value, 0 ); tierChanged = true; preview(); } );
            fraction.addEventListener( 'input', function () { rank = engine.normalizeRank( slider.value, fraction.value ); tierChanged = true; preview(); } );
            preview();
            var sockets = el( 'details', 'ec-sockets' );
            var cap = Number( fields[ key + '_augment_slots' ] ), sameItem = model.clean( original ) === model.clean( title() );
            var limit = sameItem && /^[0-8]$/.test( fields[ key + '_augment_slots' ] ) ? cap : 8;
            sockets.append( el( 'summary', '', 'Exaltations' + ( augments.length ? ' · ' + augments.length : '' ) ) );
            function addSearch( box, old ) {
                var other = augments.filter( function ( a ) { return a !== old; } );
                if ( other.some( function ( a ) { return !a.card; } ) ) {
                    box.append( el( 'p', 'ec-muted', 'An existing donor has no matching item card. Remove it before changing other sockets.' ) ); return;
                }
                var q = search( box, 'Find a donor item…', function ( row ) {
                    return model.eligible( card, picked(), key, other.map( function ( a ) { return a.card; } ).concat( row ) );
                }, function ( r ) {
                    if ( old ) { old.card = r; old.title = r.title; }
                    else {
                        var index = 1;
                        while ( augments.some( function ( a ) { return a.index === index; } ) ) { index++; }
                        augments.push( { index: index, title: r.title, card: r } );
                    }
                    augChanged = true; draw(); parts.querySelector( 'details' ).open = true;
                } );
                q.focus();
            }
            augments.forEach( function ( a ) {
                var line = group( sockets, 'ec-socket' );
                line.append( el( 'strong', '', a.title ), button( 'Swap', function () { line.replaceChildren(); addSearch( line, a ); }, 'ec-subtle' ),
                    button( 'Remove', function () {
                        augments.splice( augments.indexOf( a ), 1 ); augChanged = true; draw(); parts.querySelector( 'details' ).open = true;
                    }, 'ec-subtle' ) );
            } );
            if ( augments.length < limit ) {
                var box = group( sockets, 'ec-search' );
                box.append( button( '+ Add Exaltation', function () { box.replaceChildren(); addSearch( box ); }, 'ec-subtle' ) );
            }
            sockets.append( el( 'p', 'ec-muted', 'Use the donor item. Check the socket type in game. The stat preview excludes Exaltation bonuses.' ) );
            parts.append( sockets );
        }
        function values() {
            var changes = {}, prefix = key + '_', swap = model.clean( original ) !== model.clean( title() );
            if ( !key || !card && !removed ) { throw Error( 'Select a compatible item first.' ); }
            var donors = augments.map( function ( a ) { return a.card; } ).filter( Boolean );
            if ( card && !model.eligible( card, picked(), key, donors ) ) {
                throw Error( 'Your classes, the item and its Exaltations must share a class and this slot.' );
            }
            Object.keys( fields ).forEach( function ( k ) {
                if ( !k.startsWith( prefix ) ) { return; }
                var part = k.slice( prefix.length ), match = part.match( /^augment_([1-8])_(item|tier|icon|stats|details)$/ );
                if ( swap && /^(item|stats|tier|fraction|icon|details|augment_slots)$/.test( part ) ||
                    match && augChanged && !augments.some( function ( a ) {
                        return a.index === Number( match[ 1 ] ) && a.title === fields[ prefix + 'augment_' + a.index + '_item' ];
                    } ) ) { changes[ k ] = null; }
            } );
            if ( !card ) { return changes; }
            if ( swap || tierChanged ) {
                changes[ prefix + 'item' ] = title();
                changes[ prefix + 'tier' ] = rank.full;
                changes[ prefix + 'fraction' ] = rank.fraction || null;
                if ( /^\d{1,8}$/.test( card.iconId ) ) { changes[ prefix + 'icon' ] = card.iconId; }
                changes[ prefix + 'stats' ] = itemStats( card, rank ) || null;
                if ( swap ) { changes[ prefix + 'details' ] = card.base.displayLines.join( ' · ' ) || null; }
            }
            if ( augChanged ) {
                augments.forEach( function ( a ) {
                    if ( fields[ prefix + 'augment_' + a.index + '_item' ] !== a.title ) {
                        changes[ prefix + 'augment_' + a.index + '_item' ] = a.title;
                    }
                } );
            }
            return changes;
        }
        start();
        return { values: values, refresh: function () { if ( checkClasses ) { checkClasses(); } } };
    }
    function setup( ui, page, first, guided ) {
        var body = ui.body, controls = ui.controls;
        body.replaceChildren(); controls.replaceChildren(); ui.clear();
        if ( ui.req.item ) { promptTitle( ui ); }
        else { ui.heading.textContent = page.rows.length ? 'Add character' : 'Build your first character'; }
        var top = group( body, 'ec-tour' ), path = el( 'div', 'ec-path' ), description = el( 'p', 'ec-muted' );
        top.append( path, description );
        var item = first && group( body, 'ec-intent' );
        if ( item ) { item.append( 'Equip ', link( first.title, first.title ) ); }
        var fields = createFields( body, {}, true ), review = group( body, 'ec-block' ), reviewText = group( review, 'ec-review' );
        var container = group( review, 'ec-gear' ), gear = null;
        function mount() {
            container.replaceChildren();
            if ( first ) {
                gear = gearEditor( ui, container, {}, first, null, fields.selected, [ first ] );
            }
        }
        fields.picks.forEach( function ( p ) { p.addEventListener( 'change', function () {
            if ( gear ) { gear.refresh(); }
        } ); } );
        var include = el( 'input' ), create;
        include.type = 'checkbox'; include.checked = true;
        if ( first ) {
            var choice = el( 'label', 'ec-include' );
            choice.append( include, 'Equip ' + first.title ); review.insertBefore( choice, container );
            include.addEventListener( 'change', function () {
                ui.clear(); container.hidden = !include.checked;
                create.textContent = include.checked ? 'Create & equip' : 'Create character';
            } );
        }
        review.append( el( 'p', 'ec-disclosure', 'Saving publishes this character on your User page and in the Player List. You can add more characters anytime.' ) );
        function save() {
            try {
                var changes = fields.values();
                if ( gear && include.checked ) { Object.assign( changes, gear.values() ); }
                ui.save( page, null, changes );
            } catch ( e ) { ui.message( e ); }
        }
        function step( i ) {
            ui.clear(); controls.replaceChildren(); path.replaceChildren();
            var copy = [
                'Start with your character name and server. Level, race and AA points are optional. You can add other characters later.',
                'Pick three different classes to compare gear for this build.',
                first ? 'Check the slot and item level before publishing.' : 'Once saved, select any empty slot to add gear. Use Add character for your next build.'
            ];
            [ '1  Character', '2  Classes', '3  Review' ].forEach( function ( text, n ) {
                var badge = el( 'span', '', text ); if ( n === i ) { badge.setAttribute( 'aria-current', 'step' ); } path.append( badge );
            } );
            top.hidden = !guided; description.textContent = copy[ i ];
            fields.info.hidden = guided && i !== 0; fields.build.hidden = guided && i !== 1;
            review.hidden = guided && i < 2; reviewText.hidden = !guided;
            if ( item ) { item.hidden = !review.hidden; }
            if ( !review.hidden ) {
                if ( !gear ) { mount(); }
                if ( guided ) {
                    var f = fields.values();
                    reviewText.textContent = describe( f ) + ' · ' + f.classes;
                }
            }
            if ( guided ) {
                controls.append( button( 'Skip tutorial', function () { remember(); guided = false; step( 0 ); }, 'ec-subtle' ) );
            }
            if ( guided && i ) { controls.append( button( 'Back', function () { step( i - 1 ); } ) ); }
            else { controls.append( dismiss( ui ) ); }
            if ( guided && i < 2 ) {
                controls.append( button( 'Next Page', function () {
                    try { fields.values( i === 0 ); step( i + 1 ); } catch ( e ) { ui.message( e ); }
                }, 'ec-primary' ) );
            } else {
                create = button( first && include.checked ? 'Create & equip' : 'Create character', save, 'ec-primary' );
                controls.append( create );
            }
            if ( !guided || !i ) { fields.name.focus(); }
            else if ( i === 1 ) { fields.picks[ 0 ].focus(); }
            else { reviewText.tabIndex = -1; reviewText.focus(); }
        }
        step( 0 );
    }
    function publish( ui, page, row, read, labelText ) {
        ui.body.append( el( 'p', 'ec-disclosure', 'Saves to your public User page.' ) );
        ui.controls.replaceChildren( dismiss( ui ), button( labelText || 'Save changes', function () {
            try { ui.save( page, row, read() ); } catch ( e ) { ui.message( e ); }
        }, 'ec-primary' ) );
    }
    function stat( ui, page, row ) {
        var index = ui.req.stat, key = 'total_' + model.statKeys[ index ], value = row.fields[ key ] || '';
        ui.heading.textContent = model.stats[ index ];
        var box = field( ui.body, describe( row.fields ), input( value === '?' ? '' : value, 18 ) );
        box.inputMode = 'decimal'; box.placeholder = 'Unknown';
        publish( ui, page, row, function () {
            var n = box.value.trim(), changes = {};
            if ( n && ( !/^-?\d+(\.\d+)?$/.test( n ) || Math.abs( Number( n ) ) > 1e9 ) ) {
                throw Error( 'Enter a number or leave it blank for unknown.' );
            }
            changes[ key ] = n || null; return changes;
        } );
        box.focus(); box.select();
    }
    function editor( ui, page, row, first, cards ) {
        var f = row.fields, req = ui.req, key = req.fixed, initial = first;
        if ( req.details ) {
            ui.heading.textContent = 'Edit character';
            var fields = createFields( ui.body, f, false );
            publish( ui, page, row, function () { return fields.values(); } ); return;
        }
        if ( Number.isInteger( req.stat ) ) { stat( ui, page, row ); return; }
        if ( key ) {
            ui.heading.textContent = label( key );
            initial = cards.find( function ( c ) { return model.clean( c.title ) === model.clean( f[ key + '_item' ] ); } );
        } else {
            promptTitle( ui );
            var picker = field( ui.body, 'Character', el( 'select' ) );
            page.rows.forEach( function ( r, i ) { option( picker, describe( r.fields ), String( i ) ); } );
            option( picker, '+ Add character', 'new' ); picker.value = page.rows.indexOf( row );
            picker.addEventListener( 'change', function () {
                ui.body.replaceChildren(); ui.controls.replaceChildren(); ui.clear();
                if ( picker.value === 'new' ) { setup( ui, page, first, false ); }
                else { editor( ui, page, page.rows[ picker.value ], first, cards ); }
            } );
        }
        var gear = gearEditor( ui, ui.body, f, initial, key, function () { return ( f.classes || '' ).split( /\s*\/\s*/ ); }, cards );
        publish( ui, page, row, gear.values, key ? 'Save equipment' : 'Equip item' );
    }
    function ownSheets() {
        return Array.from( document.querySelectorAll( '#mw-content-text .eql-character-sheet-v1:not([data-eql-player-preview="1"])' ) );
    }
    function expand( sheet ) {
        var toggle = sheet.querySelector( '.eql-character-disclosure' );
        if ( toggle && toggle.getAttribute( 'aria-expanded' ) === 'false' ) { toggle.click(); }
    }
    function bind() {
        var root = document.getElementById( 'mw-content-text' );
        if ( !root || bound ) { return; }
        bound = true;
        var list = ownSheets(), toolbar = el( 'div', 'ec-toolbar' );
        if ( !list.length ) {
            var intro = group( toolbar, 'ec-intro' );
            intro.append( el( 'strong', '', 'Your first character' ), el( 'span', '', 'Choose three classes, equip gear and compare upgrades.' ) );
        }
        toolbar.append( button( list.length ? '+ Add character' : 'Create character', function () { open( { create: true } ); }, 'ec-primary' ),
            button( 'Walkthrough', function () { open( { create: true, guided: true } ); }, 'ec-subtle' ) );
        if ( list.length ) { list[ 0 ].before( toolbar ); } else { root.prepend( toolbar ); }
        list.forEach( function ( sheet ) {
            var heading = sheet.querySelector( '.eql-character-disclosure strong, .eql-character-heading strong' );
            var equipment = sheet.querySelector( '.eql-character-equipment' ), totals = sheet.querySelector( '.eql-character-totals' );
            if ( !heading || !equipment || !totals ) { return; }
            var identity = heading.textContent.trim();
            function edit( data ) { open( Object.assign( { identity: identity, target: equipment }, data ) ); }
            var info = button( 'Edit character', function () { edit( { details: true } ); }, 'ec-edit' );
            totals.prepend( info );
            totals.querySelectorAll( 'dl > div' ).forEach( function ( cell ) {
                var dt = cell.querySelector( 'dt' ), dd = cell.querySelector( 'dd' );
                var index = dt ? model.stats.indexOf( dt.textContent.trim() ) : -1;
                if ( !dd || index < 0 ) { return; }
                var b = button( dd.textContent, function () { edit( { stat: index } ); }, 'ec-number' );
                b.setAttribute( 'aria-label', 'Edit ' + model.stats[ index ] + ', ' + dd.textContent );
                dd.replaceChildren( b );
            } );
            equipment.classList.add( 'ec-equipped' );
            equipment.querySelectorAll( '.eql-character-slot' ).forEach( function ( slot ) {
                var text = slot.querySelector( '.eql-character-slot-label' );
                var key = text && model.keys[ model.slots.indexOf( text.textContent.trim() ) ];
                if ( !key ) { return; }
                var empty = slot.querySelector( '.eql-character-empty' );
                if ( empty ) {
                    var add = button( '+', function () { edit( { fixed: key } ); }, 'eql-character-empty ec-empty' );
                    add.setAttribute( 'aria-label', 'Add ' + label( key ) + ' item' ); empty.replaceWith( add );
                } else {
                    var icon = slot.querySelector( '.eql-character-item-icon a' );
                    if ( icon ) {
                        icon.title = 'Change ' + label( key ).toLowerCase();
                        icon.setAttribute( 'aria-label', icon.title + ' · ' + ( slot.querySelector( '.eql-character-item-name' ) || icon ).textContent );
                    }
                    slot.addEventListener( 'click', function ( e ) {
                        if ( e.defaultPrevented || e.button || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey || e.target.closest( '.eql-character-inspect-v1' ) ) { return; }
                        e.preventDefault(); edit( { fixed: key } );
                    } );
                }
            } );
        } );
    }
    async function open( req ) {
        if ( owner ) { bind(); }
        if ( req.from === 'profile' || req.target && !owner ) { return; }
        if ( req.from === 'link' && owner && !req.item && !req.create ) {
            var sheet = ownSheets().find( function ( node ) {
                var name = node.querySelector( '.eql-character-disclosure strong, .eql-character-heading strong' );
                return name && model.clean( name.textContent ) === model.clean( describe( req ) );
            } );
            if ( sheet ) {
                expand( sheet ); req.identity = describe( req ); req.target = sheet.querySelector( '.eql-character-equipment' );
                req.fixed = model.place( req.slot, null, {} );
                if ( !req.fixed ) { sheet.scrollIntoView( { block: 'start' } ); return; }
            } else if ( ownSheets().length ) {
                mw.notify( 'Choose your character on this page.' ); return;
            } else { req.create = true; }
        }
        var ui = shell( req.target, req );
        if ( !ui ) { return; }
        promptTitle( ui );
        if ( !user ) {
            var back = new URLSearchParams( { item: req.item || '', slot: req.slot || '', tier: req.tier || 0, fraction: req.fraction || 0 } );
            ui.heading.textContent = req.from === 'todo' ? 'Equip Item?' : 'Equip to your character?';
            ui.body.append( el( 'strong', '', req.item ), el( 'p', 'ec-muted', 'Sign in to create a character and compare your gear. You can add more characters later.' ) );
            var login = el( 'a', 'ec-btn ec-primary', 'Sign in to equip' );
            login.href = mw.util.getUrl( 'Special:UserLogin', { returnto: 'Special:MyPage#eql-character?' + back } );
            ui.controls.append( dismiss( ui ), login ); return;
        }
        ui.body.append( el( 'div', 'ec-muted', 'Reading your character sheet…' ) );
        try {
            if ( req.item && !safe( req.item ) ) { throw Error( 'Choose an item from its wiki page.' ); }
            var pair = await Promise.all( [ source(), req.item ? records( [ req.item ] ) : [] ] );
            if ( ui !== current ) { return; }
            var page = pair[ 0 ], first = pair[ 1 ][ 0 ], cards = pair[ 1 ];
            if ( req.item && ( !first || !model.place( req.slot, first, {} ) ) ) {
                throw Error( 'No supported equipment card for this item. Check its slot on the item page.' );
            }
            var row = page.rows.find( function ( r ) {
                return req.identity ? model.clean( describe( r.fields ) ) === model.clean( req.identity ) :
                    model.clean( r.fields.name ) === model.clean( req.name ) && ( !req.server || model.clean( req.server ) === model.clean( r.fields.server ) );
            } );
            if ( req.identity && !row || req.server && !row && page.rows.length ) { throw Error( 'Could not match the selected character. Reload your User page.' ); }
            row = row || page.rows[ 0 ];
            if ( req.fixed && row ) {
                var cardNames = [ row.fields[ req.fixed + '_item' ] ];
                for ( var i = 1; i <= 8; i++ ) { cardNames.push( row.fields[ req.fixed + '_augment_' + i + '_item' ] ); }
                cards = await records( cardNames );
                if ( ui !== current ) { return; }
            }
            ui.body.replaceChildren();
            if ( req.create || !row ) { setup( ui, page, first, req.guided || !page.rows.length && showTour() ); }
            else { editor( ui, page, row, first, cards ); }
            if ( req.target ) {
                ui.panel.scrollIntoView( { block: 'nearest' } );
                if ( req.fixed ) { ui.panel.querySelector( 'input[type=search]' ).focus( { preventScroll: true } ); }
            }
        } catch ( error ) {
            ui.body.replaceChildren(); ui.message( error );
            ui.controls.replaceChildren( dismiss( ui ), button( 'Retry', function () { open( req ); } ) );
        }
    }
    window.eqlCharacterEditor = { open: open };
}( mediaWiki, eqlCharacterModel ) );

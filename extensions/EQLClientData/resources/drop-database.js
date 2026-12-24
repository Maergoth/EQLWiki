/* Read-only observed-loot enrichment. Authored item labels and article source stay intact. */
( function () {
    'use strict';

    var mounted = new WeakSet(), requests = Object.create( null );
    var resolvedLinks = new WeakSet();
    var spellLevels = typeof require === 'function' ? require( './spell-loot-levels.json' ) : {};
    var spellKeys;
    var scrolls = new WeakMap();
    var spellNotes = new WeakSet();
    var ROOTS = '.eql-mobpage';
    var LOOT_PANELS = '.eql-mobpage-hero-loot, .eql-mobpage-loot, .eql-mobpage-common-loot';
    const POOL_PAGE_SIZE = 500;
    const MIN_NPC_PERCENTAGE_REPORTS = 10;
    var RATE_EXCLUSIONS = '.eql-drop-generated, .eql-recorded-loot-item, .hb, .itemtopbg, .itembg, .itembotbg, .itemdata, .ils-slider-container, .ils-stat';

    function text( value ) { return typeof value === 'string' ? value.slice( 0, 230 ) : ''; }
    function titleKey( value ) {
        value = text( value ).replace( /_/g, ' ' ).trim();
        return value ? value.charAt( 0 ).toUpperCase() + value.slice( 1 ) : '';
    }
    function element( tag, className, value ) {
        var node = document.createElement( tag );
        if ( className ) { node.className = className; }
        if ( value !== undefined ) { node.textContent = value; }
        return node;
    }
    function cleanTitle( value ) {
        value = text( value );
        return value && !/[\[\]{}<>|#~:]/.test( value ) && !/^\./.test( value ) ? value : '';
    }
    // A scroll's literal "Spell: " is part of its item name. Keep it distinct
    // from the effect and keep generic namespace and generated URL checks strict.
    function itemKey( value ) {
        var key = titleKey( value );
        if ( /^spell: /i.test( key ) ) {
            if ( !spellLevels[ key ] ) {
                spellKeys = spellKeys || new Map( Object.keys( spellLevels ).map( name => [ name.toLowerCase(), name ] ) );
                key = spellKeys.get( key.toLowerCase() ) || 'Spell: ' + key.slice( 7 );
            }
            // Only known scrolls can contain a second colon, e.g. Vocarate: Air.
            if ( spellLevels[ key ] ) {
                var page = spellLevels[ key ].wikiTitle;
                var canonical = 'Spell: ' + page.replace( /^Spell:\s*/, '' );
                return spellLevels[ canonical ] && spellLevels[ canonical ].wikiTitle === page ? canonical : key;
            }
            var name = cleanTitle( key.slice( 7 ).trim() );
            return name ? 'Spell: ' + name : '';
        }
        // Some ordinary items have a subtitle. Keep actual namespaces and URL schemes out.
        if ( key.includes( ':' ) ) {
            if ( !/^[^:]+: [^:]+$/.test( key ) || !cleanTitle( key.replace( ':', '' ) ) ) { return ''; }
            var parsed = mw.Title.newFromText( key );
            return parsed && parsed.getNamespaceId() === 0 ? key : '';
        }
        return cleanTitle( key );
    }
    function matchKey( value ) { return itemKey( value ).toLowerCase(); }
    function wikiUrl( title, missing ) {
        try {
            var login = missing && mw.config.get( 'wgUserName' ) === null;
            var params = missing ? { action: 'edit', redlink: 1 } : undefined;
            if ( login ) {
                // A native redlink redirects anonymous readers to a missing-page 404.
                params = { returnto: title, returntoquery: 'action=edit&redlink=1' };
            }
            var url = new URL( mw.util.getUrl( login ? 'Special:UserLogin' : title, params ), window.location.href );
            return url.origin === window.location.origin && /^https?:$/.test( url.protocol ) ? url.href : '';
        } catch ( error ) { return ''; }
    }
    function scrollKey( value ) {
        var key = itemKey( value );
        return key.startsWith( 'Spell: ' ) ? key : '';
    }
    function setItemLink( anchor, title, missing ) {
        var href = wikiUrl( title, missing );
        if ( !href ) { return false; }
        anchor.href = href;
        resolvedLinks.add( anchor );
        anchor.classList.toggle( 'new', missing );
        anchor.dataset.dropTitle = title;
        var create = mw.config.get( 'wgUserName' ) === null ? 'Sign in to create ' : 'Create page for ';
        anchor.title = missing ? create + title : title;
        if ( missing ) { anchor.setAttribute( 'aria-label', anchor.title ); }
        else { anchor.removeAttribute( 'aria-label' ); }
        return true;
    }
    function link( row, scroll ) {
        var title = itemKey( row.itemTitle || row.item ), label = text( row.item ) || title;
        if ( scroll && spellLevels[ scroll ] ) {
            var page = spellLevels[ scroll ].wikiTitle, url = wikiUrl( page );
            if ( url ) {
                var spellLink = element( 'a', '', label );
                spellLink.href = url;spellLink.title = page;
                return spellLink;
            }
        }
        var missing = row.itemPageExists === false || ( row.itemPageExists === undefined && !row.itemTitle );
        var node = element( 'a', '', label );
        if ( !title || row.itemPageExists === null || !setItemLink( node, title, missing ) ) {
            return element( 'span', '', label );
        }
        if ( missing ) { return node; }
        var hover = element( 'span', 'ih' );hover.appendChild( node );return hover;
    }
    function validRow( row ) {
        return row && typeof row === 'object' &&
            Number.isSafeInteger( row.reports ) && row.reports >= 1 &&
            Number.isSafeInteger( row.totalReports ) && row.totalReports >= row.reports &&
            ( text( row.item ) || cleanTitle( row.itemTitle ) );
    }
    function badge( row ) {
        var percent = ( row.reports / row.totalReports * 100 ).toFixed( 1 ).replace( /\.0$/, '' );
        var node = element( 'span', 'eql-drop-generated eql-drop-observed',
            ' (' + percent + '%)' );
        node.title = percent + '% share of reported loot; reported ' + row.reports + ' times out of ' + row.totalReports +
            ' recorded loot events for this NPC. This is not a drop chance per kill.';
        node.setAttribute( 'aria-label', node.title );
        node.tabIndex = 0;
        return node;
    }
    function manualLists( root ) {
        return root.querySelectorAll( '.eql-drop-manual, .eql-mobpage-hero-loot ul, .eql-mobpage-loot ul, .eql-mobpage-common-loot ul' );
    }
    function percentageText( value ) { return /\d+(?:\.\d+)?\s*%/.test( value ); }
    function annotationText( node, anchor, owner ) {
        if ( node === anchor || node.nodeType === 1 && node.matches( RATE_EXCLUSIONS ) ) { return ' '; }
        // A rate-only sub-bullet belongs to this item; a nested item owns its own annotations.
        if ( node.nodeType === 1 && node.tagName === 'LI' && node !== owner &&
            hasItemIdentity( node ) ) { return ' '; }
        if ( node.nodeType === 3 ) { return node.textContent; }
        return Array.prototype.map.call( node.childNodes, function ( child ) { return annotationText( child, anchor, owner ); } ).join( '' );
    }
    function plainItem( value ) {
        var label = value.trim(), suffix;
        while ( ( suffix = /\s*\(([^()]*)\)$/.exec( label ) ) &&
            ( /^(?:common|uncommon|rare|(?:very|ultra)[ -]rare|unique|always)$/i.test( suffix[ 1 ] ) || percentageText( suffix[ 1 ] ) ) ) {
            label = label.slice( 0, suffix.index ).trim();
        }
        var title = label.replace( /[ \t]+/g, ' ' );
        if ( scrollKey( title ) && spellLevels[ scrollKey( title ) ] ) {
            return { label: label, title: title, start: value.indexOf( label ) };
        }
        // Allow a multi-word main-space title with a subtitle, without treating "Note: ..." as loot.
        var literal = /^[^:]+ [^:]+: [^:]+$/.test( title ) && itemKey( title ) ? title.replace( ':', '' ) : title;
        // One whole literal title, never a partial match inside prose, URLs, markup or arbitrary notes.
        if ( !title || title.length > 230 || !/^(?:[Ss]pell: )?[\p{L}\p{N}][\p{L}\p{N}\p{M} '`’".,+&-]*$/u.test( literal ) ||
            /[.!?;]$/.test( title ) || /^(?:none|unknown|n\/a)$/i.test( title ) ||
            /^(?:(?:always|usually|often|sometimes|rarely|commonly|only|also)\s+drops?\b|(?:may|can|will)\s+drop\b|drops\s+(?!of\b)|drop\s+from\b|(?:common|rare|known|unique)\s+loot\b|(?:some|several|various|all|any)\s+(?:items?|drops?|loot|mobs?|monsters?|creatures?|humanoids?)\b|low[ -]level\s+(?:mobs?|monsters?|creatures?|humanoids?)\b|(?:see|notes?)\s+(?:also|below|above|that|the)\b|\d+\s+(?:pieces?|items?|copies?)\b)/i.test( title ) ) { return null; }
        return { label: label, title: title, start: value.indexOf( label ) };
    }
    function plainMarkup( node ) {
        return Array.prototype.every.call( node.childNodes, function ( child ) {
            return child.nodeType === 3 || child.nodeType === 8 || child.nodeType === 1 &&
                child.tagName === 'SPAN' && !child.matches( RATE_EXCLUSIONS ) && plainMarkup( child );
        } );
    }
    function beforeLink( li, anchor ) {
        var before = document.createRange();before.selectNodeContents( li );before.setEndBefore( anchor );
        return before.cloneContents().textContent.trim();
    }
    function primaryAnchor( li ) {
        return Array.prototype.find.call( li.querySelectorAll( 'a[href]' ), function ( candidate ) {
            if ( candidate.closest( 'li' ) !== li || candidate.closest( '.eql-drop-generated, .hb, .itemtopbg, .itembg, .itembotbg, .itemdata, .ils-slider-container, .ils-stat' ) || !anchorTitle( candidate ) ) { return false; }
            var prefix = beforeLink( li, candidate );
            return !prefix || prefix === 'Spell:';
        } );
    }
    function hasItemIdentity( li ) {
        return Boolean( primaryAnchor( li ) || !li.querySelector( 'a' ) && plainMarkup( li ) && plainItem( li.textContent ) );
    }
    function normalizePlainBlocks( root ) {
        Array.prototype.forEach.call( root.querySelectorAll( LOOT_PANELS ), function ( panel ) {
            Array.prototype.forEach.call( Array.prototype.slice.call( panel.childNodes ), function ( block ) {
                if ( block.nodeType !== 3 && !( block.nodeType === 1 && block.tagName === 'P' ) ) { return; }
                var lines = [ [] ], safe = true, nodes = block.nodeType === 3 ? [ block ] : block.childNodes;
                Array.prototype.forEach.call( nodes, function ( node ) {
                    if ( node.nodeType === 3 ) {
                        node.textContent.split( /\r?\n/ ).forEach( function ( part, index ) {
                            if ( index ) { lines.push( [] ); }lines[ lines.length - 1 ].push( part );
                        } );
                    } else if ( node.nodeType === 1 && node.tagName === 'BR' ) { lines.push( [] ); }
                    else if ( node.nodeType === 1 && ( node.tagName === 'A' || node.tagName === 'SPAN' &&
                        !node.matches( RATE_EXCLUSIONS ) && plainMarkup( node ) ) && !/[\r\n]/.test( node.textContent ) ) {
                        lines[ lines.length - 1 ].push( node );
                    } else { safe = false; }
                } );
                if ( !safe ) { return; }
                lines = lines.filter( function ( parts ) { return parts.some( function ( part ) { return ( typeof part === 'string' ? part : part.textContent ).trim(); } ); } );
                if ( !lines.length || !lines.every( function ( parts ) {
                    var test = element( 'li' );parts.forEach( function ( part ) { test.appendChild( typeof part === 'string' ? document.createTextNode( part ) : part.cloneNode( true ) ); } );
                    return Boolean( primaryAnchor( test ) || !test.querySelector( 'a' ) && plainMarkup( test ) && plainItem( test.textContent ) );
                } ) ) { return; }
                var list = element( 'ul', 'eql-drop-manual-list' );
                lines.forEach( function ( parts ) {
                    var li = element( 'li' );parts.forEach( function ( part ) { li.appendChild( typeof part === 'string' ? document.createTextNode( part ) : part ); } );list.appendChild( li );
                } );
                block.replaceWith( list );
            } );
        } );
    }
    function manualEntry( li ) {
        var anchor = primaryAnchor( li ), title = anchor && anchorTitle( anchor );
        // A scroll may link to the effect, with its "Spell: " inside or outside the link.
        if ( title && !scrollKey( title ) ) {
            title = scrollKey( anchor.textContent ) ||
                ( beforeLink( li, anchor ) === 'Spell:' && scrollKey( 'Spell: ' + title ) ) || title;
        }
        if ( !title ) {
            var previous = li.querySelector( '.eql-drop-manual-name' );
            if ( previous ) { anchor = previous;title = itemKey( previous.dataset.dropTitle ); }
            else {
                if ( li.querySelector( 'a' ) || !plainMarkup( li ) ) { return null; }
                var parsed = plainItem( li.textContent );if ( !parsed ) { return null; }
                var walker = document.createTreeWalker( li, 4 ), offset = 0, range = document.createRange(), node, start = false;
                while ( ( node = walker.nextNode() ) ) {
                    var end = offset + node.textContent.length;
                    if ( !start && parsed.start < end ) { range.setStart( node, parsed.start - offset );start = true; }
                    if ( start && parsed.start + parsed.label.length <= end ) { range.setEnd( node, parsed.start + parsed.label.length - offset );break; }
                    offset = end;
                }
                var href = wikiUrl( parsed.title );anchor = element( href ? 'a' : 'span', 'eql-drop-manual-name' );
                if ( href ) { anchor.href = href;anchor.title = parsed.title; }anchor.dataset.dropTitle = parsed.title;
                anchor.appendChild( range.extractContents() );range.insertNode( anchor );title = parsed.title;
            }
        }
        if ( !title ) { return null; }
        li.classList.add( 'eql-drop-clean-item' );
        var recorded = li.classList.contains( 'eql-recorded-loot-item' );
        var manualRate = !recorded && percentageText( annotationText( li, anchor, li ) );
        Array.prototype.forEach.call( li.querySelectorAll( '.ddb' ), function ( node ) {
            var owner = node.closest( 'li' );
            while ( owner && owner !== li && !hasItemIdentity( owner ) ) { owner = owner.parentElement.closest( 'li' ); }
            node.classList.toggle( 'eql-drop-manual-content', !recorded && owner === li &&
                !node.parentElement.closest( RATE_EXCLUSIONS ) && ( node.contains( anchor ) || anchor.contains( node ) ||
                    percentageText( annotationText( node, anchor, li ) ) ) );
        } );
        Array.prototype.forEach.call( li.querySelectorAll( '.itemtopbg, .itembg, .itembotbg, .ils-slider-container' ), function ( node ) {
            node.classList.toggle( 'eql-drop-inline-stat', !node.closest( '.hb' ) &&
                Boolean( node.closest( '.ddb.eql-drop-manual-content' ) ) );
        } );
        return { li: li, anchor: anchor, key: titleKey( title ), recorded: recorded, manualRate: manualRate };
    }
    function moteName( value ) {
        // Potential also covers Fragments and Void-Touched Potential.
        return /^motes?(?: of\b|$)|\bpotential\b/i.test( titleKey( value ).replace( /\s+/g, ' ' ) );
    }
    function moteRow( row ) { return moteName( row.itemTitle ) || moteName( row.item ); }
    function baseName( value ) {
        var name = titleKey( value );
        return name.replace( / *\+\d+(?: *\(Exaltation\))?$/i, '' ) || name;
    }
    function rankedName( value ) { return baseName( value ) !== titleKey( value ); }
    function observedKey( row ) {
        return titleKey( rankedName( row.item ) ? row.item : row.itemTitle || row.item );
    }
    // Older cached pools may split cases or ranks. Count each exact row once before
    // folding it so overlapping pages never inflate the observed percentage.
    function poolVariants( rows ) {
        var pooled = new Map(), seen = new Set();
        rows.forEach( function ( row ) {
            var key = observedKey( row );
            if ( seen.has( key ) ) { return; }
            seen.add( key );
            var base = baseName( row.itemTitle || row.item ), identity = base.toLowerCase(), current = pooled.get( identity );
            if ( !current ) {
                current = Object.assign( {}, row, {
                    item: rankedName( row.itemTitle ) ? base : baseName( row.item ) || base,
                    itemTitle: row.itemTitle ? base : null
                } );
                pooled.set( identity, current );
            } else if ( current.totalReports === row.totalReports && current.reports + row.reports <= row.totalReports ) {
                current.reports += row.reports;
                if ( row.itemTitle && ( !current.itemTitle || row.itemPageExists === true && current.itemPageExists !== true ) ) {
                    current.itemTitle = base;
                    current.itemPageExists = row.itemPageExists;
                }
                current.lootSet = current.lootSet || row.lootSet;
            }
        } );
        return Array.from( pooled.values() );
    }
    function singleItem( entry ) {
        return !Array.from( entry.li.querySelectorAll( 'li, a[href]' ) ).some( function ( node ) {
            return node !== entry.anchor && !node.closest( RATE_EXCLUSIONS );
        } );
    }
    function hiddenLootEntry( entry ) {
        // A quest and an NPC share the word Potential. Leave mixed lists and
        // references to those pages intact when filtering individual loot rows.
        if ( entry.key === 'Potential of the Void' || entry.key === 'Constructed Potential' ) { return false; }
        return ( moteName( entry.key ) || rankedName( entry.key ) ) && singleItem( entry );
    }
    function entryPriority( entry ) {
        return ( entry.manualRate ? 4 : 0 ) + ( entry.anchor.classList.contains( 'new' ) ? 0 : 2 ) +
            ( entry.li.querySelector( '.hb' ) ? 1 : 0 );
    }
    function manualItems( root ) {
        normalizePlainBlocks( root );
        var items = Object.create( null ), recorded = [];
        Array.prototype.forEach.call( manualLists( root ), function ( list ) {
            if ( list.closest( '.hb, .itembg, .itemtopbg, .itembotbg' ) ) { return; }
            Array.prototype.forEach.call( list.children, function ( li ) {
                if ( li.tagName !== 'LI' || li.matches( '.eql-drop-generated, .eql-spell-loot-group' ) ) { return; }
                // A general rarity note is not an item called "Spells".
                if ( /^Spells\b/i.test( li.textContent.trim() ) && plainMarkup( li ) &&
                    /^Spells$/i.test( plainItem( li.textContent )?.title ) ) {
                    spellNotes.add( li );return;
                }
                var entry = manualEntry( li );if ( !entry ) { return; }
                if ( scrollKey( entry.key ) ) { scrolls.set( li, entry.key ); }
                if ( li.classList.toggle( 'eql-drop-suppressed-item', hiddenLootEntry( entry ) ) ) { return; }
                if ( entry.recorded ) { recorded.push( entry );return; }
                if ( entry.anchor.matches( 'a.new' ) && !resolvedLinks.has( entry.anchor ) && !scrollKey( entry.key ) ) {
                    setItemLink( entry.anchor, entry.key, true );
                }
                var key = matchKey( entry.key );
                if ( !key ) { return; }
                var existing = items[ key ] || [];
                // Prefer a hand-entered rate, then an existing page and the original hover.
                // Never hide another item or nested notes along with a duplicate name.
                var other = existing.find( candidate => candidate.li.parentElement === list );
                if ( other && singleItem( other ) && singleItem( entry ) ) {
                    var duplicate = entryPriority( other ) >= entryPriority( entry ) ? entry : other;
                    duplicate.li.classList.add( 'eql-drop-suppressed-item' );
                    if ( duplicate === entry ) { return; }
                    existing.splice( existing.indexOf( other ), 1 );
                }
                existing.push( entry );items[ key ] = existing;
            } );
        } );
        recorded.forEach( function ( entry ) {
            var key = matchKey( entry.key );
            var suppressed = Boolean( items[ key ] );
            entry.li.classList.toggle( 'eql-drop-suppressed-item', suppressed );
            if ( !suppressed && key ) { items[ key ] = [ entry ]; }
        } );
        return items;
    }
    // Use verified aliases only for matching existing entries. The two robe
    // spellings remain separate pending confirmation of their item identity.
    const exactNames = new Set( [ 'mana robe', 'manna robe' ] );
    function manualNames( row ) {
        var canonical = matchKey( row.itemTitle || row.item ), names = new Set();
        if ( !canonical ) { return names; }
        names.add( canonical );
        if ( exactNames.has( canonical ) ) { return names; }
        var candidates = Array.isArray( row.itemAliases ) ? [ row.item ].concat( row.itemAliases ) : [ row.item ];
        candidates.forEach( function ( value ) {
            var key = matchKey( value );
            if ( key && !exactNames.has( key ) ) { names.add( key ); }
        } );
        return names;
    }
    function manualAliases( rows ) {
        var aliases = Object.create( null );
        rows.forEach( function ( row ) {
            var canonical = matchKey( row.itemTitle || row.item );
            manualNames( row ).forEach( function ( name ) {
                aliases[ name ] = aliases[ name ] === undefined || aliases[ name ] === canonical ? canonical : false;
            } );
        } );return aliases;
    }
    function manualTarget( row, manual, aliases ) {
        var canonical = matchKey( row.itemTitle || row.item ), entries = [];
        manualNames( row ).forEach( function ( name ) {
            if ( name === canonical || aliases[ name ] === canonical ) { entries = entries.concat( manual[ name ] || [] ); }
        } );
        var authored = entries.filter( function ( entry ) { return !entry.recorded; } );
        if ( authored.length ) {
            entries.forEach( function ( entry ) { if ( entry.recorded ) { entry.li.classList.add( 'eql-drop-suppressed-item' ); } } );return authored;
        }
        return entries.filter( function ( entry ) { return !entry.li.classList.contains( 'eql-drop-suppressed-item' ); } );
    }
    function linkedItem( value ) {
        var title = titleKey( value ), spell = spellLevels[ 'Spell: ' + title ];
        return spell && spell.wikiTitle === title ? title : itemKey( title );
    }
    function anchorTitle( anchor ) {
        if ( anchor.classList.contains( 'new' ) && anchor.dataset.dropTitle ) { return itemKey( anchor.dataset.dropTitle ); }
        try {
            var url = new URL( anchor.getAttribute( 'href' ), window.location.href );
            if ( url.origin !== window.location.origin || !/^https?:$/.test( url.protocol ) ) { return ''; }
            if ( url.searchParams.has( 'title' ) ) { return linkedItem( url.searchParams.get( 'title' ) ); }
            var parts = ( mw.config.get( 'wgArticlePath' ) || '/$1' ).split( '$1' );
            if ( parts.length === 2 && url.pathname.indexOf( parts[ 0 ] ) === 0 &&
                ( !parts[ 1 ] || url.pathname.slice( -parts[ 1 ].length ) === parts[ 1 ] ) ) {
                return linkedItem( decodeURIComponent( url.pathname.slice( parts[ 0 ].length,
                    parts[ 1 ] ? -parts[ 1 ].length : undefined ) ) );
            }
        } catch ( error ) { /* Invalid links cannot establish an item identity. */ }
        return '';
    }
    function npcTitle( root ) {
        return titleKey( root.dataset.dropNpc || mw.config.get( 'wgPageName' ) );
    }
    function raidCard( root, article ) {
        var instance = root.dataset.dropInstance;
        if ( instance === 'raid' || instance === 'normal' ) { return instance === 'raid'; }
        var heading = Array.prototype.slice.call( article.querySelectorAll( 'h2' ) ).reverse().find( function ( candidate ) {
            return !candidate.closest( ROOTS ) && ( candidate.compareDocumentPosition( root ) & Node.DOCUMENT_POSITION_FOLLOWING );
        } );
        return !!heading && /^raid[ _]+(?:instance|zone)$/i.test( heading.textContent.trim() );
    }
    function poolRoot( root, npc ) {
        var article = root.closest( '.mw-parser-output' );
        if ( !article ) { return root; }
        var cards = Array.prototype.filter.call( article.querySelectorAll( ROOTS ), function ( card ) {
            return npcTitle( card ) === npc;
        } );
        // Keep the pooled list in one card, leaving any separate authored raid card alone.
        return cards.find( function ( card ) { return !raidCard( card, article ); } ) || cards[ 0 ] || root;
    }
    // A set link can follow quantity prose even when it is not an item-rate target.
    function lootLinks( root ) {
        return Array.from( root.querySelectorAll( ':is(' + LOOT_PANELS + ', .eql-drop-manual) a[href]' ) )
            .filter( function ( anchor ) { return !anchor.closest( RATE_EXCLUSIONS ); } );
    }
    async function resolveSetLinks( root, rows ) {
        if ( !rows.some( function ( row ) { return row.lootSet; } ) ) { return []; }
        var titles = lootLinks( root ).filter( function ( anchor ) { return anchor.classList.contains( 'mw-redirect' ); } )
            .map( anchorTitle ).map( titleKey ).filter( Boolean );
        if ( !titles.length ) { return []; }
        try {
            var result = await new mw.Api().get( {
                action: 'query', titles: Array.from( new Set( titles ) ).slice( 0, 50 ).join( '|' ),
                redirects: 1, formatversion: 2
            }, { timeout: 3000 } );
            return ( result.query.redirects || [] ).map( function ( link ) { return titleKey( link.to ); } );
        } catch ( error ) { return []; }
    }
    // Count distinct base items across the entire pool. A set link has no item hover
    // or percentage: the reports and their individual shares still belong to the pieces.
    function lootSets( root, rows, redirects ) {
        var groups = new Map();
        rows.forEach( function ( row ) {
            var title = titleKey( cleanTitle( row.lootSet ) );
            if ( !title ) { return; }
            if ( !groups.has( title ) ) {
                groups.set( title, { members: new Set(), href: wikiUrl( title ), shown: redirects.includes( title ) } );
            }
            groups.get( title ).members.add( titleKey( row.itemTitle || row.item ).toLowerCase() );
        } );
        if ( groups.size ) {
            lootLinks( root ).forEach( function ( anchor ) {
                var group = groups.get( titleKey( anchorTitle( anchor ) ) );
                if ( group ) { group.shown = true; }
            } );
        }
        return groups;
    }
    // Move the original nodes so links, rarity notes and item hovers survive. Reuse the
    // disclosure when the pool arrives so a reader can already have it open.
    function groupSpells( root ) {
        var lists = new Map();
        root.querySelectorAll( 'li' ).forEach( function ( li ) {
            var wrapper = li.closest( '.eql-spell-loot-group' );
            if ( !scrolls.has( li ) && !spellNotes.has( li ) && wrapper !== li ) { return; }
            var list = ( wrapper || li ).parentElement;
            if ( !lists.has( list ) ) { lists.set( list, { notes: [], rows: [], min: Infinity, max: 0 } ); }
            var group = lists.get( list );
            if ( wrapper === li ) { group.wrapper = li;return; }
            if ( spellNotes.has( li ) ) { group.notes.push( li );return; }
            if ( li.classList.contains( 'eql-drop-suppressed-item' ) ) { return; }
            group.rows.push( li );
            var level = spellLevels[ scrolls.get( li ) ];
            if ( level ) {
                group.min = Math.min( group.min, level.min );
                group.max = Math.max( group.max, level.max );
            }
        } );
        lists.forEach( function ( group, list ) {
            var wrapper = group.wrapper;
            if ( !group.rows.length ) {
                if ( wrapper ) {
                    group.notes.forEach( function ( li ) { list.insertBefore( li, wrapper ); } );
                    wrapper.hidden = true;
                }
                return;
            }
            if ( !wrapper ) {
                wrapper = element( 'li', 'eql-spell-loot-group' );
                var details = element( 'details' );
                details.append( element( 'summary' ), element( 'ul', 'eql-spell-loot-list' ) );
                wrapper.appendChild( details );
                list.appendChild( wrapper );
            }
            wrapper.hidden = false;
            var range = group.min === group.max ? group.min : group.min + '-' + group.max;
            wrapper.querySelector( 'summary' ).textContent = group.max ? 'Level ' + range + ' Spells' : 'Spells';
            var target = wrapper.querySelector( 'ul' );
            group.notes.concat( group.rows ).forEach( function ( li ) {
                if ( li.parentElement !== target ) { target.appendChild( li ); }
            } );
        } );
    }
    function render( root, rows, redirects = [] ) {
        Array.prototype.forEach.call( root.querySelectorAll( '.eql-drop-generated' ), function ( node ) { node.remove(); } );
        var manual = manualItems( root );
        var npc = npcTitle( root );
        if ( !npc || poolRoot( root, npc ) !== root ) { groupSpells( root );return; }
        rows = Array.isArray( rows ) ? rows.filter( function ( row ) {
            return validRow( row ) && titleKey( row.npcTitle || row.npc ) === npc;
        } ) : [];
        rows = rows.filter( function ( row ) {
            if ( !moteRow( row ) ) { return true; }
            [ row.itemTitle, row.item ].forEach( function ( value ) {
                ( manual[ matchKey( value ) ] || [] ).forEach( function ( entry ) {
                    if ( entry.recorded ) { entry.li.classList.add( 'eql-drop-suppressed-item' ); }
                } );
            } );
            return false;
        } );
        if ( !rows.length ) { groupSpells( root );return; }
        rows = poolVariants( rows );
        var aliases = manualAliases( rows ), seen = new Set(), groups = lootSets( root, rows, redirects );
        var panel = root.querySelector( '.eql-mobpage-hero-loot, .eql-mobpage-loot' ) || root;
        var appendList = panel.querySelector( 'ul:not(.eql-drop-generated-list)' );
        // Late arrivals (including treasure sets) go before the disclosure. Keeping
        // the disclosure in place preserves focus and its open state during refresh.
        var spells = appendList && appendList.querySelector( ':scope > .eql-spell-loot-group' );
        rows.forEach( function ( row ) {
            var item = matchKey( row.itemTitle || row.item ) || titleKey( row.itemTitle || row.item );
            if ( seen.has( item ) ) { return; }
            seen.add( item );
            var target = manualTarget( row, manual, aliases );
            var title = titleKey( cleanTitle( row.lootSet ) ), group = groups.get( title );
            var collapse = group && group.href && group.members.size > 1 &&
                target.every( function ( entry ) { return entry.recorded; } );
            if ( collapse ) {
                target.forEach( function ( entry ) { entry.li.classList.add( 'eql-drop-suppressed-item' ); } );
                if ( group.shown ) { return; }
                group.shown = true;
            } else if ( target.length ) {
                target.forEach( function ( entry ) {
                    if ( typeof row.itemPageExists === 'boolean' && !scrollKey( entry.key ) &&
                        entry.anchor.matches( 'a.eql-drop-manual-name, a.new' ) ) {
                        var page = itemKey( row.itemTitle || row.item );
                        if ( page && matchKey( page ) === matchKey( entry.key ) ) {
                            setItemLink( entry.anchor, page, !row.itemPageExists );
                        }
                    }
                    if ( entry.manualRate || row.reports < MIN_NPC_PERCENTAGE_REPORTS ) { return; }
                    var after = entry.anchor.closest( 'span.ih' ) || entry.anchor;
                    if ( !entry.li.contains( after ) ) { after = entry.anchor; }
                    while ( after.nextSibling && after.nextSibling.nodeType === 1 &&
                        after.nextSibling.classList.contains( 'eql-drop-observed' ) ) { after = after.nextSibling; }
                    after.after( badge( row ) );
                } );return;
            }
            if ( !appendList ) {
                appendList = element( 'ul', 'eql-drop-generated eql-drop-generated-list' );panel.appendChild( appendList );
            }
            var itemRow = element( 'li', 'eql-drop-observed-item eql-drop-generated' );
            if ( collapse ) {
                var anchor = element( 'a', 'eql-drop-set', title );
                anchor.href = group.href;
                itemRow.appendChild( anchor );
            } else {
                var scroll = scrollKey( row.itemTitle ) || scrollKey( row.item );
                if ( scroll ) { scrolls.set( itemRow, scroll ); }
                itemRow.appendChild( link( row, scroll ) );
                if ( row.reports >= MIN_NPC_PERCENTAGE_REPORTS ) { itemRow.appendChild( badge( row ) ); }
            }
            appendList.insertBefore( itemRow, spells );
        } );
        groupSpells( root );
    }
    // Plain, hand-entered names may have no observations. Resolve only those remaining
    // names in batches, leaving authored links, scrolls and hovers alone.
    async function resolvePlainNames( root ) {
        var links = new Map();
        root.querySelectorAll( 'a.eql-drop-manual-name' ).forEach( function ( anchor ) {
            var title = itemKey( anchor.dataset.dropTitle );
            if ( !title || resolvedLinks.has( anchor ) || scrollKey( title ) ||
                anchor.closest( '.eql-drop-suppressed-item' ) ) { return; }
            if ( !links.has( title ) ) { links.set( title, [] ); }
            links.get( title ).push( anchor );
        } );
        var names = Array.from( links.keys() );
        while ( names.length && root.isConnected ) {
            try {
                var result = await new mw.Api().get( {
                    action: 'query', titles: names.splice( 0, 50 ).join( '|' ), formatversion: 2
                }, { timeout: 3000 } );
                ( result.query.pages || [] ).forEach( function ( page ) {
                    if ( page.ns !== 0 || !page.missing || !links.has( page.title ) ) { return; }
                    links.get( page.title ).forEach( function ( anchor ) {
                        if ( !resolvedLinks.has( anchor ) ) { setItemLink( anchor, page.title, true ); }
                    } );
                } );
            } catch ( error ) { return; }
        }
    }
    async function requestPool( npc ) {
        var api = new mw.Api(), rows = [], seen = new Set();
        var offset = 0, totalRows = Infinity;
        while ( offset < totalRows ) {
            var response;
            try {
                response = await api.get( {
                    action: 'eqldrops', npc: npc, pool: 'npc', offset: offset, limit: POOL_PAGE_SIZE, formatversion: 2
                }, { timeout: 10000 } );
            } catch ( error ) { break; }
            var page = response && response.eqldrops;
            if ( !page || page.pool !== 'npc' || !Array.isArray( page.rows ) || !page.rows.length ||
                page.rows.length > POOL_PAGE_SIZE || ( page.offset ?? 0 ) !== offset ) { break; }
            var previousLength = rows.length;
            page.rows.forEach( function ( row ) {
                if ( !validRow( row ) || titleKey( row.npcTitle || row.npc ) !== npc ) { return; }
                var item = observedKey( row );
                if ( seen.has( item ) ) { return; }
                seen.add( item );rows.push( row );
            } );
            if ( rows.length === previousLength ) { break; }
            offset += page.rows.length;
            totalRows = Number.isSafeInteger( page.totalRows ) ? Math.min( totalRows, page.totalRows ) : 0;
        }
        return rows;
    }
    function load( root ) {
        if ( mounted.has( root ) ) { return; }
        mounted.add( root );
        manualItems( root );
        groupSpells( root );
        var npc = npcTitle( root );
        if ( !npc || !mw.config.get( 'wgIsArticle' ) || mw.config.get( 'wgAction' ) !== 'view' ) { return; }
        if ( poolRoot( root, npc ) !== root ) { resolvePlainNames( root );return; }
        if ( !requests[ npc ] ) { requests[ npc ] = requestPool( npc ).catch( function () { return []; } ); }
        requests[ npc ].then( async function ( rows ) {
            if ( !root.isConnected ) { return; }
            var redirects = await resolveSetLinks( root, rows );
            if ( root.isConnected ) {
                render( root, rows, redirects );
                resolvePlainNames( root );
            }
        } );
    }
    function mount( content ) {
        var node = content && ( content.nodeType ? content : content[ 0 ] ) || document;
        if ( node.matches && node.matches( ROOTS ) ) { load( node ); }
        if ( node.querySelectorAll ) { Array.prototype.forEach.call( node.querySelectorAll( ROOTS ), load ); }
    }
    window.EQLDropDatabase = { render: render };
    mw.hook( 'wikipage.content' ).add( mount );
    if ( document.readyState === 'loading' ) { document.addEventListener( 'DOMContentLoaded', function () { mount( document ); } ); }
    else { mount( document ); }
}() );

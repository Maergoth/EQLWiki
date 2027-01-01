// Shared ResourceLoader closure with character-editor.js. Keep source edits positional.
var eqlCharacterModel = ( function () {
    'use strict';
    var classes = 'WAR CLR PAL RNG SHD DRU MNK BRD ROG SHM NEC WIZ MAG ENC BST BER'.split( ' ' );
    var keys = 'ear1 neck face head ear2 finger1 wrist1 arms hands wrist2 finger2 shoulders chest back waist legs feet primary secondary range ammo charm any1 any2'.split( ' ' );
    var slots = 'Left ear|Neck|Face|Head|Right ear|Left finger|Left wrist|Arms|Hands|Right wrist|Right finger|Shoulders|Chest|Back|Waist|Legs|Feet|Primary|Secondary|Range|Ammo|Charm|Any 1|Any 2'.split( '|' );
    var statKeys = 'hp mp end ac_mitigation ac_mitigation_softcap ac_evasion atk_offense atk_accuracy hp_regen mana_regen end_regen velocity primary_dps secondary_dps ranged_dps attack_speed haste ac atk str sta agi dex wis int cha sv_magic sv_fire sv_cold sv_poison sv_disease sv_corruption accuracy avoidance combat_effects strikethrough stun_resist damage_shield damage_shield_mitigation dot_shielding melee_shielding spell_shielding'.split( ' ' );
    var stats = 'HP|Mana|Endurance|Mitigation AC|AC softcap|Evasion AC|Offense|Accuracy|HP regen|Mana regen|End. regen|Velocity|Primary DPS|Secondary DPS|Ranged DPS|Attack speed %|Haste %|AC|Attack|STR|STA|AGI|DEX|WIS|INT|CHA|Magic resist|Fire resist|Cold resist|Poison resist|Disease resist|Void resist|Accuracy bonus|Avoidance|Combat effects|Strikethrough|Stun resist|Damage shield|Damage shield mitigation|DoT shielding|Melee shielding|Spell shielding'.split( '|' );
    function fail() { throw Error( 'This page needs a manual source edit. No changes were saved.' ); }
    function decode( text ) {
        var entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
        return text.replace( /&(amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-f]{1,6});/gi, function ( whole, name ) {
            if ( name[ 0 ] !== '#' ) { return entities[ name.toLowerCase() ]; }
            var n = name[ 1 ].toLowerCase() === 'x' ? parseInt( name.slice( 2 ), 16 ) : Number( name.slice( 1 ) );
            return n <= 0x10ffff ? String.fromCodePoint( n ) : whole;
        } );
    }
    function literal( value ) {
        return String( value ).replace( /[&<>"'{}|\[\]~_]/g, function ( c ) { return '&#' + c.charCodeAt( 0 ) + ';'; } );
    }
    function clean( v ) { return String( v || '' ).trim().normalize( 'NFKC' ).replace( /[_\s]+/g, ' ' ).toLowerCase(); }
    function identity( f ) { return clean( f.name ) + '\n' + clean( f.server ); }
    async function id( f ) {
        var bytes = await crypto.subtle.digest( 'SHA-256', new TextEncoder().encode( identity( f ) ) );
        return Array.from( new Uint8Array( bytes ), function ( n ) { return n.toString( 16 ).padStart( 2, '0' ); } ).join( '' );
    }
    // Ignore protected examples and handle nested parameters and piped links. Never
    // reconstruct a whole sheet from the DOM or normalize unrelated wiki syntax.
    function parse( source ) {
        if ( typeof source !== 'string' || source.length > 2097152 || /^\s*#redirect\b/i.test( source ) ) { fail(); }
        var sheets = [], stack = [], current = null, token, tokens = /<!--|<(nowiki|pre|source|syntaxhighlight|code|ref|math|gallery)\b[^>]*>|\{\{|\}\}|\[\[|\]\]|\|/gi;
        function field( end ) {
            if ( !current ) { return; }
            var start = current.at, raw = source.slice( start + 1, end );
            if ( start !== current.start ) {
                var m = raw.match( /^\s*([a-zA-Z_][\w-]*)\s*=([\s\S]*)$/ );
                if ( !m || Object.hasOwn( current.fields, m[ 1 ] ) ) { fail(); }
                current.fields[ m[ 1 ] ] = decode( m[ 2 ].trim() );
                current.ranges[ m[ 1 ] ] = [ start, end - ( raw.match( /\s*$/ )[ 0 ].length ) ];
            }
            current.at = end;
        }
        while ( ( token = tokens.exec( source ) ) ) {
            var word = token[ 0 ], at = token.index;
            if ( word === '<!--' ) {
                var end = source.indexOf( '-->', tokens.lastIndex );
                if ( end < 0 ) { fail(); }
                tokens.lastIndex = end + 3;
            } else if ( token[ 1 ] ) {
                if ( /\/\s*>$/.test( word ) ) { continue; }
                var close = new RegExp( '</' + token[ 1 ] + '\\s*>', 'ig' );
                close.lastIndex = tokens.lastIndex;
                if ( !close.exec( source ) ) { fail(); }
                tokens.lastIndex = close.lastIndex;
            } else if ( word === '{{' || word === '[[' ) {
                if ( word === '{{' && /^\s*(?:Template\s*:\s*)?Character[ _]+sheet\s*(?:\||\}\})/i.test( source.slice( at + 2, at + 128 ) ) ) {
                    if ( stack.length || sheets.length >= 50 ) { fail(); }
                    current = { start: at, at: at, fields: Object.create( null ), ranges: Object.create( null ) };
                }
                stack.push( word === '{{' ? '}}' : ']]' );
            } else if ( word === '|' ) {
                if ( stack.length === 1 ) { field( at ); }
            } else {
                if ( stack.pop() !== word ) { fail(); }
                if ( !stack.length && current ) {
                    field( at ); current.end = at + 2;
                    if ( !current.fields.name || !current.fields.server ||
                        sheets.some( function ( s ) { return identity( s.fields ) === identity( current.fields ); } ) ) { fail(); }
                    sheets.push( current ); current = null;
                }
            }
        }
        if ( stack.length || current ) { fail(); }
        return sheets;
    }
    function validate( f, onlyIdentity ) {
        if ( !f.name || !f.server || f.name.length > 120 || f.server.length > 100 ||
            /[\x00-\x1f<>{}[\]|()#~·]/.test( f.name + f.server ) || /^(unknown|\?)$/i.test( f.server ) ||
            f.name === 'Unnamed character' ) { throw Error( 'Enter a character name and server.' ); }
        if ( onlyIdentity ) { return; }
        var codes = ( f.classes || '' ).split( /\s*\/\s*/ );
        if ( codes.length !== 3 || new Set( codes ).size !== 3 || codes.some( function ( c ) { return !classes.includes( c ); } ) ) {
            throw Error( 'Choose three different classes.' );
        }
        return codes;
    }
    async function patch( source, sheet, changes ) {
        var rows = parse( source ), edits = [], extra = '', original = sheet && rows.find( function ( s ) { return s.start === sheet.start; } );
        if ( sheet && ( !original || original.end !== sheet.end || identity( original.fields ) !== identity( sheet.fields ) ) ) { fail(); }
        if ( !sheet ) {
            validate( changes );
            if ( rows.length >= 50 || rows.some( function ( s ) { return identity( s.fields ) === identity( changes ); } ) ) {
                throw Error( 'Check the character name and server. Each pair must be unique.' );
            }
        }
        Object.entries( changes ).forEach( function ( pair ) {
            var key = pair[ 0 ], value = pair[ 1 ];
            if ( !/^[a-z][a-z0-9_]*$/.test( key ) || sheet && [ 'name', 'server' ].includes( key ) ) { fail(); }
            var range = original && original.ranges[ key ];
            var text = value === null ? '' : '|' + key + '=' + literal( value );
            if ( range ) { edits.push( [ range[ 0 ], range[ 1 ], text ] ); }
            else if ( text ) { extra += text + '\n'; }
        } );
        if ( !sheet ) {
            var tag = 'EQL-EOZ-CHARACTER-SHEET:' + await id( changes ) + ':';
            if ( source.includes( tag ) ) { fail(); }
            return source + ( source ? '\n\n' : '' ) + '<!-- ' + tag + 'BEGIN -->\n{{Character_sheet\n' + extra + '}}\n<!-- ' + tag + 'END -->';
        }
        if ( extra ) { edits.push( [ original.end - 2, original.end - 2, '\n' + extra ] ); }
        edits.sort( function ( a, b ) { return b[ 0 ] - a[ 0 ]; } );
        return edits.reduce( function ( text, edit ) { return text.slice( 0, edit[ 0 ] ) + edit[ 2 ] + text.slice( edit[ 1 ] ); }, source );
    }
    function eligible( record, picked, key, cross ) {
        if ( !record || !keys.includes( key ) ) { return false; }
        var slot = key.replace( /\d/g, '' ).toUpperCase();
        var options = [ record ].concat( cross || [] );
        return record.base.slots.some( function ( s ) {
            return ( slot === 'ANY' || s === slot ) && options.every( function ( r ) { return r.base.slots.includes( s ); } );
        } ) && picked.some( function ( c ) {
            return classes.includes( c ) && options.every( function ( r ) { return r.base.classes.includes( c ) || r.base.classes.includes( 'ALL' ); } );
        } );
    }
    function place( hint, record, fields ) {
        var label = clean( hint ).replace( /^ranged$/, 'range' ), preferred = keys[ slots.findIndex( function ( s ) { return clean( s ) === label; } ) ];
        if ( !record || preferred && ( preferred.startsWith( 'any' ) || record.base.slots.includes( preferred.toUpperCase() ) ) ) { return preferred; }
        var options = keys.filter( function ( k ) { return record.base.slots.includes( k.replace( /\d/, '' ).toUpperCase() ); } );
        if ( preferred && options.includes( preferred ) ) { return preferred; }
        var exact = options.filter( function ( k ) { return k.replace( /\d/, '' ) === label; } );
        if ( exact.length ) { options = exact; }
        return options.find( function ( k ) { return !fields[ k + '_item' ]; } ) || options[ 0 ];
    }
    return { slots: slots, keys: keys, classes: classes, stats: stats, statKeys: statKeys, identity: identity, clean: clean,
        parse: parse, patch: patch, validate: validate, eligible: eligible, place: place };
}() );

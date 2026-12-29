'use strict';
// Build the browser-only portion of Eye of Zomm from a reviewed local checkout.
// No catalog, character data, app UI, credentials, runtime imports or network.
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const { createRequire } = require( 'node:module' );
const root = path.resolve( process.argv[ 2 ] || '../EQL-EOZ' );
const esbuild = createRequire( path.join( root, 'package.json' ) )( 'esbuild' );
const output = path.join( __dirname, '../extensions/ClassSlotEquip/equipment-scores.js' );

async function sync() {
	const result = await esbuild.build( {
		absWorkingDir: root, write: false, bundle: true, format: 'cjs', platform: 'browser',
		target: 'es2017', charset: 'utf8', legalComments: 'inline',
		banner: { js: '// Eye of Zomm shared scoring source. Refresh with ops/sync-equipment-scores.cjs.' },
		stdin: {
			contents: `export { upgradeGear } from './app/upgrade-gear.js';
				export { CHARACTER_SLOTS, characterStatLabel } from './app/character-model.js';
				export { rankUpgrades, upgradeChanges, upgradeBand, validateStatWeights } from './app/upgrade-scores.js';`,
			resolveDir: root
		},
		plugins: [ {
			name: 'base-equipment-only',
			setup( build ) {
				// The wiki supplies literal +0 values, including innate backstab.
				// Never load a second slider, its bundled rules or a +11 preview.
				build.onLoad( { filter: /[/\\]app[/\\]item-scaling\.js$/ }, () => ( {
					contents: `export function scaledItemStats( item, tier ) {
						if ( tier !== 0 ) throw new Error( 'Base gear only' );
						return { ...item.stats };
					}
					export const amplificationBonuses=null, amplificationSlots=null, catalogBaseStats=null, weaponSlots=null;`
				} ) );
			}
		} ]
	} );
	const source = result.outputFiles[ 0 ].text;
	if ( process.argv.includes( '--check' ) ) {
		if ( fs.readFileSync( output, 'utf8' ).replace( /\r\n/g, '\n' ) !== source ) {
			throw new Error( 'Equipment By Class and Eye of Zomm scoring sources differ.' );
		}
	} else {
		fs.writeFileSync( output, source );
	}
	console.log( 'Equipment score engine matches Eye of Zomm (' + Buffer.byteLength( source ) + ' bytes).' );
}
sync().catch( error => { console.error( error ); process.exitCode = 1; } );

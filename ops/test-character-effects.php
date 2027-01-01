<?php
/** Literal effect extraction and current anonymous API guards; synthetic data only. */
declare( strict_types = 1 );

namespace MediaWiki\Api {
	class ApiBase {
		public array $result = [];
		public string $cacheMode = '';
		public function __construct( private array $params ) {}
		protected function extractRequestParams(): array { return $this->params; }
		protected function dieWithError( $message, $code ): never { throw new \RuntimeException( $code ); }
		public function getMain(): self { return $this; }
		public function getResult(): self { return $this; }
		public function getModuleName(): string { return 'eqlcharactereffects'; }
		public function setCacheMode( string $mode ): void { $this->cacheMode = $mode; }
		public function addValue( $path, $name, $value ): void { $this->result[$name] = $value; }
	}
}
namespace MediaWiki\Content { class WikitextContent { public function __construct( private string $text ) {} public function getText(): string { return $this->text; } } }
namespace MediaWiki\Permissions { class PermissionManager { public const RIGOR_SECURE = 'secure'; } }
namespace MediaWiki\Revision { class RevisionRecord { public const DELETED_TEXT = 1, FOR_PUBLIC = 0; } class SlotRecord { public const MAIN = 'main'; } }
namespace Wikimedia\Rdbms { interface IDBAccessObject { public const READ_LATEST = 1; } }
namespace Wikimedia\ParamValidator { class ParamValidator { public const PARAM_TYPE = 'type', PARAM_REQUIRED = 'required'; } }
namespace MediaWiki {
	class MediaWikiServices {
		public static array $pages = [], $reads = [];
		public static function getInstance(): self { return new self; }
		public function getUserFactory(): object { return new class { public function newAnonymous(): object { return (object)[ 'anonymous' => true ]; } }; }
		public function getTitleFactory(): object { return new class {
			public function newFromText( string $name ): ?object {
				if ( $name === '[' ) { return null; }
				return new class( $name ) {
					public function __construct( public string $name ) {}
					public function getText(): string { return str_replace( '_', ' ', $this->name ); }
					public function getNamespace(): int { return str_contains( $this->name, ':' ) ? 2 : 0; }
					public function isExternal(): bool { return false; }
					public function getFragment(): string { return str_contains( $this->name, '#' ) ? 'fragment' : ''; }
				};
			}
		}; }
		public function getPermissionManager(): object { return new class {
			public function userCan( $right, $user, $title, $rigor ): bool {
				if ( !$user->anonymous || $rigor !== 'secure' ) { throw new \RuntimeException( 'Not a secure anonymous read.' ); }
				return $title->name !== 'Unreadable';
			}
		}; }
		public function getRevisionLookup(): object { return new class {
			public function getRevisionByTitle( $title, $id, $flags ): ?object {
				if ( $flags !== 1 || $id !== 0 ) { throw new \RuntimeException( 'Not a current revision read.' ); }
				MediaWikiServices::$reads[] = $title->name;
				if ( !isset( MediaWikiServices::$pages[$title->name] ) ) { return null; }
				return new class( $title->name, MediaWikiServices::$pages[$title->name] ) {
					public function __construct( private string $name, private string $source ) {}
					public function audienceCan( $flag, $audience ): bool { return $flag === 1 && $audience === 0 && $this->name !== 'Suppressed'; }
					public function getContent( $slot, $audience ): object {
						if ( $this->name === 'Suppressed' || $audience !== 0 ) { throw new \RuntimeException( 'Hidden content accessed.' ); }
						return $this->name === 'Nonwikitext' ? new \stdClass : new \MediaWiki\Content\WikitextContent( $this->source );
					}
					public function getId(): int { return 123; }
				};
			}
		}; }
	}
}
namespace {
	define( 'NS_MAIN', 0 );
	require_once __DIR__ . '/../extensions/DynamicZoneList/NpcLootWikitext.php';
	require_once __DIR__ . '/../extensions/EQLClientData/includes/ApiCharacterEffects.php';
	$checks = 0;
	$check = static function ( bool $value, string $message ) use ( &$checks ): void {
		if ( !$value ) { throw new \RuntimeException( $message ); } $checks++;
	};
	$source = "{{Itempage\n|itemname=Synthetic Earring\n|statsblock=AC: 2<br>HP: 12<br>Effect: [[See Invisible]] (Worn)<br>\n|focus_effect=[[Affliction Efficiency I]]\n|notes=Unrelated\n}}";
	$effects = EqlNpcLootWikitext::itemEffects( $source );
	$check( $effects === [ [ 'label' => 'Effect', 'value' => 'See Invisible (Worn)', 'linkTitle' => 'See Invisible' ],
		[ 'label' => 'Focus effect', 'value' => 'Affliction Efficiency I', 'linkTitle' => 'Affliction Efficiency I' ] ], 'Both authored effect locations and worn suffix survive.' );
	$check( !preg_match( '/AC:|HP:|Unrelated/', json_encode( $effects ) ), 'Effect-only API never returns numeric stats or prose.' );
	$check( EqlNpcLootWikitext::itemEffects( '<nowiki>' . $source . '</nowiki>' ) === [], 'Quoted examples do not establish effects.' );
	$check( EqlNpcLootWikitext::itemEffects( $source . $source ) === [], 'Variant/multiple item cards do not mix effects.' );
	$check( EqlNpcLootWikitext::itemEffects( str_replace( '|focus_effect=', '|focus_effect=Other\n|focus_effect=', $source ) ) === [], 'Duplicate fields fail closed.' );
	foreach ( [ '{{Unsafe}}', '<script>unsafe</script>', '[https://other.example/unsafe link]', '?', 'None', '[[Template:Private]]' ] as $invalid ) {
		$rows = EqlNpcLootWikitext::itemEffects( "{{Itempage\n|statsblock=AC: 2\n|focus_effect=$invalid\n}}" );
		$check( !$rows || !isset( $rows[0]['linkTitle'] ) && !preg_match( '/[{}<>]/', $rows[0]['value'] ), 'Dynamic/untrusted effect markup cannot become a raw or privileged link.' );
	}
	$aliased = EqlNpcLootWikitext::itemEffects( "{{Itempage|statsblock=HP: 1|focus_effect=[[Canonical Focus|Visible focus]]}}" );
	$check( $aliased[0]['value'] === 'Visible focus' && $aliased[0]['linkTitle'] === 'Canonical Focus', 'Link alias retains its canonical target.' );
	\MediaWiki\MediaWikiServices::$pages = array_fill_keys( [ 'Synthetic Earring', 'Unreadable', 'Suppressed', 'Nonwikitext' ], $source );
	$api = new \EQLClientData\ApiCharacterEffects( [ 'titles' => 'Synthetic Earring|Synthetic Earring|Unreadable|Suppressed|Nonwikitext|Missing|User:Private|Synthetic#part|[' ] );
	$api->execute();
	$check( count( $api->result['eqlcharactereffects']['items'] ) === 1, 'Only current public readable main-namespace wikitext is returned.' );
	$check( $api->result['eqlcharactereffects']['items'][0]['effects'] === $effects, 'API uses the same typed effect extraction as the producer.' );
	$check( $api->cacheMode === 'private' && !in_array( 'Unreadable', \MediaWiki\MediaWikiServices::$reads, true ), 'Private HTTP caching and anonymous permission checks precede any revision read.' );
	$check( $api->mustBePosted() && $api->getAllowedParams()['titles']['required'], 'Browser enrichment is one bounded explicit batch.' );
	try { ( new \EQLClientData\ApiCharacterEffects( [ 'titles' => implode( '|', range( 1, 51 ) ) ] ) )->execute(); throw new \LogicException( 'Unbounded request accepted.' ); }
	catch ( \RuntimeException $error ) { $check( $error->getMessage() === 'toomanyvalues', 'Oversized requests fail before any reads.' ); }
	// The equipment builder reuses the endpoint for worn +0 bases, never character totals.
	require_once __DIR__ . '/../extensions/ClassSlotEquip/EquipmentBase.php';
	$block = "MAGIC ITEM, Lore Equipped, No Trade<br>Slot: PRIMARY SECONDAY<br>\n" .
		"Skill: 1H Piercing Atk Delay: 25<br>DMG: 12 AC: 3<br>STR: +5 AGI: -4 HP: +25 MANA: +9 ENDUR: +4<br>" .
		"SV MAGIC: +3 SV.Void: 2<br>Attack: 7 Haste: 18%<br>Accuracy: 2.5%<br>Mana Regen: 1<br>" .
		"Class: ALL except BST WAR<br>Race: ALL EXCEPT DWF<br>Required level of 32<br>" .
		"Effect: [[Synthetic effect|Click: HP: 999]] (Worn, Req Level: 53)<br>WT: 1.0 Size: MEDIUM";
	$card = "{{Itempage|itemname=Synthetic Needle|lucy_img_ID=0421|statsblock=$block|notes={{Era|Velious}} HP: 500|dropsfrom=Example}}";
	$article = "{{Era|Kunark}}\n$card\n<!--[[Category:Luclin Era]]-->";
	$base = EquipmentBase::fromPage( $article );
	$check( EquipmentBase::fromBlock( $block, $article ) === $base, 'Table and worn base use identical public card data.' );
	$check( $base['stats'] === [
		'DELAY' => 25, 'DMG' => 12, 'AC' => 3, 'STR' => 5, 'AGI' => -4, 'HP' => 25, 'MP' => 9, 'END' => 4,
		'SV_MAGIC' => 3, 'SV_CORRUPTION' => 2, 'ATK' => 7, 'HASTE' => 18, 'ACCURACY' => 2.5, 'MANA_REGEN' => 1,
		'BACKSTAB_DMG' => 12,
	], 'Base fields retain negatives, literal resists, class-eligible piercing backstab and no effect/notes numbers.' );
	$check( $base['slots'] === [ 'PRIMARY', 'SECONDARY' ] && count( $base['classes'] ) === 14 &&
		!array_intersect( [ 'WAR', 'BST' ], $base['classes'] ), 'Slots and class exclusions are normalized.' );
	$check( $base['displayLines'] === [ 'LORE', 'Required Level: 32', 'Class: ALL EXCEPT BST WAR',
		'Race: ALL EXCEPT DWF', 'Skill: 1H Piercing' ], 'Only short equipment metadata survives.' );
	$check( $base['era'] === 'Kunark' && !isset( EquipmentBase::fromPage( $card )['era'] ) &&
		EquipmentBase::fromPage( "$card\n[[Category:Velious_Era]]" )['era'] === 'Velious',
		'Only active article era markers count. Nested drop and note eras do not change availability.' );
	$check( $base['eraKeys'] === [ 'kunark' ] && EquipmentBase::fromPage( $card )['eraKeys'] === [],
		'Era tags on drops, nested notes and quoted content do not affect a base.' );
	foreach ( [
		'Kunark_Era' => 'kunark', 'Velious' => 'velious', 'Luclin Era' => 'luclin', 'Chardok' => 'chardok',
		'Chardok_Revamp_Era' => 'chardokrevamp', 'Chardok revamp' => 'chardokrevamp', 'Hole VP Era' => 'holevp',
		'Hole/VP Era' => 'holevp', 'Temple Era' => 'temple', 'Warrens Era' => 'warrens',
		'Warrens/Fear/Hate Revamp Era' => 'warrensfearhatererevamp', 'Warrens Fear Hate Revamp Era' => 'warrensfearhatererevamp',
		'Epics' => 'epics', 'Epic Era' => 'epics', 'Epic Quests' => 'epicquests', 'Unknown Era' => 'unknown',
	] as $category => $expected ) {
		$tagged = EquipmentBase::fromPage( $card . "[[Category:$category|A]][[Category:$category]][[Category:Shoulders]]" );
		$check( $tagged['eraKeys'] === [ $expected ], 'Explicit PageEra category maps to one known marker: ' . $category );
	}
	foreach ( [ 'Velious Era' => 'velious', 'Template:Luclin_Era' => 'luclin',
		'Chardok Revamp Era' => 'chardokrevamp', 'Hole/VP Era' => 'holevp',
		'Warrens/Fear/Hate Revamp Era' => 'warrensfearhatererevamp', 'Fear/Hate Revamp Era' => 'fearhaterevamp',
	] as $name => $expected ) {
		$tagged = EquipmentBase::fromPage( '{{' . $name . "}}\n<onlyinclude>$card</onlyinclude>" );
		$check( $tagged['eraKeys'] === [ $expected ], 'Standalone era template recognized: ' . $name );
	}
	$inactive = "<!-- {{Velious Era}} -->\n<nowiki>{{Luclin Era}}</nowiki>\n{{Example Era}}\n" .
		str_replace( '{{Era|Velious}}', '{{Velious Era}}', $card );
	$check( EquipmentBase::fromPage( $inactive )['eraKeys'] === [], 'Ignore nested, quoted and unrelated markers.' );
	$multi = EquipmentBase::fromPage( "{{Era|Temple}}\n$card\n[[Category:Hole/VP Era]][[Category:Chardok Revamp Era]]" );
	$check( $multi['eraKeys'] === [ 'temple', 'holevp', 'chardokrevamp' ] && $multi['era'] === 'Kunark',
		'Keep every individual acquisition gate as well as the pack expansion.' );
	$withNote = static fn ( string $note ) => EquipmentBase::fromPage( str_replace( '{{Era|Velious}} HP: 500', $note, $card ) );
	foreach ( [ 'Obtained during a GM event.', '{{Item Lore|Long ago}} Given during a GM-Event.',
		'No longer obtainable.', 'Unobtainable.', 'This item no longer drops.', 'No longer available!' ] as $note ) {
		$locked = $withNote( $note );
		$check( ( $locked['unavailable'] ?? false ) && $locked['stats'] === $base['stats'] && !isset( $locked['notes'] ),
			'Explicitly restricted item remains a usable comparison baseline without publishing notes.' );
	}
	$check( EquipmentBase::fromBlock( 'MAGIC ITEM, Lore Equipped, ARTIFACT, No Trade<br>Slot: HEAD<br>Class: ALL<br>AC: 5' )['unavailable'] === true,
		'Artifact flags on the card exclude candidates even without acquisition notes.' );
	foreach ( [ 'Possibly from a GM event.', 'No longer drops?', 'No longer usable for this recipe.',
		'<!--Unobtainable.-->', '{{Item Lore|A GM event}}', '<nowiki>GM event</nowiki>' ] as $note ) {
		$check( !isset( $withNote( $note )['unavailable'] ), 'Uncertain or inactive annotations never mark the base unavailable.' );
	}
	$check( EquipmentBase::fromBlock( $block . '<br>BACKSTAB: 0' )['stats']['BACKSTAB_DMG'] === 0 &&
		!isset( EquipmentBase::fromBlock( str_replace( 'except BST WAR', 'except ROG', $block ) )['stats']['BACKSTAB_DMG'] ),
		'Explicit zero backstab and rogue class exclusions override the baseline.' );
	$check( EquipmentBase::fromBlock( "Slot: FINGERS<br>Class: ALL<br>HP: 5<br>Effect: Mana: 300" ) === [
		'slots' => [ 'FINGER' ], 'classes' => [ 'ALL' ], 'stats' => [ 'HP' => 5 ], 'displayLines' => [], 'hasEffect' => true, 'eraKeys' => [],
	], 'Isolated blocks supply no invented race, level or era.' );
	foreach ( [ "<nowiki>$card</nowiki>", "<!--$card-->", $card . $card, "{{Wrapper|$card}}",
		str_replace( '|notes=', '|statsblock=AC: 300|notes=', $card ), str_replace( 'DMG: 12', 'Cold DMG: 12', $card ),
		str_replace( 'HP: +25', 'HP: {{Unknown}}', $card ), str_replace( 'SV.Void: 2', 'SV.Void: 2 SV CORRUPTION: 3', $card ) ] as $bad ) {
		$check( EquipmentBase::fromPage( $bad ) === null, 'Unknown or ambiguous item evidence cannot establish a base.' );
	}
	\MediaWiki\MediaWikiServices::$pages = array_fill_keys( [ 'Synthetic Needle', 'Unreadable', 'Suppressed', 'Nonwikitext' ], $article );
	\MediaWiki\MediaWikiServices::$pages['Ambiguous'] = $card . $card;
	\MediaWiki\MediaWikiServices::$reads = [];
	$api = new \EQLClientData\ApiCharacterEffects( [
		'titles' => 'Synthetic Needle|Synthetic Needle|Ambiguous|Unreadable|Suppressed|Nonwikitext|User:Private|Synthetic#part|Missing',
		'basegear' => true,
	] );
	$api->execute();
	$check( $api->getAllowedParams()['basegear']['type'] === 'boolean' && $api->mustBePosted() &&
		$api->cacheMode === 'private', 'Base lookup is optional, POST-only and private.' );
	$check( $api->result['eqlcharactereffects']['items'] === [ [
		'title' => 'Synthetic Needle', 'revisionId' => 123, 'base' => $base, 'iconId' => '0421',
	] ], 'One compact current readable item, no raw effects or character fields.' );
	$check( \MediaWiki\MediaWikiServices::$reads === [ 'Synthetic Needle', 'Ambiguous', 'Suppressed', 'Nonwikitext', 'Missing' ],
		'Only permitted, deduplicated article titles reach revision lookup.' );
	\MediaWiki\MediaWikiServices::$reads = [];
	try {
		( new \EQLClientData\ApiCharacterEffects( [ 'titles' => implode( '|', range( 1, 25 ) ), 'basegear' => true ] ) )->execute();
		throw new \LogicException( 'Oversized equipment batch accepted.' );
	} catch ( \RuntimeException $error ) {
		$check( $error->getMessage() === 'toomanyvalues' && !\MediaWiki\MediaWikiServices::$reads,
			'Base lookups reject 25 titles before any reads.' );
	}
	( new \EQLClientData\ApiCharacterEffects( [ 'titles' => implode( '|', range( 1, 24 ) ), 'basegear' => true ] ) )->execute();
	$check( count( \MediaWiki\MediaWikiServices::$reads ) === 24, 'A full character fits in one bounded request.' );
	echo "Character effect extraction/API: $checks checks passed; no database or page writes.\n";
}

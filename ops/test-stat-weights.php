<?php
/** Synthetic parser, registration, save and API checks. No database, real page or account writes. */
declare( strict_types = 1 );

namespace Wikimedia\Rdbms { interface IDBAccessObject { public const READ_LATEST = 1; } }
namespace MediaWiki\Permissions { class PermissionManager { public const RIGOR_SECURE = 'secure'; } }
namespace MediaWiki\Content {
	class WikitextContent {
		public function __construct( private string $source ) {}
		public function getText() { return $this->source; }
		public function isRedirect() { return str_starts_with( $this->source, '#REDIRECT' ); }
	}
}
namespace MediaWiki\Html {
	class Html {
		public static function errorBox( $message ) { return 'error-' . $message; }
		public static function successBox( $message ) { return 'success-' . $message; }
	}
}
namespace MediaWiki\Revision {
	class SlotRecord { public const MAIN = 'main'; }
	class RevisionRecord {
		public const FOR_PUBLIC = 1;
		public const DELETED_TEXT = 2;
		public function __construct( private $content, private int $id = 33, private bool $visible = true ) {}
		public function getRevision() { return $this; }
		public function getPage() { return new \FixturePage(); }
		public function getId() { return $this->id; }
		public function getContent( $slot, $audience = 1 ) {
			\check( $slot === 'main' && $audience === 1 && $this->visible, 'Only public main slot can be read.' );
			return $this->content;
		}
		public function audienceCan( $field, $audience ) {
			\check( $field === 2 && $audience === 1, 'Check anonymous visibility of the text.' );
			return $this->visible;
		}
	}
}
namespace MediaWiki {
	class MediaWikiServices {
		public static self $instance;
		public array $revisions = [];
		public bool $public = true;
		public static function getInstance() { return self::$instance; }
		public function getUserFactory() { return $this; }
		public function newFromUserIdentity( $user ) { return $user; }
		public function newAnonymous() { return new \FixtureUser( 'guest' ); }
		public function getTitleFactory() { return $this; }
		public function newFromText( $title, $ns ) {
			\check( $title === 'Stat_weights' && $ns === 0, 'API reads only the fixed main-namespace title.' );
			return new \FixturePage();
		}
		public function getPermissionManager() { return $this; }
		public function userCan( $right, $user, $title, $rigor ) {
			\check( $right === 'read' && $user->type === 'guest' && $rigor === 'secure', 'Never inherit elevated rights.' );
			return $this->public;
		}
		public function getRevisionLookup() { return $this; }
		public function getRevisionByTitle( $title, $id, $flags ) {
			\check( $flags === 1 && $id === 0, 'Only current revisions.' );
			return array_shift( $this->revisions );
		}
	}
}
namespace MediaWiki\Api {
	class ApiBase {
		public ?array $payload = null;
		public function getMain() { return $this; }
		public function getResult() { return $this; }
		public function getModuleName() { return 'eqlstatweights'; }
		public function setCacheMode( $mode ) { \check( $mode === 'private', 'No shared stale HTTP response.' ); }
		public function setCacheMaxAge( $age ) { \check( $age === 0, 'Recheck newly edited or suppressed public settings.' ); }
		public function dieWithError( $message, $code ) { throw new \RuntimeException( $code ); }
		public function addValue( $path, $name, $value ) { $this->payload = [ $name => $value ]; }
	}
}
namespace {
	use EQLClientData\ApiStatWeights;
	use EQLClientData\StatWeights;
	use EQLClientData\StatWeightsHooks;
	use MediaWiki\Content\WikitextContent;
	use MediaWiki\MediaWikiServices;
	use MediaWiki\Revision\RevisionRecord;

	const NS_MAIN = 0;
	$checks = 0;
	function check( bool $condition, string $message ): void {
		global $checks;
		if ( !$condition ) { throw new RuntimeException( $message ); }
		$checks++;
	}
	class FixturePage {
		public string $section = '';
		public string $notice = '';
		public function __construct( private int $ns = NS_MAIN, private string $key = 'Stat_weights' ) {}
		public function getNamespace() { return $this->ns; }
		public function getDBkey() { return $this->key; }
		public function getTitle() { return $this; }
		public function getContext() { return $this; }
		public function getOutput() { return $this; }
		public function addHTML( $html ) { $this->notice = $html; }
		public function msg( $key ) { return $this; }
		public function escaped() { return 'message'; }
	}
	class FixtureUser {
		public function __construct( public string $type ) {}
		public function isNamed() { return $this->type === 'named'; }
	}
	class FixtureStatus {
		public array $errors = [];
		public function fatal( $key, ...$params ) { $this->errors[] = $key; }
	}
	$dir = __DIR__ . '/../extensions/EQLClientData/';
	$config = json_decode( file_get_contents( $dir . 'extension.json' ), true, 16, JSON_THROW_ON_ERROR );
	$messages = json_decode( file_get_contents( $dir . 'i18n/en.json' ), true, 16, JSON_THROW_ON_ERROR );
	foreach ( [ 'Hook/EditFilterMergedContentHook', 'Hook/EditPageGetPreviewContentHook', 'Hook/MovePageCheckPermissionsHook',
		'Storage/Hook/MultiContentSaveHook', 'Permissions/Hook/GetUserPermissionsErrorsHook' ] as $interface ) {
		require __DIR__ . '/../includes/' . $interface . '.php';
		$name = substr( basename( $interface ), 0, -4 );
		if ( $name === 'GetUserPermissionsErrors' ) { $name = lcfirst( $name ); }
		check( $config['Hooks'][$name] === 'statWeights', "Register $name." );
	}
	require $dir . 'includes/StatWeights.php';
	require $dir . 'includes/ApiStatWeights.php';
	require $dir . 'includes/StatWeightsHooks.php';
	check( $config['HookHandlers']['statWeights']['class'] === StatWeightsHooks::class &&
		$config['APIModules']['eqlstatweights']['class'] === ApiStatWeights::class && isset( $messages['apihelp-eqlstatweights-summary'] ),
		'Register the API and title-specific hooks.' );

	$source = str_replace( "\r\n", "\n", file_get_contents( __DIR__ . '/stat-weights.wiki' ) );
	$initial = StatWeights::parse( $source );
	check( count( $initial ) === 16 && $initial['WAR']['HP'] === 1.0 && $initial['WAR']['SV_FIRE'] === 1.419, 'Original scores.' );
	$changed = str_replace( "Fire resist\n| 1 ||", "Fire resist\n| 2 ||", $source );
	$doubled = StatWeights::parse( $changed );
	foreach ( $initial as $class => $row ) {
		check( count( $row ) === 27 && $row['HASTE'] === $row['ATTACK_SPEED'], 'One editable haste per class.' );
		$row['SV_FIRE'] *= 2;
		check( $row === $doubled[$class], "Global multiplier changes only fire resist for $class." );
	}
	$edit = static fn ( $n ) => str_replace( "Fire resist\n| 1 || 1.419", "Fire resist\n| 1 || $n", $source );
	$single = StatWeights::parse( $edit( '10000' ) );
	$single['WAR']['SV_FIRE'] = 1.419;
	check( $single === $initial, 'Single class edit leaves the other cells unchanged.' );
	$broken = $edit( 'NaN' );
	foreach ( [
		'', $source . $source, $broken, $edit( '-1' ), $edit( '1e3' ), $edit( '1.1+1' ), $edit( '10000.01' ), $edit( '' ),
		$edit( '{{foo}}' ), str_replace( '!! PAL', '!! WAR', $source ), str_replace( 'Fire resist', 'Cold resist', $source ),
		str_replace( "Fire resist\n| 1 ||", "Fire resist\n| 9999 ||", $source ),
		preg_replace( '/^\|-\n! scope="row" \| Fire resist\n\| .*\n/m', '', $source ),
		preg_replace( '/^\| 1 \|\| [\d.]+/m', '| 1 || 0', $source ),
		"<!--\n$source\n-->", "<nowiki>\n$source\n</nowiki>", str_repeat( 'x', 65536 ) . $source
	] as $bad ) {
		try { StatWeights::parse( $bad ); throw new RuntimeException( 'Malformed or incomplete table accepted.' ); }
		catch ( InvalidArgumentException $e ) { check( $e->getMessage() !== '', 'Validation reports a useful diagnostic.' ); }
	}

	$services = MediaWikiServices::$instance = new MediaWikiServices();
	$valid = new WikitextContent( $source ); $invalid = new WikitextContent( $broken );
	$first = new RevisionRecord( $valid ); $second = new RevisionRecord( new WikitextContent( $changed ), 34 );
	$hidden = new RevisionRecord( $valid, 33, false );
	$api = new ApiStatWeights();
	check( !$api->isWriteMode() && !$api->mustBePosted() && !$api->isInternal(), 'Public GET.' );
	foreach ( [ [ $first, $initial ], [ $second, $doubled ] ] as [ $revision, $expected ] ) {
		$services->revisions = [ $revision, $revision ];
		$api->execute();
		check( $api->payload === [ 'eqlstatweights' => [ 'schemaVersion' => 1, 'revisionId' => $revision->getId(), 'weights' => $expected ] ],
			'Each read exposes exactly one complete current revision.' );
	}
	foreach ( [ [], [ $hidden ], [ new RevisionRecord( $invalid ) ], [ new RevisionRecord( null ) ],
		[ $first, $hidden ], [ $first, $second ], [ $first ], [ $first, $first ] ] as $attempt ) {
		$services->revisions = $attempt;
		$services->public = $attempt !== [ $first, $first ];
		$api = new ApiStatWeights();
		try { $api->execute(); throw new RuntimeException( 'Invalid public read succeeded.' ); }
		catch ( RuntimeException $error ) {
			check( $error->getMessage() === 'eqlstatweights-unavailable' && !$api->payload, 'Never return successful fallback data.' );
		}
	}

	$hooks = new StatWeightsHooks();
	$page = new FixturePage(); $user = new FixtureUser( 'named' ); $other = new FixturePage( 0, 'Other' );
	foreach ( [ new FixtureUser( 'guest' ), new FixtureUser( 'temporary' ) ] as $guest ) {
		$result = [];
		check( $hooks->onGetUserPermissionsErrors( $page, $guest, 'read', $result ) === null, 'Public viewing unchanged.' );
		foreach ( [ 'edit', 'create' ] as $action ) {
			check( $hooks->onGetUserPermissionsErrors( $page, $guest, $action, $result ) === false, 'Only named editors.' );
			foreach ( [ $other, new FixturePage( 1 ) ] as $unrelated ) {
				check( $hooks->onGetUserPermissionsErrors( $unrelated, $guest, $action, $result ) === null, 'No unrelated permission changes.' );
			}
		}
		check( !$hooks->onMultiContentSave( $first, $guest, '', 0, new FixtureStatus() ), 'Non-editor save path cannot bypass sign-in.' );
	}
	$result = [ 'blocked' ];
	check( $hooks->onGetUserPermissionsErrors( $page, $user, 'edit', $result ) === null && $result === [ 'blocked' ], 'No access grant.' );
	$status = new FixtureStatus();
	check( $hooks->onEditFilterMergedContent( $page, $valid, $status, '', $user, false ) &&
		$hooks->onMultiContentSave( $first, $user, '', 0, $status ) && !$status->errors, 'Valid named editor save.' );
	check( $hooks->onEditFilterMergedContent( $other, $invalid, $status, '', $user, false ) === null, 'Only validate the fixed page.' );
	foreach ( [ $invalid, new WikitextContent( "#REDIRECT [[Other]]\n$source" ), null ] as $bad ) {
		$status = new FixtureStatus();
		check( !$hooks->onEditFilterMergedContent( $page, $bad, $status, '', $user, false ) && $status->errors, 'Invalid merged edit blocked.' );
		check( !$hooks->onMultiContentSave( new RevisionRecord( $bad ), $user, '', 0, $status ), 'Invalid transformed content blocked.' );
	}
	foreach ( [ [ $page, $other ], [ $other, $page ] ] as [ $from, $to ] ) {
		$status = new FixtureStatus();
		check( !$hooks->onMovePageCheckPermissions( $from, $to, $user, '', $status ) && $status->errors, 'Cannot bypass checks by moving.' );
	}
	$hooks->onEditPageGetPreviewContent( $page, $invalid );
	check( $page->notice === 'error-message' && $invalid->getText() === $broken, 'Preview explains invalid settings without changing the editor.' );
	$hooks->onEditPageGetPreviewContent( $page, $valid );
	check( $page->notice === 'success-message' && $valid->getText() === $source, 'Preview confirms a complete table.' );
	echo "Stat weights passed $checks synthetic checks.\n";
}

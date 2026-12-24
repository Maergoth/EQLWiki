<?php
/** Exercise the display hook and its in-memory cache with synthetic page histories. */
declare( strict_types = 1 );

namespace MediaWiki\Title {
	class TitleFactory {
		public function newFromText( string $key ): Title { return new Title( 1, $key ); }
	}
	class Title {
		public function __construct(
			private int $id,
			private string $key,
			private string $touched = '20260601000000'
		) {}
		public function getPrefixedDBkey(): string { return $this->key; }
		public function getId(): int { return $this->id; }
		public function getTouched(): string { return $this->touched; }
		public function isSpecialPage(): bool { return str_starts_with( $this->key, 'Special:' ); }
	}
}
namespace MediaWiki\Revision {
	use MediaWiki\Title\Title;
	use MediaWiki\User\UserIdentityValue;

	class RevisionLookup {
		public int $reads = 0;
		public array $first = [];
		public function getFirstRevision( Title $title ): ?RevisionRecord {
			$this->reads++;
			return $this->first[$title->getId()] ?? null;
		}
		public function getRevisionByTitle( Title $title ): object {
			if ( $title->getPrefixedDBkey() !== 'VerifiedPages' ) {
				throw new \RuntimeException( 'Unexpected configuration page' );
			}
			return new class {
				public function getId(): int { return 200000; }
				public function getContent(): self { return $this; }
				public function serialize(): string { return '[[Checked article]]'; }
			};
		}
	}
	class RevisionRecord {
		public const FOR_PUBLIC = 1;
		public function __construct( private int $id, private ?string $author ) {}
		public function getId(): int { return $this->id; }
		public function getUser( int $audience ): ?UserIdentityValue {
			if ( $audience !== self::FOR_PUBLIC ) {
				throw new \RuntimeException( 'Only public attribution may affect the banner' );
			}
			return $this->author === null ? null : new UserIdentityValue( 0, $this->author );
		}
	}
}
namespace MediaWiki\Output {
	use MediaWiki\Title\Title;

	class OutputPage {
		public array $modules = [];
		public array $vars = [];
		public function __construct( private ?Title $title ) {}
		public function getTitle(): ?Title { return $this->title; }
		public function getHTML(): string { return ''; }
		public function addModules( string $name ): void { $this->modules[] = $name; }
		public function addJsConfigVars( array $vars ): void { $this->vars += $vars; }
	}
}
namespace MediaWiki\Skin {
	class Skin {
		public function getSkinName(): string { return 'eqlimmersive'; }
	}
}
namespace Wikimedia\Rdbms { interface IConnectionProvider {} }
namespace {
	use EQLClientData\ConfigRepository;
	use EQLClientData\Hooks;
	use MediaWiki\Config\HashConfig;
	use MediaWiki\Output\OutputPage;
	use MediaWiki\Revision\RevisionLookup;
	use MediaWiki\Revision\RevisionRecord;
	use MediaWiki\Skin\Skin;
	use MediaWiki\Title\Title;
	use MediaWiki\Title\TitleFactory;
	use Wikimedia\ObjectCache\HashBagOStuff;
	use Wikimedia\ObjectCache\WANObjectCache;
	use Wikimedia\Rdbms\IConnectionProvider;

	require __DIR__ . '/../includes/AutoLoader.php';
	require __DIR__ . '/../extensions/EQLClientData/includes/ConfigRepository.php';
	require __DIR__ . '/../extensions/EQLClientData/includes/Hooks.php';

	$module = 'skins.EQLImmersive.verification';
	$manifest = json_decode(
		file_get_contents( __DIR__ . '/../extensions/EQLClientData/extension.json' ),
		true, 512, JSON_THROW_ON_ERROR
	);
	$config = new HashConfig( array_map( static fn ( $option ) => $option['value'], $manifest['config'] ) );
	$config->set( 'EQLClientDataEnableVerification', true );
	$config->set( 'EQLClientDataVerificationModuleName', $module );
	$history = new RevisionLookup();
	$cache = new WANObjectCache( [ 'cache' => new HashBagOStuff() ] );
	$repo = new ConfigRepository(
		$history, new TitleFactory(), $cache, new class implements IConnectionProvider {}, $config
	);
	$hooks = new Hooks( $repo, $config );
	$checks = 0;
	$expect = static function ( Title $title, bool $banner, ?bool $verified = false, int $reads = 1 )
		use ( $hooks, $module, $history, &$checks ): void {
		$before = $history->reads;
		$out = new OutputPage( $title );
		$hooks->onBeforePageDisplay( $out, new Skin() );
		$expected = [ $banner ? [ $module ] : [], $verified, $reads ];
		$actual = [ $out->modules, $out->vars['wgEQLPageVerified'] ?? null, $history->reads - $before ];
		if ( $actual !== $expected ) {
			throw new RuntimeException(
				$title->getPrefixedDBkey() . ' expected modules, verified state and history reads ' .
				json_encode( $expected ) . ', got ' . json_encode( $actual )
			);
		}
		$checks++;
	};

	$history->first = [
		2 => new RevisionRecord( 123941, 'P99Wiki>Contributor' ),
		3 => new RevisionRecord( 100, 'imported>Contributor' ),
		4 => new RevisionRecord( 101, 'Local editor' ),
		5 => new RevisionRecord( 123942, 'imported>Contributor' ),
		6 => new RevisionRecord( 102, 'OtherWiki>Contributor' ),
		7 => new RevisionRecord( 103, null ),
		8 => new RevisionRecord( 104, 'P99Wiki>Contributor' ),
		10 => new RevisionRecord( 200001, 'Local editor' ),
		11 => new RevisionRecord( 200002, 'P99Wiki>Contributor' )
	];
	$expect( new Title( 2, 'P99_article' ), true );
	$expect( new Title( 2, 'Moved_article' ), true, false, 0 );
	$expect( new Title( 3, 'Dump_import' ), true );
	$expect( new Title( 3, 'Dump_import', '20260602000000' ), true );
	$expect( new Title( 4, 'Local_during_import' ), false );
	$expect( new Title( 4, 'Local_during_import' ), false, false, 0 );
	$expect( new Title( 5, 'Later_import' ), false );
	$expect( new Title( 6, 'Other_source' ), false );
	$expect( new Title( 7, 'Hidden_author' ), false );
	$expect( new Title( 8, 'Checked_article' ), false, true, 0 );
	$expect( new Title( 9, 'Missing_history' ), false );
	$expect( new Title( 0, 'Missing_page' ), false, false, 0 );
	$expect( new Title( 0, 'Special:Version' ), false, true, 0 );
	$history->first[2] = new RevisionRecord( 123941, null );
	$expect( new Title( 2, 'Moved_article', '20260602000000' ), false );
	$expect( new Title( 10, 'Dump_import' ), false );
	$expect( new Title( 11, 'Later_P99_import' ), false );
	$config->set( 'EQLClientDataVerificationModuleName', '' );
	$expect( new Title( 12, 'Disabled_module' ), false, false, 0 );
	$config->set( 'EQLClientDataVerificationModuleName', $module );
	$config->set( 'EQLClientDataEnableVerification', false );
	$expect( new Title( 13, 'Disabled_feature' ), false, null, 0 );
	echo "Verification banner passed $checks synthetic cases.\n";
}

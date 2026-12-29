<?php
// Render the real equipment table with synthetic Itempage content, without a wiki.
namespace MediaWiki\Title {
	class Title {
		public function __construct( public string $name ) {}
		public static function newFromText( $name ) { return new self( $name ); }
		public static function makeTitle( $namespace, $name ) { return new self( $name ); }
		public function getText() { return $this->name; }
		public function getDBkey() { return $this->name; }
	}
}

namespace MediaWiki {
	class MediaWikiServices {
		public static array $items;
		public static function getInstance() { return new self(); }
		public function getDBLoadBalancer() { return $this; }
		public function getConnection( $role ) { return $this; }
		public function addQuotes( $value ) { return "'$value'"; }
		public function select() {
			$id = 0;
			foreach ( self::$items as $name => $stats ) {
				yield (object)[ 'page_id' => ++$id, 'page_namespace' => NS_MAIN, 'page_title' => $name ];
			}
		}
		public function getConnectionProvider() { return $this; }
		public function getReplicaDatabase() { return $this; }
		public function newSelectQueryBuilder() {
			return new class {
				private array $ids;
				public function select( $columns ) { return $this; }
				public function from( $table ) { return $this; }
				public function join( $table, $alias, $condition ) { return $this; }
				public function where( $conditions ) { $this->ids = $conditions['cl_from']; return $this; }
				public function caller( $name ) { return $this; }
				public function fetchResultSet() {
					$items = array_values( MediaWikiServices::$items );
					foreach ( $this->ids as $id ) {
						$stats = $items[$id - 1];
						$category = $stats['category'] ?? null;
						if ( !$category && preg_match( '/^\{\{([^{}]+ Era)\}\}$/', $stats['prefix'] ?? '', $m ) ) {
							$category = $m[1];
						}
						if ( $category ) {
							yield (object)[ 'cl_from' => $id, 'lt_title' => str_replace( ' ', '_', $category ) ];
						}
					}
				}
			};
		}
		public function getWikiPageFactory() { return $this; }
		public function newFromTitle( $title ) {
			return new class( self::$items[$title->getText()] ) {
				public function __construct( private string|array $stats ) {}
				public function getContent() { return $this; }
				public function getText() {
					$stats = is_array( $this->stats ) ? $this->stats : [ 'block' => $this->stats ];
					return ( $stats['prefix'] ?? '' ) . '{{Itempage|statsblock=' . $stats['block'] . '}}';
				}
			};
		}
	}
}

namespace {
	if ( PHP_SAPI !== 'cli' ) {
		exit;
	}
	const DB_REPLICA = 1;
	const NS_MAIN = 0;
	const NS_CATEGORY = 14;
	class SpecialPage {
		public function __construct( $name ) {}
	}
	require __DIR__ . '/../extensions/ClassSlotEquip/ClassSlotEquip_body.php';
	\MediaWiki\MediaWikiServices::$items = json_decode( stream_get_contents( STDIN ), true, 512, JSON_THROW_ON_ERROR );
	$render = new ReflectionMethod( ClassSlotEquip::class, 'buildEquipmentListWikitext' );
	if ( ( $argv[1] ?? '' ) === 'guest' ) {
		echo $render->invoke( new ClassSlotEquip(), [ 'Warrior' ], $argv[2] ?? 'Head', $argv[3] ?? '', '', null, true );
		exit;
	}
	if ( ( $argv[1] ?? '' ) !== 'compare' ) {
		echo $render->invoke( new ClassSlotEquip(), [ 'Warrior' ], 'Any' );
		exit;
	}
	require __DIR__ . '/../extensions/ClassSlotEquip/EquipmentComparison.php';
	$comparison = new EquipmentComparison( new class {
		private array $data = [];
		public function makeKey( ...$keys ) { return implode( ':', $keys ); }
		public function get( $key ) { return $this->data[$key] ?? false; }
		public function set( $key, $value, $ttl ) { $this->data[$key] = $value; }
	} );
	echo $render->invoke( new ClassSlotEquip(), [ 'Warrior' ], $argv[2] ?? 'Head', $argv[3] ?? '', '', $comparison, true );
	echo $comparison->render();
}

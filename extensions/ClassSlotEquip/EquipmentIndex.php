<?php
declare( strict_types = 1 );

use MediaWiki\MediaWikiServices;
use MediaWiki\Revision\RevisionRecord;
use MediaWiki\Revision\SlotRecord;

/**
 * Cache only projections of the public main slot, never HTML, user choices,
 * account data, category membership, or a particular search. One row per page.
 * A changed revision replaces that page alone. The index is disposable.
 */
final class EquipmentIndex {
	private ?PDO $db = null;

	public function __construct( string $directory, string $root, string $wiki ) {
		if ( !$directory || !$root ) { return; }
		$dir = realpath( $directory );
		$web = realpath( $root );
		if ( !$dir || !$web || !is_writable( $dir ) ||
			str_starts_with( $dir . DIRECTORY_SEPARATOR, $web . DIRECTORY_SEPARATOR ) ) { return; }
		$path = $dir . '/equipment-v1-' . substr( hash( 'sha256', $wiki ), 0, 16 ) . '.sqlite';
		try {
			$db = new PDO( 'sqlite:' . $path, null, null, [ PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION ] );
			$db->exec( 'PRAGMA busy_timeout=60' );
			$db->exec( 'CREATE TABLE IF NOT EXISTS items (page INTEGER PRIMARY KEY, rev INTEGER, data TEXT)' );
			$this->db = $db;
		} catch ( Throwable $e ) {
			// A missing SQLite driver or unavailable cache must not block a search.
		}
	}

	public static function forWiki( MediaWikiServices $services ): self {
		global $IP;
		return new self( (string)$services->getMainConfig()->get( 'CacheDirectory' ), $IP,
			(string)$services->getMainConfig()->get( 'DBname' ) . ':' . $services->getMainConfig()->get( 'DBprefix' ) );
	}

	/** @param int[] $revisions page_id => current public page_latest */
	public function get( array $revisions, callable $load ): array {
		$result = [];
		foreach ( array_chunk( $revisions, 250, true ) as $batch ) {
			$missing = $batch;
			if ( $this->db ) {
				try {
					$ids = implode( ',', array_map( 'intval', array_keys( $batch ) ) );
					$rows = $this->db->query( "SELECT page, rev, data FROM items WHERE page IN ($ids)" );
					foreach ( $rows as $row ) {
						$id = (int)$row['page'];
						if ( (int)$row['rev'] !== $batch[$id] ) { continue; }
						$item = json_decode( $row['data'], true );
						if ( !is_array( $item ) ) { continue; }
						$result[$id] = $item;
						unset( $missing[$id] );
					}
					$rows->closeCursor();
				} catch ( Throwable $e ) {
					$this->db = null;
				}
			}
			if ( !$missing ) { continue; }

			// Never hold a cache lock while reading or parsing wiki pages.
			$fresh = $load( $missing );
			$result += $fresh;
			if ( !$this->db || !$fresh ) { continue; }
			try {
				$this->db->beginTransaction();
				$write = $this->db->prepare( 'INSERT OR REPLACE INTO items (page, rev, data) VALUES (?, ?, ?)' );
				foreach ( $fresh as $id => $item ) {
					$json = json_encode( $item, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR );
					if ( strlen( $json ) <= 65536 ) { $write->execute( [ $id, $missing[$id], $json ] ); }
				}
				$this->db->commit();
			} catch ( Throwable $e ) {
				if ( $this->db->inTransaction() ) { $this->db->rollBack(); }
				$this->db = null;
			}
		}
		return $result;
	}

	/** Read exactly the requested revisions in batches, even with a cold or disabled index. */
	public static function project( MediaWikiServices $services, array $missing, callable $project ): array {
		$store = $services->getRevisionStore();
		$db = $services->getConnectionProvider()->getReplicaDatabase();
		$rows = $store->newSelectQueryBuilder( $db )->joinComment()->joinPage()->joinUser()
			->where( [ 'rev_id' => array_values( $missing ), 'rev_id = page_latest' ] )
			->caller( __METHOD__ )->fetchResultSet();
		$records = $store->newRevisionsFromBatch( $rows, [ 'content' => true ] )->getValue();
		$items = [];
		foreach ( $missing as $id => $rev ) {
			$record = $records[$rev] ?? null;
			if ( !$record || $record->getPageId() !== $id ) { continue; }
			$content = $record->getContent( SlotRecord::MAIN, RevisionRecord::FOR_PUBLIC );
			if ( $content && method_exists( $content, 'getText' ) ) {
				$items[$id] = $project( $content->getText() );
			}
		}
		return $items;
	}
}

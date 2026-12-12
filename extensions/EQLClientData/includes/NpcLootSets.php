<?php

declare( strict_types = 1 );

namespace EQLClientData;

use EqlNpcLootWikitext;
use MediaWiki\Permissions\PermissionManager;
use MediaWiki\Revision\RevisionLookup;
use MediaWiki\Revision\RevisionRecord;
use MediaWiki\Title\TitleFactory;
use MediaWiki\User\UserFactory;
use Wikimedia\Rdbms\IConnectionProvider;
use Wikimedia\Rdbms\IDBAccessObject;
use Wikimedia\Rdbms\RawSQLExpression;

/** Optional display hints for one page of NPC observations. Never expands a set into drops. */
final class NpcLootSets {
	private const TREASURES = [
		'Classic_Mid-Tier_Treasures', 'Classic_High_Tier_Treasures', 'Classic_Raid_Tier_Treasures'
	];
	private const MAX_PAGES = 32;
	private const MAX_BYTES = 65536;

	public function __construct(
		private readonly IConnectionProvider $dbProvider,
		private readonly TitleFactory $titles,
		private readonly RevisionLookup $revisions,
		private readonly PermissionManager $permissions,
		private readonly UserFactory $users
	) {
	}

	public function annotate( array $rows ): array {
		if ( !$rows || !class_exists( EqlNpcLootWikitext::class ) ) {
			return $rows;
		}
		try {
			// The pool already normalizes first-letter case and spaces, including raw names.
			$keys = array_map( static fn ( $row ) => str_replace( ' ', '_', $row['itemTitle'] ?? $row['item'] ), $rows );
			$sets = $this->memberships( $keys );
			foreach ( $keys as $index => $key ) {
				if ( isset( $sets[$key] ) ) {
					$rows[$index]['lootSet'] = $sets[$key];
				}
			}
		} catch ( \Throwable $error ) {
			// A failed optional wiki lookup must leave the original pool usable.
			wfDebugLog( 'EQLClientData', 'NPC loot set lookup failed: ' . get_class( $error ) );
		}
		return $rows;
	}

	private function memberships( array $keys ): array {
		$db = $this->dbProvider->getReplicaDatabase();
		// Category:Armor Sets includes the weapon sets. Backlinks also include prose,
		// crafting materials and navigation, so use them only to narrow the public reads.
		$equipment = $db->newSelectQueryBuilder()->select( 'cl_from' )
			->from( 'categorylinks' )->join( 'linktarget', null, 'cl_target_id = lt_id' )
			->where( [ 'lt_namespace' => NS_CATEGORY, 'lt_title' => 'Armor_Sets' ] );
		$catalog = $db->orExpr( [
			'page_title' => self::TREASURES,
			new RawSQLExpression( 'page_id IN (' . $equipment->getSQL() . ')' )
		] );
		$candidates = [];
		// Simple lists use links. Some item transclusions link to a different display title.
		foreach ( [ 'pagelinks' => 'pl', 'templatelinks' => 'tl' ] as $table => $prefix ) {
			$pages = $db->newSelectQueryBuilder()->select( [ 'page_title', 'page_latest' ] )->distinct()
				->from( 'linktarget' )->join( $table, null, "{$prefix}_target_id = lt_id" )
				->join( 'page', null, "page_id = {$prefix}_from" )
				->where( [ 'lt_namespace' => NS_MAIN, 'lt_title' => $keys,
					'page_namespace' => NS_MAIN, 'page_is_redirect' => 0 ] )
				->where( $catalog )->where( $db->expr( 'page_len', '<=', self::MAX_BYTES ) )
				->limit( self::MAX_PAGES + 1 )->setMaxExecutionTime( 1000 )
				->caller( __METHOD__ )->fetchResultSet();
			foreach ( $pages as $page ) {
				$candidates[$page->page_title] = $page;
				if ( count( $candidates ) > self::MAX_PAGES ) {
					return [];
				}
			}
		}

		ksort( $candidates, SORT_STRING );
		$reader = $this->users->newAnonymous();
		$sets = [];
		foreach ( $candidates as $page ) {
			$title = $this->titles->makeTitleSafe( NS_MAIN, $page->page_title );
			if ( !$title || !$this->permissions->userCan( 'read', $reader, $title, PermissionManager::RIGOR_SECURE ) ) {
				continue;
			}
			$revision = $this->revisions->getRevisionByTitle( $title, 0, IDBAccessObject::READ_LATEST );
			if ( !$revision || $revision->getId() !== (int)$page->page_latest ) {
				continue;
			}
			$content = $revision->getContent( 'main', RevisionRecord::FOR_PUBLIC );
			if ( !$content || $content->getModel() !== 'wikitext' ) {
				continue;
			}
			$name = $title->getText();
			$members = EqlNpcLootWikitext::displaySetItems( $content->getText(), $name );
			foreach ( $members as $member ) {
				$key = str_replace( ' ', '_', EqlNpcLootWikitext::templateInvocationKey( $member ) );
				// Duplicate catalogs exist. Prefer the dedicated "Armor Set" title, then title order.
				if ( !isset( $sets[$key] ) ||
					( str_ends_with( $name, ' Armor Set' ) && !str_ends_with( $sets[$key], ' Armor Set' ) ) ) {
					$sets[$key] = $name;
				}
			}
		}
		return $sets;
	}
}

<?php
/**
 * Read-only source for the reviewed scroll reference in EQLClientData and Eye of Zomm.
 * Run with maintenance/run.php from a private path. STDOUT is JSON, diagnostics go to STDERR.
 */
use MediaWiki\MediaWikiServices;
use MediaWiki\Title\Title;
use MediaWiki\Revision\RevisionRecord;

if ( PHP_SAPI !== 'cli' || !defined( 'MEDIAWIKI' ) ) { exit( 1 ); }

final class BuildSpellLootLevels extends Maintenance {
    public function execute() {
        $services = MediaWikiServices::getInstance();
        $reader = $services->getUserFactory()->newAnonymous();
        $db = $services->getDBLoadBalancer()->getConnection( DB_REPLICA );
        $pages = [];
        foreach ( [
            [ 'templatelinks', 'tl', NS_TEMPLATE, [ 'Spellpage', 'Spellpagesmart' ] ],
            [ 'categorylinks', 'cl', NS_CATEGORY, [ 'Spells' ] ],
        ] as [ $table, $prefix, $namespace, $titles ] ) {
            $rows = $db->select( [ 'page', $table, 'linktarget' ], [ 'page_title', 'page_latest' ], [
                'page_namespace' => NS_MAIN, 'page_is_redirect' => 0,
                'lt_namespace' => $namespace, 'lt_title' => $titles,
            ], __METHOD__, [ 'DISTINCT', 'ORDER BY' => 'page_title', 'LIMIT' => 5001 ], [
                $table => [ 'JOIN', $prefix . '_from = page_id' ],
                'linktarget' => [ 'JOIN', $prefix . '_target_id = lt_id' ],
            ] );
            foreach ( $rows as $row ) { $pages[$row->page_title] = (int)$row->page_latest; }
        }
        if ( !$pages || count( $pages ) > 5000 ) { $this->fatalError( 'Unexpected number of spell candidates.' ); }

        $entries = $conflicts = $missing = $candidates = [];
        foreach ( $pages as $key => $id ) {
            $title = Title::makeTitleSafe( NS_MAIN, $key );
            if ( !$title || !$services->getPermissionManager()->userCan( 'read', $reader, $title ) ) { continue; }
            usleep( 25000 );
            $revision = $services->getWikiPageFactory()->newFromTitle( $title )->getRevisionRecord();
            $content = $revision ? $revision->getContent( 'main', RevisionRecord::FOR_PUBLIC ) : null;
            if ( !$content || $revision->getId() !== $id || $content->getModel() !== 'wikitext' ||
                !method_exists( $content, 'getText' ) || strlen( $content->getText() ) > 524288 ) {
                $this->fatalError( 'A candidate changed during collection or could not be read.' );
            }
            $page = $title->getText();
            $source = preg_replace( '~<!--.*?-->|<(nowiki|pre|syntaxhighlight)\b[^>]*>.*?</\1>~is', '', $content->getText() );
            if ( !preg_match( '/\{\{\s*Spellpage(?:smart)?\s*\|/i', $source, $match, PREG_OFFSET_CAPTURE ) ) { continue; }
            $body = substr( $source, $match[0][1] );
            $name = self::field( $body, 'spellname' ) ?: $page;
            $name = preg_replace( '/^Spell:\s*/i', '', $name );
            $classes = self::field( $body, 'classes' );
            if ( !preg_match( '/^[\pL\pN][\pL\pN\pM \x27\x60’".+&:()-]*$/uD', $name ) ||
                !preg_match_all( '/\[\[[^]\r\n]+\]\]\s*-\s*Level\s+([1-9]|[1-5][0-9]|6[0-5])\b/i', $classes, $m ) ||
                count( $m[1] ) !== preg_match_all( '/\bLevel\b/i', $classes ) ) {
                if ( preg_match( '/\bLevel\s+\d/i', $classes ) ) { $missing[] = $page; }
                continue;
            }
            $levels = array_map( 'intval', $m[1] );
            $canonical = preg_replace( '/^Spell:\s*/i', '', $page );
            $names = [ $canonical, $name ];
            // Verified article redirects used in authored or observed loot.
            if ( $page === 'Wind of Tishanian' ) { $names[] = 'Wind of Tashanian'; }
            if ( $page === 'Nature Walkers Behest' ) { $names[] = "Nature Walker's Behest"; }
            foreach ( $names as $label ) {
                foreach ( [ $label, str_replace( [ "\x60", '’' ], "'", $label ) ] as $alias ) {
                    $candidates['Spell: ' . $alias][$page] = [
                        'min' => min( $levels ), 'max' => max( $levels ), 'wikiTitle' => $page,
                    ];
                }
            }
        }
        foreach ( $candidates as $scroll => $options ) {
            // A literal article name outranks another page's reused template label.
            $exact = $options[substr( $scroll, 7 )] ?? null;
            if ( !$exact && count( $options ) > 1 ) { $conflicts[$scroll] = array_keys( $options );continue; }
            $entries[$scroll] = $exact ?? reset( $options );
        }
        ksort( $entries, SORT_STRING );
        fwrite( STDERR, json_encode( [ 'candidates' => count( $pages ), 'indexed' => count( $entries ),
            'conflicts' => $conflicts, 'missing' => $missing ], JSON_THROW_ON_ERROR ) . "\n" );
        $lines = [];
        foreach ( $entries as $name => $entry ) {
            $lines[] = '  ' . json_encode( $name, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE ) . ': ' .
                json_encode( $entry, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE );
        }
        $this->output( "{\n" . implode( ",\n", $lines ) . "\n}\n" );
    }

    private static function field( string $body, string $name ): string {
        return preg_match( '/^\h*\|\h*' . $name . '\h*=(.*?)(?=^\h*\||\}\})/ims', $body, $m ) ? trim( $m[1] ) : '';
    }
}
return BuildSpellLootLevels::class;

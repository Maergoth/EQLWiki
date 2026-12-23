<?php
declare( strict_types = 1 );

namespace EQLClientData;

use PDO;

/** Private 24-hour report for the administrator view of Special:ApiKeys. */
final class SignedAppReport {
    /** Keep the legacy profile key and separate apps sharing the same signing key. */
    public static function group( array $row ): string {
        return $row['app'] === null ? $row['profile'] : $row['app'] . ':' . $row['profile'];
    }

    public static function summarize( PDO $db, int $now ): array {
        // Use the same read snapshot for all totals and contact rows while calls arrive.
        $db->beginTransaction();
        try {
            return self::read( $db, $now );
        } finally {
            $db->commit();
        }
    }

    private static function read( PDO $db, int $now ): array {
        $day = $now - 86400;
        $hour = $now - 3600;
        // During deployment an unmigrated registry can still show original profile counts.
        $columns = $db->query( 'PRAGMA table_info(calls)' )->fetchAll( PDO::FETCH_COLUMN, 1 );
        $source = in_array( 'app', $columns, true ) ? 'calls' :
            '(SELECT profile, seen, account, NULL app, NULL username, NULL ip, NULL linked FROM calls)';

        $q = $db->prepare( 'SELECT COUNT(*) calls, COUNT(DISTINCT profile) profiles FROM calls WHERE seen > ?' );
        $q->execute( [ $hour ] );
        $total = $q->fetch( PDO::FETCH_ASSOC );

        $q = $db->prepare( "SELECT app, COUNT(DISTINCT profile) profiles, SUM(seen > ?) hour,
                COUNT(*) day, MAX(seen) last
            FROM $source WHERE seen > ? GROUP BY app ORDER BY hour DESC, day DESC, app LIMIT 100" );
        $q->execute( [ $hour, $day ] );
        $apps = $q->fetchAll( PDO::FETCH_ASSOC );

        $q = $db->prepare( "SELECT app, profile, SUM(recent) hour, SUM(n) day, MAX(n) peak, MAX(last_seen) last FROM (
            SELECT app, profile, COUNT(*) n, SUM(seen > ?) recent, MAX(seen) last_seen
            FROM $source WHERE seen > ? GROUP BY app, profile, seen / 60
        ) GROUP BY app, profile ORDER BY hour DESC, day DESC, app, profile LIMIT 100" );
        $q->execute( [ $hour, $day ] );
        $rows = $q->fetchAll( PDO::FETCH_ASSOC );

        $accounts = [];
        if ( $rows ) {
            // Match both fields, including the NULL app on legacy calls. A shared profile
            // must never attach another app's accounts or addresses to a report row.
            $pairs = implode( ',', array_fill( 0, count( $rows ), '(?, ?)' ) );
            $params = [];
            foreach ( $rows as $row ) {
                $params[] = $row['app'];
                $params[] = $row['profile'];
            }
            $q = $db->prepare( "WITH selected(app, profile) AS (VALUES $pairs)
                SELECT c.app, c.profile, c.account, c.linked, c.username, c.ip, COUNT(*) hits, MAX(c.seen) last
                FROM selected s JOIN $source c ON c.profile = s.profile AND c.app IS s.app
                WHERE c.seen > ? GROUP BY c.app, c.profile, c.account, c.linked, c.username, c.ip
                ORDER BY last DESC, hits DESC LIMIT 500" );
            $q->execute( [ ...$params, $day ] );
            $q->setFetchMode( PDO::FETCH_ASSOC );
            foreach ( $q as $row ) {
                $accounts[self::group( $row )][] = $row;
            }
        }
        return $total + [ 'apps' => $apps, 'rows' => $rows, 'accounts' => $accounts ];
    }
}

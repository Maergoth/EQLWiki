<?php
declare( strict_types = 1 );

namespace EQLClientData;

/**
 * One bounded file per used key. A slot holds the UTC minute and count, both
 * unsigned 32-bit integers. No account fields, request data or credential.
 */
final class AppKeyUsage {
    private const MINUTES = 1440;

    public static function record( string $dir, int $id, int $now ): void {
        $minute = intdiv( $now, 60 );
        $path = $dir . '/usage-' . $id;
        $file = @fopen( $path, 'c+b' );
        if ( !$file ) {
            return;
        }
        try {
            // A busy counter must never stall an API response.
            if ( !flock( $file, LOCK_EX | LOCK_NB ) ) {
                return;
            }
            $offset = ( $minute % self::MINUTES ) * 8;
            if ( fseek( $file, $offset ) !== 0 ) {
                return;
            }
            $record = fread( $file, 8 );
            $old = strlen( $record ) === 8 ? unpack( 'Nminute/Ncount', $record ) : null;
            if ( $old && $old['minute'] > $minute ) {
                return;
            }
            $count = $old && $old['minute'] === $minute ? $old['count'] : 0;
            if ( fseek( $file, $offset ) === 0 ) {
                fwrite( $file, pack( 'NN', $minute, $count + 1 ) );
            }
        } finally {
            fclose( $file );
        }
    }

    public static function summary( string $dir, int $id, int $now ): array {
        $current = intdiv( $now, 60 );
        $result = [ 'hour' => 0, 'day' => 0, 'peak' => 0, 'peakAt' => 0, 'last' => 0 ];
        $file = @fopen( $dir . '/usage-' . $id, 'rb' );
        if ( !$file ) {
            return $result;
        }
        try {
            if ( !flock( $file, LOCK_SH | LOCK_NB ) ) {
                return $result;
            }
            $data = fread( $file, self::MINUTES * 8 );
        } finally {
            fclose( $file );
        }
        $size = strlen( $data );
        for ( $i = 0; $i + 8 <= $size; $i += 8 ) {
            $slot = unpack( 'Nminute/Ncount', $data, $i );
            $minute = $slot['minute'];
            if ( $minute <= $current - self::MINUTES || $minute > $current ) {
                continue;
            }
            $result['last'] = max( $result['last'], $minute * 60 );
            $result['day'] += $slot['count'];
            if ( $minute > $current - 60 ) {
                $result['hour'] += $slot['count'];
            }
            if ( $slot['count'] > $result['peak'] || ( $slot['count'] === $result['peak'] && $minute * 60 > $result['peakAt'] ) ) {
                $result['peak'] = $slot['count'];
                $result['peakAt'] = $minute * 60;
            }
        }
        return $result;
    }
}

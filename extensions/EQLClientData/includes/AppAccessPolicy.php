<?php
declare( strict_types = 1 );

namespace EQLClientData;

/** Local service restrictions. An app label can only refuse a request, never authorize one. */
final class AppAccessPolicy {
    private array $blocked = [];

    public function __construct( array $names ) {
        foreach ( $names as $name ) {
            $normalized = self::normalize( $name );
            if ( $normalized !== '' ) {
                $this->blocked[$normalized] = true;
            }
        }
    }

    private static function normalize( string $name ): string {
        return str_replace( [ ' ', '-', '_', '.' ], '', strtolower( $name ) );
    }

    public function blocksName( string $name ): bool {
        return isset( $this->blocked[self::normalize( $name )] );
    }

    /** Match whole product tokens, never a substring in a URL, username or key label. */
    public function blocksHeaders( string $agent, string $apiAgent, string $device ): bool {
        // The context request and v2 envelope both put the app in the second field.
        // This check cannot grant access. Normal signature validation remains mandatory.
        if ( preg_match( '~^(?:v2|context)\.([a-z0-9-]{1,64})\.~i', $device, $match ) &&
            $this->blocksName( $match[1] )
        ) {
            return true;
        }
        foreach ( [ $agent, $apiAgent ] as $value ) {
            preg_match_all( '~(?:^|[\s,])([a-z0-9][a-z0-9._+-]{0,63})(?=/|[\s,]|$)~i', $value, $matches );
            foreach ( $matches[1] as $product ) {
                if ( $this->blocksName( $product ) ) {
                    return true;
                }
            }
        }
        return false;
    }
}

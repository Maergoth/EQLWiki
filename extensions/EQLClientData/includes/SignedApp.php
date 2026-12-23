<?php
declare( strict_types = 1 );

namespace EQLClientData;

/**
 * Request attribution, never an account credential. Even a linked name proves
 * only a recent userinfo sync. Anyone may choose the same application slug.
 */
final class SignedApp {
    private const SLUG = '~^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$~D';
    private const LINK_TTL = 900;

    private function __construct(
        public readonly string $app,
        public readonly string $username,
        public readonly string $ip,
        public readonly ?int $linked
    ) {}

    private static function encode( string $bytes ): string {
        return rtrim( strtr( base64_encode( $bytes ), '+/', '-_' ), '=' );
    }

    private static function decode( string $text ): string {
        $bytes = base64_decode( strtr( $text, '-_', '+/' ), true );
        return $bytes !== false && self::encode( $bytes ) === $text ? $bytes : '';
    }

    private static function tag( string $secret, string $data, string $app, string $pub, string $name, string $ip ): string {
        return hash_hmac( 'sha256', implode( "\n", [
            'EQL-LOGIN-LINK-2', $data, $app, $pub, self::encode( $name ), self::encode( $ip ),
        ] ), $secret, true );
    }

    /** Only on the existing, isolated userinfo handshake. No guest gets a link. */
    public static function context( $request, string $header, $user, int $now, string $secret ): void {
        $parts = explode( '.', $header, 4 );
        if ( count( $parts ) !== 3 || $parts[0] !== 'context' ||
            !preg_match( self::SLUG, $parts[1] ) || !AppDevice::publicKey( $parts[2] )
        ) {
            return;
        }
        [ , $app, $public ] = $parts;
        $ip = $request->getIP();
        if ( !filter_var( $ip, FILTER_VALIDATE_IP ) ) {
            return;
        }
        $response = $request->response();
        $response->header( 'X-EQL-Device-IP: ' . $ip );
        $response->header( 'Access-Control-Expose-Headers: X-EQL-Device-IP', false );
        if ( $user->isNamed() && $secret !== '' ) {
            $data = $user->getId() . ':' . ( $now + self::LINK_TTL );
            $tag = self::tag( $secret, $data, $app, $public, $user->getName(), $ip );
            $response->header( 'X-EQL-Device-Link: ' . self::encode( $data . ':' . $tag ) );
        }
    }

    /** Called only after the profile signature over all four fields has verified. */
    public static function identify(
        array $fields, string $pub, $request, $user, int $now, string $secret
    ): self|string {
        [ $app, $encodedName, $encodedIp, $link ] = $fields;
        $name = self::decode( $encodedName );
        $ip = self::decode( $encodedIp );
        if ( !preg_match( self::SLUG, $app ) || strlen( $name ) > 255 ||
            !preg_match( '~[\pL\pN]~u', $name ) || preg_match( '~^\s|\s$|\pC~u', $name ) ||
            filter_var( $name, FILTER_VALIDATE_IP ) ||
            !filter_var( $ip, FILTER_VALIDATE_IP ) ||
            ( $user->isNamed() && $user->getName() !== $name )
        ) {
            return 'invalid';
        }
        if ( $ip !== $request->getIP() ) {
            return 'ip-changed';
        }
        $linked = null;
        if ( $link !== '-' ) {
            $parts = explode( ':', self::decode( $link ), 3 );
            if ( $secret === '' || count( $parts ) !== 3 ||
                !ctype_digit( $parts[0] ) || !ctype_digit( $parts[1] ) ||
                (int)$parts[0] <= 0 || (int)$parts[1] <= $now ||
                ( $user->isNamed() && (int)$parts[0] !== $user->getId() ) ||
                !hash_equals( self::tag( $secret, $parts[0] . ':' . $parts[1], $app, $pub, $name, $ip ), $parts[2] )
            ) {
                return 'stale-link';
            }
            if ( !$user->isNamed() ) {
                $linked = (int)$parts[0];
            }
        }
        return new self( $app, $name, $ip, $linked );
    }

    /**
     * One policy point for attributed apps. No per-app restrictions today.
     * Only MediaWiki can establish permissions or authenticate a user.
     */
    public function allowsPublicRead( $module ): bool {
        if ( !self::publicModule( $module ) ) {
            return false;
        }
        if ( $module->getModuleName() === 'query' ) {
            $params = $module->extractRequestParams();
            if ( array_intersect( [ 'tokens', 'authmanagerinfo', 'userinfo' ], $params['meta'] ?? [] ) ) {
                return false;
            }
            // ApiQuery::isWriteMode checks list, meta and prop but skips generators.
            $generator = $module->getRequest()->getVal( 'generator' );
            if ( $generator !== null &&
                !self::publicModule( $module->getModuleManager()->getModule( $generator, null, true ) )
            ) {
                return false;
            }
        }
        return true;
    }

    private static function publicModule( $module ): bool {
        return $module && !$module->isInternal() && !$module->isWriteMode() && $module->needsToken() === false;
    }
}

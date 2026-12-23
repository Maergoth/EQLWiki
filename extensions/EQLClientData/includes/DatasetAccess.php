<?php
declare( strict_types = 1 );

namespace EQLClientData;

/** Independent of the public API deadline, browser hints and declared app names. */
final class DatasetAccess {
    public static function identify( $request, $user, $config, $users, string $path, int $now ): array|string {
        $dir = $config->get( 'EQLClientDataAppKeyDirectory' );
        $token = $request->getHeader( AppKeyHook::HEADER );
        $device = $request->getHeader( AppDevice::HEADER );
        $policy = new AppAccessPolicy( array_merge(
            $config->get( 'EQLClientDataBlockedApps' ), $config->get( 'EQLClientDataBlockedCrawlers' )
        ) );
        if ( $request->getProtocol() !== 'https' || $request->getMethod() !== 'GET' ||
            $policy->blocksHeaders( (string)$request->getHeader( 'User-Agent' ),
                (string)$request->getHeader( 'Api-User-Agent' ), (string)$device ) ) {
            return 'blocked';
        }
        if ( !$dir ) {
            return 'unavailable';
        }
        if ( $token !== false && $device !== false ) {
            return 'invalid';
        }
        if ( $token !== false ) {
            if ( !preg_match( '/^eql1_[0-9a-f]{64}$/D', (string)$token ) ) {
                return 'invalid';
            }
            $id = ( new AppKeyRegistry( $dir ) )->lookup( $token, $app, $account );
            if ( !$id || !$account || !$app ) {
                return 'invalid';
            }
            $credential = 'Key ' . $id;
        } elseif ( $device !== false ) {
            // Each GET has its own short-lived, single-use proof bound to this
            // exact URL, IP, verified account and installation. No bearer link.
            $status = AppDevice::verify( $request, $device, $dir, $now, $user,
                (string)$config->get( 'SecretKey' ), $identity, $path );
            if ( $status !== 'accepted' || !$identity?->linked ) {
                return $status === 'accepted' ? 'unlinked' : $status;
            }
            $account = $identity->linked;
            $app = $identity->app;
            $credential = 'Device ' . substr( hash( 'sha256', explode( '.', $device )[5] ), 0, 16 );
        } elseif ( $user->isNamed() ) {
            if ( $request->getHeader( 'Sec-Fetch-Site' ) === 'cross-site' ) {
                return 'blocked';
            }
            $account = $user->getId();
            $app = 'Wiki';
            $credential = 'Session';
        } else {
            return 'required';
        }
        if ( $policy->blocksName( $app ) ||
            ( new AppAccessPolicy( $config->get( 'EQLClientDataDatasetBlockedApps' ) ) )->blocksName( $app ) ||
            in_array( $account, $config->get( 'EQLClientDataDatasetBlockedAccounts' ), true ) ) {
            return 'blocked';
        }
        $owner = $users->newFromId( $account );
        if ( !$owner || !$owner->isRegistered() || !$owner->getName() || $owner->getBlock() ||
            !$owner->isAllowed( 'read' ) || ( isset( $identity ) && $owner->getName() !== $identity->username ) ) {
            return 'blocked';
        }
        return compact( 'account', 'app', 'credential' );
    }
}

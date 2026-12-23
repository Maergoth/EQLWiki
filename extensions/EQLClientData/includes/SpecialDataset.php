<?php
declare( strict_types = 1 );

namespace EQLClientData;

use MediaWiki\SpecialPage\SpecialPage;
use MediaWiki\User\UserFactory;

final class SpecialDataset extends SpecialPage {
    public function __construct( private readonly UserFactory $users ) {
        parent::__construct( 'Dataset' );
    }

    public function isListed(): bool {
        return (bool)$this->getConfig()->get( 'EQLClientDataDatasetDirectory' );
    }

    private function json( int $status, array $value ): void {
        $response = $this->getRequest()->response();
        $response->statusHeader( $status );
        $response->header( 'Content-Type: application/json; charset=utf-8' );
        echo json_encode( $value, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR );
    }

    public function execute( $subPage ): void {
        $config = $this->getConfig();
        $dir = $config->get( 'EQLClientDataDatasetDirectory' );
        $request = $this->getRequest();
        $route = (string)$subPage;
        $this->getOutput()->disableClientCache();
        $this->getOutput()->disable();
        $response = $request->response();
        $response->header( 'Cache-Control: private, no-store, no-transform' );
        $response->header( 'X-Content-Type-Options: nosniff' );
        $response->header( 'X-Robots-Tag: noindex' );
        $response->header( 'Referrer-Policy: no-referrer' );
        if ( !$dir || $request->getProtocol() !== 'https' ) {
            $this->json( 404, [ 'error' => 'not-enabled' ] );
            return;
        }
        if ( $request->getMethod() !== 'GET' ) {
            $response->header( 'Allow: GET' );
            $this->json( 405, [ 'error' => 'get-only' ] );
            return;
        }
        try {
            // Application update metadata stays public regardless of dataset mode.
            if ( $route === 'releases' ) {
                $file = $dir . '/release-index.json';
                if ( is_link( $file ) || !is_file( $file ) || filesize( $file ) > 1048576 ) {
                    throw new \RuntimeException();
                }
                $this->json( 200, json_decode( file_get_contents( $file ), true, 12, JSON_THROW_ON_ERROR ) );
                return;
            }
            $store = new DatasetStore( $dir );
            if ( $route === 'status' ) {
                $m = $store->manifest();
                $this->json( 200, [
                    'version' => $m['version'], 'generatedAt' => $m['generatedAt'],
                    'bytes' => $m['bytes'], 'mode' => $store->mode
                ] );
                return;
            }
            $download = $route === 'download' || str_starts_with( $route, 'download/' );
            if ( !$download && $route !== 'manifest' ) {
                $this->json( 404, [ 'error' => 'unknown-route' ] );
                return;
            }
            $access = DatasetAccess::identify( $request, $this->getUser(), $config, $this->users,
                '/Special:Dataset/' . $route, time() );
            if ( $request->getHeader( AppDevice::HEADER ) !== false ) {
                $response->header( 'X-EQL-Device-Status: ' . ( is_array( $access ) ? 'accepted' : $access ) );
            }
            if ( $request->getHeader( AppKeyHook::HEADER ) !== false ) {
                $response->header( 'X-EQL-App-Key-Status: ' . ( is_array( $access ) ? 'accepted' : $access ) );
            }
            if ( is_string( $access ) ) {
                $store->record( [], 'denied-' . $access );
                $this->json( $access === 'unavailable' ? 503 : ( $access === 'required' ? 401 : 403 ),
                    [ 'error' => 'dataset-' . $access ] );
                return;
            }
            $m = $store->manifest();
            $version = $m['version'];
            if ( !$download ) {
                $store->record( $access, 'manifest', $version );
                $this->json( 200, $m + [ 'download' => '/Special:Dataset/download/' . $version ] );
                return;
            }
            if ( $route !== 'download' && $route !== 'download/' . $version ) {
                $this->json( 409, [ 'error' => 'refresh-manifest' ] );
                return;
            }
            $stream = fopen( $store->path( $m ), 'rb' );
            if ( !$stream || fstat( $stream )['size'] !== $m['bytes'] ) {
                throw new \RuntimeException();
            }
        } catch ( \Throwable $failure ) {
            $response->header( 'Retry-After: 300' );
            $this->json( 503, [ 'error' => 'dataset-unavailable' ] );
            return;
        }
        $response->header( 'Content-Type: application/gzip' );
        $response->header( 'Content-Disposition: attachment; filename="' . DatasetStore::PACK . '"' );
        $response->header( 'Content-Length: ' . $m['bytes'] );
        $response->header( 'X-EQL-Dataset-Version: ' . $version );
        $sent = fpassthru( $stream );
        fclose( $stream );
        $store->record( $access, $sent === $m['bytes'] ? 'download' : 'interrupted', $version, (int)$sent );
    }
}

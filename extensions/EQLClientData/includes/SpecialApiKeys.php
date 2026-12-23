<?php
declare( strict_types = 1 );

namespace EQLClientData;

use DomainException;
use MediaWiki\Html\Html;
use MediaWiki\SpecialPage\SpecialPage;
use MediaWiki\User\UserFactory;

/** Signed-in, non-includable key management. No secrets go into URLs or session flash data. */
final class SpecialApiKeys extends SpecialPage {
    private const SALT = 'EQLClientData:ApiKeys';

    public function __construct( private readonly UserFactory $users ) {
        parent::__construct( 'ApiKeys', 'editmyprivateinfo' );
    }

    public function isListed(): bool {
        return (bool)$this->getConfig()->get( 'EQLClientDataAppKeyDirectory' );
    }

    public function doesWrites(): bool {
        return $this->getRequest()->wasPosted();
    }

    protected function getGroupName(): string {
        return 'users';
    }

    public function execute( $subPage ): void {
        $this->setHeaders();
        $out = $this->getOutput();
        $out->disallowUserJs();
        $out->disableClientCache();
        $out->lowerCdnMaxage( 0 );
        $out->setRobotPolicy( 'noindex,nofollow' );
        $out->getMetadata()->setPreventClickjacking( true );
        $this->requireNamedUser();
        $this->checkPermissions();
        $dir = $this->getConfig()->get( 'EQLClientDataAppKeyDirectory' );
        $request = $this->getRequest();
        if ( !$dir || $request->getProtocol() !== 'https' ) {
            $out->addHTML( Html::element( 'p', [], 'Key management is available on the secure production wiki.' ) );
            return;
        }

        $out->addModuleStyles( 'ext.eqlAppKeys.styles' );
        $user = $this->getUser();
        $admin = $request->getBool( 'all' ) && $user->isAllowed( 'eql-manage-app-keys' );
        $out->addHTML( '<div class="eql-app-keys">' );
        $remaining = AppKeyHook::CUTOFF - time();
        $notice = $remaining > 0
            ? 'Starting December 31, 2026 at noon Eastern (17:00 UTC), external apps without a wiki login '
                . 'will need a key or a signed request for public reads. '
                . (int)ceil( $remaining / 3600 ) . ' hours or less remain.'
            : 'External apps without a wiki login need a key or a signed request for public reads.';
        $out->addHTML( Html::element( 'p', [ 'class' => 'eql-keys-notice' ], $notice ) );
        $out->addHTML( '<p>Distributing an app? <a href="/API_Documentation">Sign requests with an app name and username</a> '
            . 'without registering a key here.</p>' );
        $out->addHTML( '<p>Send your key over HTTPS to <code>/api.php</code> in the <code>X-EQL-App-Key</code> header. '
            . 'Your app name, creator account and key name identify this traffic to wiki administrators. '
            . 'The key grants no editing or account permissions. Keep personal keys out of URLs, public code and distributed builds.</p>' );
        if ( $user->isAllowed( 'eql-manage-app-keys' ) ) {
            $out->addHTML( Html::element( 'a', [ 'href' => $this->getPageTitle()->getLocalURL( $admin ? [] : [ 'all' => 1 ] ) ],
                $admin ? 'View my keys' : 'Review all apps and traffic' ) );
        }

        if ( $request->wasPosted() ) {
            $this->checkReadOnly();
        }
        try {
            $registry = new AppKeyRegistry( $dir, $request->wasPosted() );
            if ( $request->wasPosted() ) {
                try {
                    $this->submit( $registry, $admin );
                } catch ( DomainException $e ) {
                    $out->addHTML( Html::element( 'p', [ 'class' => 'error', 'role' => 'alert' ], $e->getMessage() ) );
                }
            }
            if ( !$admin && !$user->getBlock() ) {
                $this->issueForm();
            }
            if ( $admin ) {
                $this->showDatasets();
                $this->showDevices( $dir );
            }
            $before = max( 1, $request->getInt( 'before', PHP_INT_MAX ) );
            $this->showKeys( $registry->listing( $user->getId(), $admin, $before ), $dir, $admin );
        } catch ( \Throwable ) {
            $out->addHTML( '<p role="alert" class="error">Key management is temporarily unavailable. Please try again later.</p>' );
        }
        $out->addHTML( '</div>' );
    }

    private function submit( AppKeyRegistry $registry, bool $admin ): void {
        $post = $this->getRequest()->getPostValues();
        $user = $this->getUser();
        if ( !is_string( $post['csrf'] ?? null ) || !$user->matchEditToken( $post['csrf'], self::SALT ) ) {
            throw new DomainException( 'Your session changed. Reload the page and try again.' );
        }
        $out = $this->getOutput();
        if ( isset( $post['revoke'] ) && is_string( $post['revoke'] ) ) {
            $id = filter_var( $post['revoke'], FILTER_VALIDATE_INT );
            if ( !$id || !$registry->revoke( $user->getId(), $id, $admin ) ) {
                throw new DomainException( 'The key is unavailable or already revoked.' );
            }
            $out->addHTML( '<p role="status">Key revoked. Apps using it need a replacement.</p>' );
            return;
        }
        if ( $admin || $user->getBlock() || !is_string( $post['app'] ?? null ) || !is_string( $post['label'] ?? null ) ) {
            throw new DomainException( 'Cannot create this key.' );
        }
        $secret = $registry->issue( $user->getId(), $user->getName(), $post['app'], $post['label'] );
        $out->addHTML( '<div class="eql-keys-secret" role="status"><strong>Copy this key now. It is shown only once.</strong>'
            . Html::element( 'input', [
                'type' => 'text', 'readonly' => true, 'aria-label' => 'New API key',
                'value' => $secret, 'autocomplete' => 'off', 'spellcheck' => 'false',
            ] ) . '<small>Store it privately. Revoke it and generate a replacement if you lose it.</small></div>' );
    }

    private function openForm( bool $admin ): string {
        return Html::openElement( 'form', [
            'method' => 'post', 'action' => $this->getPageTitle()->getLocalURL( $admin ? [ 'all' => 1 ] : [] ),
            'autocomplete' => 'off',
        ] ) . Html::hidden( 'csrf', $this->getUser()->getEditToken( self::SALT ) );
    }

    private function issueForm(): void {
        $this->getOutput()->addHTML( '<h2 id="generate">Generate a key</h2>' . $this->openForm( false )
            . '<div class="eql-keys-fields"><label>App name'
            . Html::input( 'app', '', 'text', [ 'placeholder' => 'Example tracker', 'required' => true, 'maxlength' => 64 ] )
            . '</label><label>Key name'
            . Html::input( 'label', '', 'text', [ 'placeholder' => 'Production', 'required' => true, 'maxlength' => 64 ] )
            . '</label><button type="submit">Generate key</button></div></form>' );
    }

    private function showDevices( string $dir ): void {
        $out = $this->getOutput();
        $out->addHTML( '<h2>Signed apps</h2>' );
        try {
            $report = AppDevice::report( $dir, time() );
        } catch ( \Throwable ) {
            $out->addHTML( '<p>Signed app traffic is temporarily unavailable.</p>' );
            return;
        }
        $out->addHTML( Html::element( 'p', [], sprintf(
            'Last hour · %s requests across %s profiles · %.1f per active profile.',
            number_format( $report['calls'] ), number_format( $report['profiles'] ),
            $report['calls'] / max( 1, $report['profiles'] )
        ) ) );
        if ( !$report['rows'] ) {
            return;
        }
        $html = '<p>Apps choose their own names. Each profile represents a signing key that can change on reinstall.</p>'
            . '<div class="eql-keys-table" tabindex="0"><table class="wikitable">'
            . '<caption>Most active apps in the past 24 hours (up to 100)</caption><thead><tr>'
            . '<th>App (unverified)</th><th>Profiles</th><th>Last hour</th><th>24 hours</th><th>Last used (UTC)</th>'
            . '</tr></thead><tbody>';
        foreach ( $report['apps'] as $app ) {
            $html .= '<tr>';
            foreach ( [ $app['app'] ?? 'Legacy (unnamed)', $app['profiles'], $app['hour'], $app['day'],
                gmdate( 'M j H:i', $app['last'] ) ] as $value ) {
                $html .= Html::element( 'td', [], (string)$value );
            }
            $html .= '</tr>';
        }
        $html .= '</tbody></table></div>'
            . '<details><summary>Most active profiles in the past 24 hours (up to 100)</summary>'
            . '<p>Linked calls used a recent wiki login without sending session cookies. '
            . 'Unverified usernames come from the app. Only confirmed wiki accounts link to talk pages.</p>'
            . '<div class="eql-keys-table" tabindex="0"><table class="wikitable"><thead><tr><th>App (unverified)</th><th>Profile</th>'
            . '<th>Last hour</th><th>24 hours</th><th>Peak/min</th><th>Last used (UTC)</th>'
            . '<th>User · source IP · calls · last seen (UTC)</th></tr></thead><tbody>';
        $links = [];
        foreach ( $report['rows'] as $row ) {
            $html .= '<tr>';
            foreach ( [ $row['app'] ?? 'Legacy (unnamed)', $row['profile'], $row['hour'], $row['day'],
                $row['peak'], gmdate( 'M j H:i', $row['last'] ) ] as $value ) {
                $html .= Html::element( 'td', [], (string)$value );
            }
            $contacts = [];
            foreach ( $report['accounts'][SignedAppReport::group( $row )] ?? [] as $contact ) {
                $contacts[] = $this->contactName( $contact, $links ) . ' · ' .
                    Html::element( 'bdi', [], $contact['ip'] ?? '—' ) . ' · ' . number_format( $contact['hits'] ) . ' · ' .
                    gmdate( 'M j H:i', $contact['last'] );
            }
            $html .= '<td>' . ( $contacts ? implode( '<br>', $contacts ) : '—' ) . '</td></tr>';
        }
        $out->addHTML( $html . '</tbody></table></div><p>Up to 500 recent user and IP combinations are shown.</p></details>' );
    }

    private function contactName( array $contact, array &$links ): string {
        $id = $contact['account'] ?: $contact['linked'];
        if ( !$id ) {
            return $contact['username'] === null ? 'Guest' :
                'Unverified · ' . Html::element( 'bdi', [], $contact['username'] );
        }
        if ( !isset( $links[$id] ) ) {
            $account = $this->users->newFromId( $id );
            $links[$id] = !$account->isNamed() || $account->isHidden() ? 'Unavailable' :
                Html::element( 'a', [ 'href' => $account->getTalkPage()->getLocalURL(),
                    'title' => 'Open user talk page' ], $account->getName() );
        }
        return ( $contact['account'] ? 'Signed in · ' : 'Linked · ' ) . $links[$id];
    }

    private function showDatasets(): void {
        $dir = $this->getConfig()->get( 'EQLClientDataDatasetDirectory' );
        if ( !$dir ) {
            return;
        }
        try {
            $rows = ( new DatasetStore( $dir ) )->summary();
        } catch ( \Throwable ) {
            $this->getOutput()->addHTML( '<p>Dataset activity unavailable.</p>' );
            return;
        }
        $links = [];
        $html = '<h2>Dataset activity</h2><p>Last 24 hourly buckets, UTC. Counts cover the authenticated channel only. '
            . 'Bytes reflect server output. Denied requests are grouped without personal details.</p>'
            . '<div class="eql-keys-table"><table class="wikitable"><thead><tr>';
        foreach ( [ 'Account', 'App', 'Credential', 'Version', 'Outcome', 'Requests', 'MiB', 'Last seen' ] as $name ) {
            $html .= Html::element( 'th', [ 'scope' => 'col' ], $name );
        }
        $html .= '</tr></thead><tbody>';
        foreach ( $rows as $row ) {
            $id = (int)$row['account'];
            $html .= '<tr><td>' . ( $id ? $this->contactName( [ 'account' => $id ], $links ) : '—' ) . '</td>';
            foreach ( [ $row['app'], $row['credential'], $row['version'], $row['kind'], number_format( $row['requests'] ),
                number_format( $row['bytes'] / 1048576, 1 ), gmdate( 'M j H:i', $row['last'] ) ] as $value ) {
                $html .= Html::element( 'td', [], $value );
            }
            $html .= '</tr>';
        }
        $this->getOutput()->addHTML( $html . '</tbody></table></div>' );
    }

    private function showKeys( array $rows, string $dir, bool $admin ): void {
        $out = $this->getOutput();
        $out->addHTML( $admin ? '<h2>App keys</h2>' : '<h2>My keys</h2>' );
        if ( !$rows ) {
            $out->addHTML( '<p>No keys to show.</p>' );
            return;
        }
        $more = count( $rows ) > 50;
        $rows = array_slice( $rows, 0, 50 );
        $now = time();
        $html = '<p>Approximate keyed requests over the past 24 hours. Times are UTC. Peak shows the busiest minute.</p>'
            . '<div class="eql-keys-table"><table class="wikitable"><thead><tr>';
        foreach ( [ 'App', 'Creator', 'Key name', 'Last hour', '24 hours', 'Peak/min', 'Last used', 'Status' ] as $column ) {
            $html .= Html::element( 'th', [ 'scope' => 'col' ], $column );
        }
        $html .= '</tr></thead><tbody>';
        foreach ( $rows as $row ) {
            $stats = AppKeyUsage::summary( $dir, $row['id'], $now );
            $peak = $stats['peak'] ? number_format( $stats['peak'] ) . ' at ' . gmdate( 'H:i', $stats['peakAt'] ) : '—';
            $html .= '<tr>';
            foreach ( [ $row['app'], $row['creator'], $row['label'], number_format( $stats['hour'] ),
                number_format( $stats['day'] ), $peak, $stats['last'] ? gmdate( 'M j H:i', $stats['last'] ) : '—' ] as $value
            ) {
                $html .= Html::element( 'td', [], $value );
            }
            $html .= '<td>' . ( $row['revoked'] ? 'Revoked' :
                '<details><summary>Active</summary>' . $this->openForm( $admin )
                . Html::hidden( 'revoke', (string)$row['id'] )
                . '<button type="submit">Revoke key</button></form></details>' ) . '</td></tr>';
        }
        $out->addHTML( $html . '</tbody></table></div>' );
        if ( $more ) {
            $out->addHTML( Html::element( 'a', [
                'href' => $this->getPageTitle()->getLocalURL( [ 'before' => end( $rows )['id'], 'all' => (int)$admin ] ),
            ], 'Older keys' ) );
        }
    }
}

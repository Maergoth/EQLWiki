// Exercise the exact published example offline with a throwaway home directory.
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const page = readFileSync(new URL('./api-documentation.wiki', import.meta.url), 'utf8');
const source = page.match(/<pre>(import .*?)<\/pre>/s)[1];
const home = mkdtempSync(join(tmpdir(), 'example-lookup-'));
process.env.HOME = process.env.USERPROFILE = home;
process.argv[2] = 'Sample Player';
let profile;
const nonces = new Set();
globalThis.fetch = async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    const parts = options.headers['X-EQL-Device'].split('.');
    if (parts[0] === 'context') {
        assert.equal(url, 'https://eqlwiki.com/api.php?action=query&meta=userinfo&format=json');
        profile ??= parts[2];
        assert.deepEqual(parts, ['context', 'example-map', profile]);
        return new Response(null, { headers: { 'X-EQL-Device-IP': '192.0.2.1' } });
    }
    const [version, app, name, ip, link, pub, time, nonce, sig] = parts;
    assert.equal(parts.length, 9);
    assert.deepEqual([version, app, name, ip, link, pub],
        ['v2', 'example-map', 'U2FtcGxlIFBsYXllcg', 'MTkyLjAuMi4x', '-', profile]);
    assert.match(nonce, /^[0-9a-f]{32}$/);
    nonces.add(nonce);
    const message = ['EQL-APP-2', app, name, ip, link, time, nonce, 'GET', url,
        createHash('sha256').update('').digest('hex')].join('\n');
    const key = createPublicKey({ key: Buffer.from(pub, 'base64'), format: 'der', type: 'spki' });
    assert.equal(key.asymmetricKeyDetails.namedCurve, 'prime256v1');
    assert.ok(verify('sha256', Buffer.from(message), key, Buffer.from(sig, 'base64')));
    return Response.json({ ok: true }, { headers: { 'X-EQL-Device-Status': 'accepted' } });
};
try {
    for (const run of [1, 2]) {
        await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64') + '#' + run);
    }
    assert.equal(nonces.size, 2);
    console.log('Documentation example signs unique lookups with a persistent key.');
} finally {
    rmSync(home, { recursive: true, force: true });
}

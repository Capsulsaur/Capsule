// The standards and terms the docs name, each with the document that defines
// it. src/lib/remark-terms.mjs links the first mention of each on a page, so
// an author writes the term and the link follows. Pure data. A term that is
// also an ordinary word is never listed: it is linked by hand.

/** @typedef {{ url: string, names: string[] }} Term */

const rfc = (n, ...names) => ({
    url: `https://www.rfc-editor.org/rfc/rfc${n}`,
    names: [`RFC ${n}`, ...names],
});
const fips = (n, ...names) => ({
    url: `https://csrc.nist.gov/pubs/fips/${n}/final`,
    names: [`FIPS ${n}`, ...names],
});

/** @type {Term[]} */
export const TERMS = [
    // Cryptography
    fips(203, 'ML-KEM-768', 'ML-KEM'),
    fips(204, 'ML-DSA-65', 'ML-DSA'),
    {
        url: 'https://csrc.nist.gov/pubs/fips/180-4/upd1/final',
        names: ['SHA-256', 'SHA-512'],
    },
    {
        url: 'https://csrc.nist.gov/pubs/sp/800/38/d/final',
        names: ['AES-256-GCM', 'AES-GCM'],
    },
    { url: 'https://eprint.iacr.org/2015/189', names: ['STREAM'] },
    {
        url: 'https://datatracker.ietf.org/doc/draft-connolly-cfrg-xwing-kem/',
        names: ['X-Wing'],
    },
    rfc(5869, 'HKDF-SHA512', 'HKDF'),
    rfc(9106, 'Argon2id'),
    rfc(8032, 'Ed25519'),
    rfc(7748, 'X25519'),
    rfc(9420, 'MLS'),
    rfc(9180, 'HPKE'),
    rfc(2104, 'HMAC-SHA-256', 'HMAC'),
    rfc(8446, 'TLS 1.3'),
    rfc(5705),
    {
        url: 'https://en.wikipedia.org/wiki/Shamir%27s_secret_sharing',
        names: ['Shamir'],
    },
    // Formats and identifiers
    rfc(8949, 'CBOR'),
    rfc(9562, 'UUIDv7', 'UUIDv5', 'UUIDv4'),
    rfc(3339),
    rfc(7519, 'JWT'),
    { url: 'https://semver.org/', names: ['SemVer'] },
    { url: 'https://www.exif.org/', names: ['EXIF'] },
    { url: 'https://www.adobe.com/devnet/xmp.html', names: ['XMP'] },
    { url: 'https://jpeg.org/jpegxl/', names: ['JPEG XL', 'JXL'] },
    { url: 'https://aomediacodec.github.io/av1-avif/', names: ['AVIF'] },
    { url: 'https://crdt.tech/', names: ['CRDT', 'CRDTs'] },
    {
        url: 'https://en.wikipedia.org/wiki/World_Geodetic_System',
        names: ['WGS-84'],
    },
    // Network and identity
    rfc(9110),
    rfc(9114, 'HTTP/3'),
    rfc(8470, '0-RTT'),
    rfc(7636, 'PKCE'),
    rfc(6238, 'TOTP'),
    rfc(6762, 'mDNS'),
    rfc(8622),
    rfc(8252),
    rfc(8628),
    {
        url: 'https://openid.net/specs/openid-connect-core-1_0.html',
        names: ['OpenID Connect', 'OIDC'],
    },
    { url: 'https://www.w3.org/TR/webauthn-3/', names: ['WebAuthn'] },
    { url: 'https://spec.openapis.org/oas/latest.html', names: ['OpenAPI'] },
    { url: 'https://breachattack.com/', names: ['BREACH'] },
    // Systems and storage
    { url: 'https://www.sqlite.org/fts5.html', names: ['FTS5'] },
    {
        url: 'https://man7.org/linux/man-pages/man2/fsync.2.html',
        names: ['fsync'],
    },
    { url: 'https://www.postgresql.org/docs/current/', names: ['PostgreSQL'] },
    { url: 'https://www.qemu.org/docs/master/', names: ['QEMU'] },
    {
        url: 'https://docs.kernel.org/admin-guide/device-mapper/log-writes.html',
        names: ['dm-log-writes'],
    },
    {
        url: 'https://docs.kernel.org/admin-guide/device-mapper/dm-flakey.html',
        names: ['dm-flakey'],
    },
    // Platforms and presentation
    {
        url: 'https://developer.apple.com/design/human-interface-guidelines/',
        names: ['HIG', 'Human Interface Guidelines'],
    },
    {
        url: 'https://m3.material.io/',
        names: ['Material 3', 'Material Design', 'Material'],
    },
    { url: 'https://www.w3.org/TR/WCAG22/', names: ['WCAG'] },
    { url: 'https://bottosson.github.io/posts/oklab/', names: ['OKLCH'] },
    {
        url: 'https://developer.apple.com/documentation/security/protecting-keys-with-the-secure-enclave',
        names: ['Secure Enclave'],
    },
    {
        url: 'https://developer.android.com/privacy-and-security/keystore',
        names: ['StrongBox'],
    },
    { url: 'https://spdx.org/licenses/', names: ['SPDX'] },
    { url: 'https://unicode.org/reports/tr35/', names: ['CLDR'] },
];

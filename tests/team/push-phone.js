// A made-up phone at a push service: its keys, and opening what arrives for it like a real one does.
const crypto = require('crypto');
const u64 = (b) => Buffer.from(b).toString('base64url'), hkdf = (s, salt, info, n) => Buffer.from(crypto.hkdfSync('sha256', s, salt, info, n));
// One phone at the push service: its keys, and what it got
const phone = (name, PUSH) => { const dh = crypto.createECDH('prime256v1'); dh.generateKeys(); const auth = crypto.randomBytes(16); return { name, dh, auth, got: [], sub: { endpoint: `http://localhost:${PUSH}/${name}`, keys: { p256dh: u64(dh.getPublicKey()), auth: u64(auth) } } }; };
const openIt = (ph, b) => {
  const salt = b.subarray(0, 16), theirs = b.subarray(21, 21 + b[20]), body = b.subarray(21 + b[20]);
  const secret = hkdf(ph.dh.computeSecret(theirs), ph.auth, Buffer.concat([Buffer.from('WebPush: info\0'), ph.dh.getPublicKey(), theirs]), 32);
  const d = crypto.createDecipheriv('aes-128-gcm', hkdf(secret, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(secret, salt, 'Content-Encoding: nonce\0', 12)); d.setAuthTag(body.subarray(-16));
  const out = Buffer.concat([d.update(body.subarray(0, -16)), d.final()]); if (out.at(-1) !== 2) throw new Error('no end mark'); return JSON.parse(out.subarray(0, -1));
};
module.exports = { u64, phone, openIt };

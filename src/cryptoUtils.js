import CryptoJS from 'crypto-js';

// 1. SHA-256 hash of a file (plaintext)
export const generateFileHash = async (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const wordArray = CryptoJS.lib.WordArray.create(event.target.result);
      resolve('0x' + CryptoJS.SHA256(wordArray).toString(CryptoJS.enc.Hex));
    };
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
};

// 2. Merkle Root
export const generateMerkleRoot = (fileHashes) => {
  if (fileHashes.length === 0) return '';
  if (fileHashes.length === 1) return fileHashes[0];
  let currentLayer = fileHashes.map(h => h.replace('0x', '')).sort();
  while (currentLayer.length > 1) {
    const nextLayer = [];
    if (currentLayer.length % 2 !== 0) currentLayer.push(currentLayer[currentLayer.length - 1]);
    for (let i = 0; i < currentLayer.length; i += 2) {
      const l = currentLayer[i], r = currentLayer[i + 1];
      const combined = l < r ? l + r : r + l;
      nextLayer.push(CryptoJS.SHA256(combined).toString(CryptoJS.enc.Hex));
    }
    currentLayer = nextLayer.sort();
  }
  return '0x' + currentLayer[0];
};

// 3. Merkle inclusion proof
export const generateMerkleProof = (fileHashes, leafHash) => {
  if (!fileHashes || fileHashes.length === 0) return [];
  const norm = h => h.replace('0x', '').toLowerCase();
  const target = norm(leafHash);
  let layer = fileHashes.map(norm).sort();
  let idx = layer.indexOf(target);
  if (idx === -1) throw new Error('Leaf hash not found');
  const proof = [];
  while (layer.length > 1) {
    if (layer.length % 2 !== 0) layer.push(layer[layer.length - 1]);
    const sibIdx = idx % 2 === 0 ? idx + 1 : idx - 1;
    proof.push('0x' + layer[sibIdx]);
    const next = [];
    for (let i = 0; i < layer.length; i += 2) {
      const l = layer[i], r = layer[i + 1];
      next.push(CryptoJS.SHA256(l < r ? l + r : r + l).toString(CryptoJS.enc.Hex));
    }
    const parent = next[Math.floor(idx / 2)];
    const sorted = next.slice().sort();
    idx = sorted.indexOf(parent);
    layer = sorted;
  }
  return proof;
};

// 4. Verify Merkle proof
export const verifyMerkleProof = (leafHash, proof, root) => {
  if (!leafHash || !root || !Array.isArray(proof)) return false;
  const norm = h => h.replace('0x', '').toLowerCase();
  let cur = norm(leafHash);
  for (const s of proof) {
    const sib = norm(s);
    cur = CryptoJS.SHA256(cur < sib ? cur + sib : sib + cur).toString(CryptoJS.enc.Hex);
  }
  return cur === norm(root);
};

// ---------- Per-user ECDH keypair (P-256) ----------
const LS_KEY = (addr) => `vulnledger_ecdh_${addr.toLowerCase()}`;

export const generateUserKeyPair = async () => {
  const kp = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { publicJwk, privateJwk };
};

export const saveKeyPair = (address, pair) =>
  localStorage.setItem(LS_KEY(address), JSON.stringify(pair));

export const loadKeyPair = (address) => {
  const s = localStorage.getItem(LS_KEY(address));
  return s ? JSON.parse(s) : null;
};

// ---------- Data key + key wrapping (ECIES-like: ephemeral ECDH + HKDF + AES-GCM) ----------
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...new Uint8Array(u8)));
const unb64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export const generateDataKey = () => crypto.getRandomValues(new Uint8Array(32));

const deriveWrapKey = async (privKey, pubKey) => {
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pubKey }, privKey, 256);
  const hkdfKey = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: enc.encode('vulnledger-key-wrap-v1')
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
};

export const wrapDataKeyForRecipient = async (dataKeyU8, recipientPublicJwk) => {
  const eph = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']
  );
  const ephPubJwk = await crypto.subtle.exportKey('jwk', eph.publicKey);
  const recipientPub = await crypto.subtle.importKey(
    'jwk', recipientPublicJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, []
  );
  const kek = await deriveWrapKey(eph.privateKey, recipientPub);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, dataKeyU8)
  );
  return { v: 1, epk: ephPubJwk, iv: b64(iv), ct: b64(ct) };
};

export const unwrapDataKey = async (envelope, myPrivateJwk) => {
  const myPriv = await crypto.subtle.importKey(
    'jwk', myPrivateJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']
  );
  const epkPub = await crypto.subtle.importKey(
    'jwk', envelope.epk, { name: 'ECDH', namedCurve: 'P-256' }, false, []
  );
  const kek = await deriveWrapKey(myPriv, epkPub);
  try {
    const raw = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(envelope.iv) }, kek, unb64(envelope.ct)
    );
    return new Uint8Array(raw);
  } catch {
    throw new Error('Key unwrap failed: envelope is not addressed to this wallet');
  }
};

// ---------- Payload encryption with raw AES-256 key (VL2 format: MAGIC + IV + ct) ----------
const MAGIC2 = new Uint8Array([0x56, 0x4c, 0x32]); // "VL2"

const importAes = (rawU8) =>
  crypto.subtle.importKey('raw', rawU8, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);

export const encryptBytesWithKey = async (buf, rawKeyU8) => {
  const key = await importAes(rawKeyU8);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, buf));
  const out = new Uint8Array(3 + 12 + ct.length);
  out.set(MAGIC2, 0); out.set(iv, 3); out.set(ct, 15);
  return out;
};

export const decryptBytesWithKey = async (buf, rawKeyU8) => {
  const u8 = new Uint8Array(buf);
  if (!(u8.length > 15 && u8[0] === 0x56 && u8[1] === 0x4c && u8[2] === 0x32)) {
    throw new Error('Not a VulnLedger v2 encrypted payload');
  }
  const key = await importAes(rawKeyU8);
  try {
    return await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: u8.slice(3, 15) }, key, u8.slice(15)
    );
  } catch {
    throw new Error('Decryption failed (tampered ciphertext or wrong key)');
  }
};

export const encryptJsonWithKey = async (obj, rawKeyU8) => {
  const bytes = enc.encode(JSON.stringify(obj));
  return encryptBytesWithKey(bytes.buffer, rawKeyU8);
};

export const decryptJsonWithKey = async (buf, rawKeyU8) => {
  const plain = await decryptBytesWithKey(buf, rawKeyU8);
  return JSON.parse(dec.decode(plain));
};
import CryptoJS from 'crypto-js';

// 1. Generate SHA-256 hash of a SINGLE file (plaintext)
export const generateFileHash = async (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const wordArray = CryptoJS.lib.WordArray.create(event.target.result);
      const hash = CryptoJS.SHA256(wordArray).toString(CryptoJS.enc.Hex);
      resolve('0x' + hash);
    };
    reader.onerror = (error) => reject(error);
    reader.readAsArrayBuffer(file);
  });
};

// 2. Merkle Root (unchanged algorithm)
export const generateMerkleRoot = (fileHashes) => {
  if (fileHashes.length === 0) return '';
  if (fileHashes.length === 1) return fileHashes[0];

  let currentLayer = fileHashes.map(hash => hash.replace('0x', '')).sort();

  while (currentLayer.length > 1) {
    const nextLayer = [];
    if (currentLayer.length % 2 !== 0) {
      currentLayer.push(currentLayer[currentLayer.length - 1]);
    }
    for (let i = 0; i < currentLayer.length; i += 2) {
      const left = currentLayer[i];
      const right = currentLayer[i + 1];
      const combined = left < right ? left + right : right + left;
      nextLayer.push(CryptoJS.SHA256(combined).toString(CryptoJS.enc.Hex));
    }
    currentLayer = nextLayer.sort();
  }
  return '0x' + currentLayer[0];
};

// 3. Merkle inclusion proof
export const generateMerkleProof = (fileHashes, leafHash) => {
  if (!fileHashes || fileHashes.length === 0) return [];
  const normalize = (h) => h.replace('0x', '').toLowerCase();
  const target = normalize(leafHash);

  let currentLayer = fileHashes.map(normalize).sort();
  let idx = currentLayer.indexOf(target);
  if (idx === -1) throw new Error('Leaf hash not found in evidence set');

  const proof = [];
  while (currentLayer.length > 1) {
    if (currentLayer.length % 2 !== 0) {
      currentLayer.push(currentLayer[currentLayer.length - 1]);
    }
    const siblingIdx = idx % 2 === 0 ? idx + 1 : idx - 1;
    proof.push('0x' + currentLayer[siblingIdx]);

    const nextLayer = [];
    for (let i = 0; i < currentLayer.length; i += 2) {
      const left = currentLayer[i];
      const right = currentLayer[i + 1];
      const combined = left < right ? left + right : right + left;
      nextLayer.push(CryptoJS.SHA256(combined).toString(CryptoJS.enc.Hex));
    }
    const parentHash = nextLayer[Math.floor(idx / 2)];
    const sortedNext = nextLayer.slice().sort();
    const newIdx = sortedNext.indexOf(parentHash);
    if (newIdx === -1) throw new Error('Parent hash not found while building proof');
    idx = newIdx;
    currentLayer = sortedNext;
  }
  return proof;
};

// 4. Verify Merkle proof against on-chain root
export const verifyMerkleProof = (leafHash, proof, root) => {
  if (!leafHash || !root || !Array.isArray(proof)) return false;
  const normalize = (h) => h.replace('0x', '').toLowerCase();
  let current = normalize(leafHash);
  for (const sibling of proof) {
    const sib = normalize(sibling);
    const combined = current < sib ? current + sib : sib + current;
    current = CryptoJS.SHA256(combined).toString(CryptoJS.enc.Hex);
  }
  return '0x' + current === normalize(root);
};

// ---------- Confidentiality: AES-256-GCM envelope encryption ----------
const MAGIC = new Uint8Array([0x56, 0x4c, 0x31]); // "VL1"
const SALT_LEN = 16;
const IV_LEN = 12;
const PBKDF2_ITER = 150000;

const enc = new TextEncoder();
const dec = new TextDecoder();

const deriveKey = async (passphrase, salt) => {
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITER, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
};

export const isEncryptedBlob = (buf) => {
  const u8 = new Uint8Array(buf);
  return u8.length > MAGIC.length + SALT_LEN + IV_LEN &&
    u8[0] === MAGIC[0] && u8[1] === MAGIC[1] && u8[2] === MAGIC[2];
};

export const encryptBytes = async (dataArrayBuffer, passphrase) => {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveKey(passphrase, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, dataArrayBuffer));

  const out = new Uint8Array(MAGIC.length + SALT_LEN + IV_LEN + ct.length);
  out.set(MAGIC, 0);
  out.set(salt, MAGIC.length);
  out.set(iv, MAGIC.length + SALT_LEN);
  out.set(ct, MAGIC.length + SALT_LEN + IV_LEN);
  return out;
};

export const decryptBytes = async (encryptedArrayBuffer, passphrase) => {
  const u8 = new Uint8Array(encryptedArrayBuffer);
  if (!isEncryptedBlob(u8)) throw new Error('Not an encrypted VulnLedger payload');
  const salt = u8.slice(MAGIC.length, MAGIC.length + SALT_LEN);
  const iv = u8.slice(MAGIC.length + SALT_LEN, MAGIC.length + SALT_LEN + IV_LEN);
  const ct = u8.slice(MAGIC.length + SALT_LEN + IV_LEN);
  const key = await deriveKey(passphrase, salt);
  try {
    return await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  } catch {
    throw new Error('Decryption failed (wrong passphrase or tampered ciphertext)');
  }
};

export const encryptJson = async (obj, passphrase) => {
  const bytes = enc.encode(JSON.stringify(obj));
  return encryptBytes(bytes.buffer, passphrase);
};

export const decryptJson = async (encryptedArrayBuffer, passphrase) => {
  const plain = await decryptBytes(encryptedArrayBuffer, passphrase);
  return JSON.parse(dec.decode(plain));
};
import CryptoJS from 'crypto-js';

// 1. Generate SHA-256 hash of a SINGLE file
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

// 2. Generate a Merkle Root from MULTIPLE hashes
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
      const combinedHash = CryptoJS.SHA256(combined).toString(CryptoJS.enc.Hex);
      nextLayer.push(combinedHash);
    }
    currentLayer = nextLayer.sort();
  }
  return '0x' + currentLayer[0];
};

// 3. Generate Merkle inclusion proof for a specific leaf hash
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

// 4. Verify a Merkle inclusion proof against an on-chain root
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
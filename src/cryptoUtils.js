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

  // Sort leaves to ensure deterministic root
  let currentLayer = fileHashes.map(hash => hash.replace('0x', '')).sort();

  while (currentLayer.length > 1) {
    const nextLayer = [];
    if (currentLayer.length % 2 !== 0) {
      currentLayer.push(currentLayer[currentLayer.length - 1]); // Duplicate last if odd
    }
    for (let i = 0; i < currentLayer.length; i += 2) {
      const left = currentLayer[i];
      const right = currentLayer[i + 1];
      // Sort pairs before hashing
      const combined = left < right ? left + right : right + left;
      const combinedHash = CryptoJS.SHA256(combined).toString(CryptoJS.enc.Hex);
      nextLayer.push(combinedHash);
    }
    currentLayer = nextLayer.sort(); 
  }
  return '0x' + currentLayer[0];
};
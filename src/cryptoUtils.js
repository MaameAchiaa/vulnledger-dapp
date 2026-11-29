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

// 2. Generate a Merkle Root from MULTIPLE hashes (Native Browser Code)
export const generateMerkleRoot = (fileHashes) => {
  if (fileHashes.length === 0) return '';
  if (fileHashes.length === 1) return fileHashes[0];

  // Remove the '0x' prefix for hashing
  let currentLayer = fileHashes.map(hash => hash.replace('0x', ''));

  // Keep combining hashes until only one root remains
  while (currentLayer.length > 1) {
    const nextLayer = [];
    
    // If there is an odd number of hashes, duplicate the last one
    if (currentLayer.length % 2 !== 0) {
      currentLayer.push(currentLayer[currentLayer.length - 1]);
    }

    // Combine pairs and hash them
    for (let i = 0; i < currentLayer.length; i += 2) {
      const left = currentLayer[i];
      const right = currentLayer[i + 1];
      
      // Hash(left + right)
      const combinedHash = CryptoJS.SHA256(left + right).toString(CryptoJS.enc.Hex);
      nextLayer.push(combinedHash);
    }
    
    currentLayer = nextLayer; // Move up to the next level of the tree
  }

  // Return the final single root
  return '0x' + currentLayer[0];
};
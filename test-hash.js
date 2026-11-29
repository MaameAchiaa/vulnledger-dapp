import CryptoJS from 'crypto-js';
import { MerkleTree } from 'merkletreejs';

// Simple SHA-256 hash of a string (for testing)
function hashString(str) {
    return CryptoJS.SHA256(str).toString(CryptoJS.enc.Hex);
}

// Correct hash function for MerkleTree that accepts Buffers
function bufferToSha256Hex(buffer) {
    // Convert Buffer to WordArray before hashing
    return CryptoJS.SHA256(CryptoJS.lib.WordArray.create(buffer)).toString(CryptoJS.enc.Hex);
}

// Build Merkle tree from an array of hex hashes (already hashed leaves)
function buildMerkleTree(hashes) {
    const leaves = hashes.map(h => Buffer.from(h, 'hex'));
    const tree = new MerkleTree(
        leaves,
        bufferToSha256Hex,   // <-- use the fixed hash function
        { sortPairs: true, hashLeaves: false }
    );
    return tree;
}

// --- Test 1: SHA-256 of a known string ---
const testString = "Hello, VulnLedger!";
const computedHash = hashString(testString);
console.log(`Hash of "${testString}": ${computedHash}`);

// --- Test 2: File hashing (simulate with Buffer) ---
const fileBuffer = Buffer.from("This simulates the content of a file.");
const fileHash = CryptoJS.SHA256(CryptoJS.lib.WordArray.create(fileBuffer)).toString(CryptoJS.enc.Hex);
console.log(`Simulated file hash: ${fileHash}`);

// --- Test 3: Merkle tree with three "file" hashes ---
const fileHashes = [
    hashString("file1 content"),
    hashString("file2 content"),
    hashString("file3 content")
];
const tree = buildMerkleTree(fileHashes);
const root = tree.getRoot().toString('hex');
console.log("Merkle root of three files:", root);

// --- Test 4: Verify inclusion proof for file2 (index 1) ---
const leaf = Buffer.from(fileHashes[1], 'hex');
const proof = tree.getProof(leaf);
const isValid = tree.verify(proof, leaf, tree.getRoot());
console.log("Proof for file2 is valid:", isValid); // ✅ true

// --- Test 5: Tampered leaf (different content) ---
const tamperedLeaf = Buffer.from(hashString("tampered content"), 'hex');
const isValidTampered = tree.verify(proof, tamperedLeaf, tree.getRoot());
console.log("Proof for tampered leaf is valid:", isValidTampered); // ❌ false

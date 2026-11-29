import { useState } from 'react';
import { generateFileHash, generateMerkleRoot } from './cryptoUtils';
import './App.css';

function App() {
  // --- State for Single File (SHA-256) ---
  const [hash, setHash] = useState('');
  const [fileName, setFileName] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // --- State for Multiple Files (Merkle Tree) ---
  const [merkleRoot, setMerkleRoot] = useState('');
  const [individualHashes, setIndividualHashes] = useState([]);
  const [isTreeLoading, setIsTreeLoading] = useState(false);

  // Test 1: Single file SHA-256
  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setFileName(file.name);
    setIsLoading(true);
    
    try {
      const fileHash = await generateFileHash(file);
      setHash(fileHash);
    } catch (error) {
      console.error("Error hashing file:", error);
      setHash("Error hashing file");
    }
    
    setIsLoading(false);
  };

  // Test 2: Multiple files -> Merkle Root
  const handleMultipleFilesChange = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length < 2) {
      alert("Please select at least 2 files to test the Merkle Tree!");
      return;
    }

    setIsTreeLoading(true);
    setMerkleRoot('');
    setIndividualHashes([]);

    try {
      // 1. Hash every single file
      const hashes = await Promise.all(files.map(file => generateFileHash(file)));
      setIndividualHashes(hashes);

      // 2. Generate the Merkle Root from the hashes
      const root = generateMerkleRoot(hashes);
      setMerkleRoot(root);
    } catch (error) {
      console.error("Error generating Merkle Tree:", error);
      alert("Error generating Merkle Tree");
    }

    setIsTreeLoading(false);
  };

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '800px', margin: '0 auto' }}>
      <h1>VulnLedger: Phase 3 Test</h1>
      
      {/* SINGLE FILE TEST */}
      <div style={{ marginBottom: '40px', padding: '20px', border: '1px solid #ccc', borderRadius: '8px', backgroundColor: '#f9f9f9' }}>
        <h2>Test 1: Single File SHA-256</h2>
        <p>Used for <strong>Researcher Disclosures</strong>.</p>
        <input type="file" onChange={handleFileChange} />

        {isLoading && <p style={{ color: 'blue' }}>Hashing file...</p>}
        {hash && !isLoading && (
          <div style={{ marginTop: '15px', wordBreak: 'break-all' }}>
            <p><strong>File:</strong> {fileName}</p>
            <code style={{ backgroundColor: '#fff', padding: '10px', display: 'block' }}>{hash}</code>
          </div>
        )}
      </div>

      {/* MULTIPLE FILE TEST */}
      <div style={{ padding: '20px', border: '1px solid #6b21a8', borderRadius: '8px', backgroundColor: '#faf5ff' }}>
        <h2 style={{ color: '#6b21a8' }}>Test 2: Multiple Files Merkle Tree</h2>
        <p>Used for <strong>Developer Patches</strong> (e.g., combining multiple test logs into one root).</p>
        
        <input type="file" multiple onChange={handleMultipleFilesChange} />

        {isTreeLoading && <p style={{ color: '#6b21a8' }}>Generating Merkle Tree...</p>}

        {merkleRoot && !isTreeLoading && (
          <div style={{ marginTop: '15px' }}>
            <h3>Individual File Hashes:</h3>
            <ul style={{ fontSize: '12px', wordBreak: 'break-all' }}>
              {individualHashes.map((h, i) => <li key={i}><code>{h}</code></li>)}
            </ul>
            
            <h3 style={{ color: '#6b21a8' }}>Final Merkle Root:</h3>
            <code style={{ backgroundColor: '#fff', padding: '10px', display: 'block', border: '2px solid #6b21a8', fontWeight: 'bold', wordBreak: 'break-all' }}>
              {merkleRoot}
            </code>
            <p style={{ fontSize: '12px', color: '#666', marginTop: '10px' }}>
              * Submit this single Root to the Smart Contract instead of uploading 10 different hashes.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
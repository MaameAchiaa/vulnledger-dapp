import { useState } from 'react';
import { getContract } from './web3Utils';
import { generateMerkleRoot } from './cryptoUtils';
import CryptoJS from 'crypto-js';

export default function VerifyPatch() {
  const [patchId, setPatchId] = useState('');
  const [patchData, setPatchData] = useState(null);
  const [metadata, setMetadata] = useState([]);
  const [status, setStatus] = useState('');

  // Helper to translate smart contract status numbers to text
  const getStatusText = (statusNum) => {
    if (statusNum === 0) return 'Indeterminate (Pending)';
    if (statusNum === 1) return 'Compliant ✅';
    if (statusNum === 2) return 'Non-Compliant ❌';
    if (statusNum === 3) return 'Revoked 🚫';
    return 'Unknown';
  };

    const fetchPatch = async () => {
    try {
      setStatus("Fetching data from blockchain...");
      const contract = await getContract();
      const data = await contract.getPatch(patchId);
      
      setStatus("Fetching metadata from IPFS...");
      const response = await fetch(`https://gateway.pinata.cloud/ipfs/${data.ipfsHash}`);
      const textData = await response.text();
      
      let metaJson = [];
      try {
        // Try to parse it as JSON metadata
        metaJson = JSON.parse(textData);
        if (!Array.isArray(metaJson)) throw new Error("Not an array");
      } catch (e) {
        // If it fails, it's an old patch format. Let's fake the metadata array.
        metaJson = [{ filename: "Original Raw File (Old Format)", hash: data.merkleRoot, cid: data.ipfsHash }];
      }
      
      setMetadata(metaJson);

      setPatchData({
        merkleRoot: data.merkleRoot,
        ipfsHash: data.ipfsHash,
        status: Number(data.status) // 0, 1, 2, or 3
      });
      setStatus("Data fetched.");
    } catch (error) {
      setStatus("❌ Error: " + error.message);
    }
  };

  const verifyFile = async (fileObj) => {
    try {
      setStatus(`Downloading ${fileObj.filename} from IPFS...`);
      const response = await fetch(`https://gateway.pinata.cloud/ipfs/${fileObj.cid}`);
      const blob = await response.blob();
      
      const reader = new FileReader();
      reader.onload = (event) => {
        const wordArray = CryptoJS.lib.WordArray.create(event.target.result);
        const computedHash = '0x' + CryptoJS.SHA256(wordArray).toString(CryptoJS.enc.Hex);
        
        if (computedHash !== fileObj.hash) {
          setStatus(`⚠️ TAMPERED! ${fileObj.filename} does not match the metadata record.`);
          return;
        }

        const allHashes = metadata.map(m => m.hash);
        const rebuiltRoot = generateMerkleRoot(allHashes);

        if (rebuiltRoot === patchData.merkleRoot) {
          setStatus(`✅ INTEGRITY VERIFIED! ${fileObj.filename} is authentic. Root matches blockchain.`);
        } else {
          setStatus("⚠️ TAMPERED! The metadata Merkle Root does not match the blockchain.");
        }
      };
      reader.readAsArrayBuffer(blob);
    } catch (error) {
      setStatus("❌ Error fetching from IPFS: " + error.message);
    }
  };

  const attest = async (attestationStatus) => {
    try {
      setStatus("Sending attestation to Blockchain...");
      const contract = await getContract();
      const tx = await contract.verifyPatch(patchId, attestationStatus, "v1.0");
      await tx.wait();
      setStatus("✅ Attestation recorded!");
      fetchPatch(); // Refresh status
    } catch (error) {
      setStatus("❌ Error: " + (error.reason || error.message));
    }
  };

  return (
    <div style={{ border: '1px solid #0f3460', padding: '20px', marginTop: '20px', backgroundColor: '#16213e' }}>
      <h2>Verify Patch (Verifier)</h2>
      <input type="number" placeholder="Patch ID" value={patchId} onChange={e => setPatchId(e.target.value)} />
      <button onClick={fetchPatch} style={{ marginLeft: '10px' }}>Fetch Patch Data</button>

      {patchData && (
        <div style={{ marginTop: '15px', background: '#1a1a2e', padding: '15px', borderRadius: '8px', border: '1px solid #0f3460' }}>
          <p style={{ wordBreak: 'break-all' }}><strong>On-Chain Merkle Root:</strong> {patchData.merkleRoot}</p>
          
          {/* SHOWS THE STATUS HERE */}
          <p><strong>Current Status:</strong> <span style={{ color: patchData.status === 3 ? 'red' : '#4ade80' }}>{getStatusText(patchData.status)}</span></p>

          <h4>Select a file to verify:</h4>
          <ul>
            {metadata.map((file, index) => (
              <li key={index} style={{ marginBottom: '10px' }}>
                {file.filename} 
                <button onClick={() => verifyFile(file)} style={{ marginLeft: '10px', backgroundColor: '#eab308', color: 'black' }}>Verify</button>
              </li>
            ))}
          </ul>
          
          {/* DISABLE BUTTONS IF ALREADY ATTESTED */}
          {patchData.status === 0 ? (
            <div style={{ marginTop: '15px', borderTop: '1px solid #0f3460', paddingTop: '15px', display: 'flex', gap: '10px' }}>
              <button onClick={() => attest(1)} style={{ backgroundColor: 'green', color: 'white' }}>Mark Compliant</button>
              <button onClick={() => attest(2)} style={{ backgroundColor: 'red', color: 'white' }}>Mark Non-Compliant</button>
              <button onClick={() => attest(0)} style={{ backgroundColor: '#eab308', color: 'black' }}>Mark Indeterminate</button>
            </div>
          ) : (
            <p style={{ marginTop: '15px', color: '#a0aec0' }}>
               {patchData.status === 3 
                 ? "This patch has been revoked by the Admin." 
                 : "This patch has already been attested."}
</p>
          )}
        </div>
      )}
      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#fbbf24' }}>{status}</p>}
    </div>
  );
}
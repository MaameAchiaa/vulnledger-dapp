import { useState } from 'react';
import { generateFileHash, generateMerkleRoot } from './cryptoUtils';
import { uploadToIPFS } from './ipfsUtils';
import { getContract } from './web3Utils';

export default function SubmitPatch() {
  const [vulnId, setVulnId] = useState('');
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (files.length === 0) return alert("Select at least one file");

    try {
      setStatus("1. Hashing files...");
      const hashes = await Promise.all(Array.from(files).map(f => generateFileHash(f)));
      const merkleRoot = generateMerkleRoot(hashes);

      setStatus("2. Uploading files to IPFS...");
      const metadata = [];
      for (let i = 0; i < files.length; i++) {
        const cid = await uploadToIPFS(files[i]);
        metadata.push({ filename: files[i].name, hash: hashes[i], cid: cid });
      }

      setStatus("3. Uploading Metadata JSON to IPFS...");
      const metadataBlob = new Blob([JSON.stringify(metadata)], { type: 'application/json' });
      const metadataFile = new File([metadataBlob], "metadata.json");
      const metadataCid = await uploadToIPFS(metadataFile);

      setStatus("4. Sending to Blockchain (Confirm in MetaMask)...");
      const contract = await getContract();
      
      const tx = await contract.submitPatch(vulnId, merkleRoot, metadataCid);
      await tx.wait();
      
      setStatus("✅ Patch submitted successfully!");
    } catch (error) {
      console.error(error);
      setStatus("❌ Error: " + (error.reason || error.message));
    }
  };

  return (
    <div style={{ border: '1px solid #0f3460', padding: '20px', marginTop: '20px', backgroundColor: '#16213e' }}>
      <h2>Submit Patch (Developer)</h2>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <input type="number" placeholder="Vulnerability ID" value={vulnId} onChange={e => setVulnId(e.target.value)} required />
        <input type="file" multiple onChange={e => setFiles(e.target.files)} required />
        <button type="submit" style={{ padding: '10px', backgroundColor: '#007bff', color: 'white' }}>Submit Patch</button>
      </form>
      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#fbbf24' }}>{status}</p>}
    </div>
  );
}
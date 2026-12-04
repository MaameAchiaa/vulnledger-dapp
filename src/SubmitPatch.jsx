import { useState, useEffect } from 'react';
import { generateFileHash, generateMerkleRoot } from './cryptoUtils';
import { uploadToIPFS } from './ipfsUtils';
import { getContract } from './web3Utils';

export default function SubmitPatch({ account }) {
  const [vulnId, setVulnId] = useState('');
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState('');
  const [myAssignedVulns, setMyAssignedVulns] = useState([]);

  const loadMyVulns = async () => {
    try {
      const contract = await getContract();
      const count = await contract.getVulnerabilityCount();
      const assigned = [];
      
      for (let i = 1; i <= count; i++) {
        const v = await contract.getVulnerability(i);
        if (v.assignedDeveloper.toLowerCase() === account.toLowerCase() && (Number(v.status) === 1 || Number(v.status) === 2)) {
          assigned.push({ id: Number(v.id), title: v.title, status: Number(v.status) });
        }
      }
      setMyAssignedVulns(assigned);
    } catch (error) {
      console.error("Error loading assigned vulns:", error);
    }
  };

  useEffect(() => {
    if (account) loadMyVulns();
  }, [account, status]);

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
      setVulnId('');
      setFiles([]);
    } catch (error) {
      console.error(error);
      setStatus("❌ Error: " + (error.reason || error.message));
    }
  };

  return (
    <div style={{ border: '1px solid #334155', padding: '20px', marginTop: '20px', backgroundColor: '#1e293b', borderRadius: '12px' }}>
      <h2>Submit Patch (Developer)</h2>

      <div style={{ marginBottom: '20px', background: '#0f172a', padding: '15px', borderRadius: '8px', border: '1px solid #334155' }}>
        <h3 style={{ color: '#94a3b8' }}>Your Assigned Vulnerabilities</h3>
        {myAssignedVulns.length === 0 ? <p style={{ color: '#94a3b8' }}>You have no assigned vulnerabilities.</p> : (
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {myAssignedVulns.map(v => (
              <li key={v.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#1e293b', padding: '10px', marginBottom: '8px', border: '1px solid #334155', borderRadius: '8px' }}>
                <span><strong>ID {v.id}:</strong> {v.title} {v.status === 2 && "(Already Patched)"}</span>
                <button onClick={() => setVulnId(v.id.toString())} style={{ backgroundColor: '#fbbf24', color: '#0f172a', padding: '5px 10px' }}>
                  Select to Patch
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <input type="number" placeholder="Vulnerability ID" value={vulnId} onChange={e => setVulnId(e.target.value)} required />
        <input type="file" multiple onChange={e => setFiles(e.target.files)} required />
        <button 
          type="submit" 
          style={{ 
            padding: '10px 30px', 
            backgroundColor: '#6366f1', 
            color: 'white', 
            margin: '15px auto 0 auto', 
            display: 'block',
            borderRadius: '8px',
            border: 'none',
            fontWeight: 'bold',
            cursor: 'pointer'
          }}
        >
          Submit Patch
        </button>
      </form>
      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#fbbf24' }}>{status}</p>}
    </div>
  );
}
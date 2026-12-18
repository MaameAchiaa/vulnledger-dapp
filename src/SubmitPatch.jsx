import { useState, useEffect } from 'react';
import { generateFileHash, generateMerkleRoot, generateMerkleProof, encryptBytes, encryptJson } from './cryptoUtils';
import { uploadToIPFS } from './ipfsUtils';
import { getContract } from './web3Utils';

export default function SubmitPatch({ account }) {
  const [vulnId, setVulnId] = useState('');
  const [files, setFiles] = useState([]);
  const [passphrase, setPassphrase] = useState('');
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
      console.error('Error loading assigned vulns:', error);
    }
  };

  useEffect(() => {
    if (account) loadMyVulns();
  }, [account, status]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (files.length === 0) return alert('Select at least one file');
    if (!passphrase) return alert('Enter the case passphrase (shared out-of-band with the verifier)');

    try {
      setStatus('1. Hashing plaintext evidence files...');
      const hashes = await Promise.all(Array.from(files).map(f => generateFileHash(f)));
      const merkleRoot = generateMerkleRoot(hashes);

      setStatus('2. Encrypting files (AES-256-GCM) and uploading to IPFS...');
      const metadata = [];
      for (let i = 0; i < files.length; i++) {
        const buf = await files[i].arrayBuffer();
        const encBytes = await encryptBytes(buf, passphrase);
        const encFile = new File([encBytes], `${files[i].name}.enc`);
        const cid = await uploadToIPFS(encFile);
        const merkleProof = generateMerkleProof(hashes, hashes[i]);
        metadata.push({ filename: files[i].name, hash: hashes[i], cid, merkleProof });
      }

      setStatus('3. Encrypting metadata JSON and uploading to IPFS...');
      const encMetaBytes = await encryptJson(metadata, passphrase);
      const encMetaFile = new File([encMetaBytes], 'patch-metadata.json.enc');
      const metadataCid = await uploadToIPFS(encMetaFile);

      setStatus('4. Sending Merkle root + metadata CID to blockchain (confirm in MetaMask)...');
      const contract = await getContract();
      const tx = await contract.submitPatch(vulnId, merkleRoot, metadataCid);
      await tx.wait();

      setStatus('✅ Encrypted patch submitted successfully!');
      setVulnId('');
      setFiles([]);
      setPassphrase('');
    } catch (error) {
      console.error(error);
      setStatus('❌ Error: ' + (error.reason || error.message));
    }
  };

  return (
    <div style={{ border: '1px solid #cbd5e1', padding: '20px', marginTop: '20px', backgroundColor: '#ffffff', borderRadius: '12px' }}>
      <h2>Submit Patch (Developer)</h2>

      <div style={{ marginBottom: '20px', background: '#f1f5f9', padding: '15px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
        <h3 style={{ color: '#475569' }}>Your Assigned Vulnerabilities</h3>
        {myAssignedVulns.length === 0 ? <p style={{ color: '#64748b' }}>You have no assigned vulnerabilities.</p> : (
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {myAssignedVulns.map(v => (
              <li key={v.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#ffffff', padding: '10px', marginBottom: '8px', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                <span><strong>ID {v.id}:</strong> {v.title} {v.status === 2 && '(Already Patched)'}</span>
                <button onClick={() => setVulnId(v.id.toString())} style={{ backgroundColor: '#f59e0b', color: '#0f172a', border: 'none', padding: '5px 10px' }}>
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
        <input
          type="password"
          placeholder="Case passphrase (shared out-of-band with verifier)"
          value={passphrase}
          onChange={e => setPassphrase(e.target.value)}
          required
        />
        <button
          type="submit"
          style={{
            padding: '10px 30px',
            backgroundColor: '#4f46e5',
            color: '#ffffff',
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
      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#b45309' }}>{status}</p>}
    </div>
  );
}
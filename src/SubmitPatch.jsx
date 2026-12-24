import { useState, useEffect } from 'react';
import {
  generateFileHash, generateMerkleRoot, generateMerkleProof,
  generateDataKey, encryptBytesWithKey, encryptJsonWithKey,
  wrapDataKeyForRecipient, loadKeyPair
} from './cryptoUtils';
import { uploadToIPFS } from './ipfsUtils';
import { getContract, getRecipientPublicKeys } from './web3Utils';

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
      console.error('Error loading assigned vulns:', error);
    }
  };

  useEffect(() => {
    if (account) loadMyVulns();
  }, [account, status]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (files.length === 0) return alert('Select at least one file');

    try {
      setStatus('1. Hashing plaintext evidence files...');
      const hashes = await Promise.all(Array.from(files).map(f => generateFileHash(f)));
      const merkleRoot = generateMerkleRoot(hashes);

      setStatus('2. Generating random AES-256 patch data key...');
      const dataKey = generateDataKey();

      setStatus('3. Encrypting files and uploading to IPFS...');
      const metadata = [];
      for (let i = 0; i < files.length; i++) {
        const buf = await files[i].arrayBuffer();
        const encBytes = await encryptBytesWithKey(buf, dataKey);
        const cid = await uploadToIPFS(new File([encBytes], `${files[i].name}.enc`));
        const merkleProof = generateMerkleProof(hashes, hashes[i]);
        metadata.push({ filename: files[i].name, hash: hashes[i], cid, merkleProof });
      }

      setStatus('4. Encrypting patch metadata payload and uploading to IPFS...');
      const encPayloadBytes = await encryptJsonWithKey(metadata, dataKey);
      const payloadCid = await uploadToIPFS(new File([encPayloadBytes], 'patch-payload.enc'));

      setStatus('5. Wrapping patch key for recipients (Admin, Verifier)...');
      const recips = await getRecipientPublicKeys(['Admin', 'Verifier']);
      const myPair = loadKeyPair(account);
      if (myPair) recips[account.toLowerCase()] = myPair.publicJwk;

      const wrappedKeys = {};
      for (const [addr, pub] of Object.entries(recips)) {
        wrappedKeys[addr] = await wrapDataKeyForRecipient(dataKey, pub);
      }
      if (Object.keys(wrappedKeys).length === 0) {
        throw new Error('No recipient public keys found. Ask Admin/Verifier to connect once and register their keys first.');
      }

      const keyBundle = { type: 'vulnledger-keybundle-v1', wrappedKeys };
      const keyBundleCid = await uploadToIPFS(new File([JSON.stringify(keyBundle)], 'keybundle.json'));

      const index = { v: 1, keyBundleCid, payloadCid };
      const indexCid = await uploadToIPFS(new File([JSON.stringify(index)], 'index.json'));

      setStatus('6. Sending Merkle root + index CID to blockchain (confirm in MetaMask)...');
      const contract = await getContract();
      const tx = await contract.submitPatch(vulnId, merkleRoot, indexCid);
      await tx.wait();

      setStatus(`✅ Encrypted patch submitted! Wrapped key for ${Object.keys(wrappedKeys).length} recipient(s).`);
      setVulnId(''); setFiles([]);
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
        <button type="submit" style={{
          padding: '10px 30px', backgroundColor: '#4f46e5', color: '#ffffff',
          margin: '15px auto 0 auto', display: 'block', borderRadius: '8px',
          border: 'none', fontWeight: 'bold', cursor: 'pointer'
        }}>
          Submit Patch
        </button>
      </form>
      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#b45309' }}>{status}</p>}
    </div>
  );
}
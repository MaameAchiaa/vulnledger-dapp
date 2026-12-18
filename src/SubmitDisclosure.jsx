import { useState } from 'react';
import CryptoJS from 'crypto-js';
import { generateFileHash } from './cryptoUtils';
import { uploadToIPFS } from './ipfsUtils';
import { getContract } from './web3Utils';

export default function SubmitDisclosure({ account }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) return alert("Please select a file");

    try {
      setStatus("1. Hashing file (SHA-256)...");
      const fileHash = await generateFileHash(file);

      setStatus("2. Generating hiding commitment (file hash + random nonce)...");
      const nonce = '0x' + CryptoJS.lib.WordArray.random(32).toString(CryptoJS.enc.Hex);
      const commitment =
        '0x' + CryptoJS.SHA256(fileHash.slice(2) + nonce.slice(2)).toString(CryptoJS.enc.Hex);

      setStatus("3. Uploading report file to IPFS...");
      const reportCid = await uploadToIPFS(file);

      setStatus("4. Uploading disclosure metadata to IPFS...");
      const metadata = {
        type: "vuln-disclosure-v1",
        reportCid: reportCid,
        fileHash: fileHash,
        nonce: nonce
      };
      const metadataBlob = new Blob([JSON.stringify(metadata)], { type: 'application/json' });
      const metadataFile = new File([metadataBlob], "disclosure-metadata.json");
      const metadataCid = await uploadToIPFS(metadataFile);

      setStatus("5. Sending commitment to Blockchain (Confirm in MetaMask)...");
      const contract = await getContract();

      // bytes32 commitment (0x + 64 hex chars)
      const bytes32Hash = commitment.padEnd(66, '0').slice(0, 66);

      const tx = await contract.submitVulnerability(
        title,
        description,
        "High",
        bytes32Hash,
        metadataCid
      );

      setStatus("6. Waiting for block confirmation...");
      const receipt = await tx.wait();

      const event = receipt.logs.find(log => log.fragment && log.fragment.name === 'VulnerabilitySubmitted');
      const newVulnId = event ? event.args.vulnId.toString() : "Unknown";

      setStatus(`✅ Disclosure recorded! Your Vulnerability ID is: ${newVulnId}`);
      setTitle('');
      setDescription('');
      setFile(null);
    } catch (error) {
      console.error(error);
      setStatus("❌ Error: " + (error.reason || error.message));
    }
  };

  return (
    <div style={{ border: '1px solid #cbd5e1', padding: '20px', marginTop: '20px', backgroundColor: '#ffffff', borderRadius: '12px' }}>
      <h2>Submit Vulnerability (Researcher)</h2>
      <p>Connected Wallet: {account}</p>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <input type="text" placeholder="Vulnerability Title" value={title} onChange={e => setTitle(e.target.value)} required />
        <textarea placeholder="Description" value={description} onChange={e => setDescription(e.target.value)} required />
        <input type="file" onChange={e => setFile(e.target.files[0])} required />
        <button
          type="submit"
          style={{
            padding: '10px 30px',
            backgroundColor: '#15803d',
            color: '#ffffff',
            margin: '15px auto 0 auto',
            display: 'block',
            borderRadius: '8px',
            border: 'none',
            fontWeight: 'bold',
            cursor: 'pointer'
          }}
        >
          Submit Disclosure
        </button>
      </form>

      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#b45309' }}>{status}</p>}
    </div>
  );
}
import { useState } from 'react';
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
      const contentHash = await generateFileHash(file);

      setStatus("2. Uploading to IPFS...");
      const ipfsHash = await uploadToIPFS(file);

      setStatus("3. Sending to Blockchain (Confirm in MetaMask)...");
      const contract = await getContract();

      // Convert the hex string hash to bytes32 format for Solidity
      const bytes32Hash = contentHash.padEnd(66, '0').slice(0, 66);

      const tx = await contract.submitVulnerability(
        title,
        description,
        "High",
        bytes32Hash,
        ipfsHash
      );

      setStatus("4. Waiting for block confirmation...");
      const receipt = await tx.wait();

      // Get the Vulnerability ID from the blockchain event
      const event = receipt.logs.find(log => log.fragment && log.fragment.name === 'VulnerabilitySubmitted');
      const newVulnId = event ? event.args.vulnId.toString() : "Unknown";

      setStatus(`✅ Disclosure recorded! Your Vulnerability ID is: ${newVulnId}`);

      setStatus("✅ Disclosure successfully recorded on blockchain!");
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
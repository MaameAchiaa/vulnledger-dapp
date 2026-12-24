import { useState } from 'react';
import CryptoJS from 'crypto-js';
import { generateFileHash, encryptBytes, encryptJson } from './cryptoUtils';
import { uploadToIPFS } from './ipfsUtils';
import { getContract } from './web3Utils';

export default function SubmitDisclosure({ account }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) return alert('Please select a file');
    if (!passphrase) return alert('Enter the case passphrase (shared out-of-band with the verifier)');

    try {
      setStatus('1. Hashing plaintext report (SHA-256)...');
      const fileHash = await generateFileHash(file);

      setStatus('2. Building hiding commitment: SHA-256(fileHash || nonce)...');
      const nonce = '0x' + CryptoJS.lib.WordArray.random(32).toString(CryptoJS.enc.Hex);
      const commitment = '0x' + CryptoJS.SHA256(fileHash.slice(2) + nonce.slice(2)).toString(CryptoJS.enc.Hex);

      setStatus('3. Encrypting report (AES-256-GCM) and uploading to IPFS...');
      const fileBuf = await file.arrayBuffer();
      const encFileBytes = await encryptBytes(fileBuf, passphrase);
      const encFile = new File([encFileBytes], `${file.name}.enc`);
      const reportCid = await uploadToIPFS(encFile);

      setStatus('4. Encrypting disclosure metadata and uploading to IPFS...');
      const metadata = {
        type: 'vuln-disclosure-v2',
        reportCid,
        reportFilename: file.name,   
        fileHash,
        nonce,
        title,
        description
    };
      const encMetaBytes = await encryptJson(metadata, passphrase);
      const encMetaFile = new File([encMetaBytes], 'disclosure-metadata.json.enc');
      const metadataCid = await uploadToIPFS(encMetaFile);

      setStatus('5. Sending commitment to blockchain (confirm in MetaMask)...');
      const contract = await getContract();
      const bytes32Hash = commitment.padEnd(66, '0').slice(0, 66);

      const tx = await contract.submitVulnerability(
        title,
        'Confidential details are encrypted on IPFS.',
        'High',
        bytes32Hash,
        metadataCid
      );

      setStatus('6. Waiting for block confirmation...');
      const receipt = await tx.wait();
      const event = receipt.logs.find(log => log.fragment && log.fragment.name === 'VulnerabilitySubmitted');
      const newVulnId = event ? event.args.vulnId.toString() : 'Unknown';

      setStatus(`✅ Encrypted disclosure recorded! Vulnerability ID: ${newVulnId}`);
      setTitle('');
      setDescription('');
      setFile(null);
      setPassphrase('');
    } catch (error) {
      console.error(error);
      setStatus('❌ Error: ' + (error.reason || error.message));
    }
  };

  return (
    <div style={{ border: '1px solid #cbd5e1', padding: '20px', marginTop: '20px', backgroundColor: '#ffffff', borderRadius: '12px' }}>
      <h2>Submit Vulnerability (Researcher)</h2>
      <p>Connected Wallet: {account}</p>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <input type="text" placeholder="Vulnerability Title" value={title} onChange={e => setTitle(e.target.value)} required />
        <textarea placeholder="Description (encrypted off-chain)" value={description} onChange={e => setDescription(e.target.value)} required />
        <input
          type="password"
          placeholder="Case passphrase (shared out-of-band with verifier)"
          value={passphrase}
          onChange={e => setPassphrase(e.target.value)}
          required
        />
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
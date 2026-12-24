import { useState } from 'react';
import CryptoJS from 'crypto-js';
import {
  generateFileHash, generateDataKey, encryptBytesWithKey, encryptJsonWithKey,
  wrapDataKeyForRecipient, loadKeyPair
} from './cryptoUtils';
import { uploadToIPFS } from './ipfsUtils';
import { getContract, getRecipientPublicKeys } from './web3Utils';

export default function SubmitDisclosure({ account }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) return alert('Please select a file');

    try {
      setStatus('1. Hashing plaintext report (SHA-256)...');
      const fileHash = await generateFileHash(file);

      setStatus('2. Building hiding commitment SHA-256(fileHash || nonce)...');
      const nonce = '0x' + CryptoJS.lib.WordArray.random(32).toString(CryptoJS.enc.Hex);
      const commitment = '0x' + CryptoJS.SHA256(fileHash.slice(2) + nonce.slice(2)).toString(CryptoJS.enc.Hex);

      setStatus('3. Generating random AES-256 case data key...');
      const dataKey = generateDataKey();

      setStatus('4. Encrypting report (AES-256-GCM) and uploading to IPFS...');
      const fileBuf = await file.arrayBuffer();
      const encFileBytes = await encryptBytesWithKey(fileBuf, dataKey);
      const reportCid = await uploadToIPFS(new File([encFileBytes], `${file.name}.enc`));

      setStatus('5. Encrypting metadata payload and uploading to IPFS...');
      const payload = {
        type: 'vuln-disclosure-v3',
        reportCid,
        reportFilename: file.name,
        fileHash,
        nonce,
        title,
        description
      };
      const encPayloadBytes = await encryptJsonWithKey(payload, dataKey);
      const payloadCid = await uploadToIPFS(new File([encPayloadBytes], 'disclosure-payload.enc'));

      setStatus('6. Wrapping case key for recipients (Admin, Verifier, Developer)...');
      const recips = await getRecipientPublicKeys(['Admin', 'Verifier', 'Developer']);
      const myPair = loadKeyPair(account);
      if (myPair) recips[account.toLowerCase()] = myPair.publicJwk;

      const wrappedKeys = {};
      for (const [addr, pub] of Object.entries(recips)) {
        wrappedKeys[addr] = await wrapDataKeyForRecipient(dataKey, pub);
      }
      if (Object.keys(wrappedKeys).length === 0) {
        throw new Error('No recipient public keys found. Ask Admin/Verifier/Developer to connect once and register their keys first.');
      }

      const keyBundle = { type: 'vulnledger-keybundle-v1', wrappedKeys };
      const keyBundleCid = await uploadToIPFS(new File([JSON.stringify(keyBundle)], 'keybundle.json'));

      const index = { v: 1, keyBundleCid, payloadCid };
      const indexCid = await uploadToIPFS(new File([JSON.stringify(index)], 'index.json'));

      setStatus('7. Sending commitment to blockchain (confirm in MetaMask)...');
      const contract = await getContract();
      const bytes32Hash = commitment.padEnd(66, '0').slice(0, 66);
      const tx = await contract.submitVulnerability(
        title,
        'Confidential details are encrypted on IPFS.',
        'High',
        bytes32Hash,
        indexCid
      );

      setStatus('8. Waiting for confirmation...');
      const receipt = await tx.wait();
      const ev = receipt.logs.find(l => l.fragment && l.fragment.name === 'VulnerabilitySubmitted');
      const newId = ev ? ev.args.vulnId.toString() : 'Unknown';

      setStatus(`✅ Encrypted disclosure recorded! Vulnerability ID: ${newId}. Wrapped key for ${Object.keys(wrappedKeys).length} recipient(s).`);
      setTitle(''); setDescription(''); setFile(null);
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
        <input type="file" onChange={e => setFile(e.target.files[0])} required />
        <button type="submit" style={{
          padding: '10px 30px', backgroundColor: '#15803d', color: '#ffffff',
          margin: '15px auto 0 auto', display: 'block', borderRadius: '8px',
          border: 'none', fontWeight: 'bold', cursor: 'pointer'
        }}>
          Submit Disclosure
        </button>
      </form>

      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#b45309' }}>{status}</p>}
    </div>
  );
}
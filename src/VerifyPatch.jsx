import { useState, useEffect } from 'react';
import { getContract } from './web3Utils';
import { generateMerkleRoot, verifyMerkleProof, decryptBytes, decryptJson } from './cryptoUtils';
import CryptoJS from 'crypto-js';

export default function VerifyPatch() {
  const [patchId, setPatchId] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [patchData, setPatchData] = useState(null);
  const [metadata, setMetadata] = useState([]);
  const [status, setStatus] = useState('');
  const [pendingPatches, setPendingPatches] = useState([]);
  const [vulnData, setVulnData] = useState(null);

  const getStatusText = (statusNum) => {
    if (statusNum === 0) return 'Indeterminate (Pending)';
    if (statusNum === 1) return 'Compliant ✅';
    if (statusNum === 2) return 'Non-Compliant ❌';
    if (statusNum === 3) return 'Revoked 🚫';
    return 'Unknown';
  };

  const loadPendingPatches = async () => {
    try {
      const contract = await getContract();
      const vulnCount = await contract.getVulnerabilityCount();
      const pending = [];
      for (let i = 1; i <= vulnCount; i++) {
        const vuln = await contract.getVulnerability(i);
        if (Number(vuln.status) === 2) {
          const patchIds = await contract.getPatchesForVulnerability(i);
          for (let j = 0; j < patchIds.length; j++) {
            const patch = await contract.getPatch(patchIds[j]);
            if (Number(patch.status) === 0) {
              pending.push({ patchId: Number(patch.id), vulnId: Number(vuln.id), title: vuln.title });
            }
          }
        }
      }
      setPendingPatches(pending);
    } catch (error) {
      console.error(error);
    }
  };

  useEffect(() => {
    loadPendingPatches();
  }, [status]);

  const fetchPatch = async (idToFetch = patchId) => {
    if (!passphrase) return alert('Enter the case passphrase to decrypt the evidence');
    try {
      setStatus('Fetching patch from blockchain...');
      const contract = await getContract();
      const data = await contract.getPatch(idToFetch);

      setStatus('Downloading & decrypting patch metadata from IPFS...');
      const metaResp = await fetch(`https://gateway.pinata.cloud/ipfs/${data.ipfsHash}`);
      const metaBuf = await metaResp.arrayBuffer();
      const metaJson = await decryptJson(metaBuf, passphrase);

      setStatus('Downloading & decrypting disclosure metadata from IPFS...');
      const vuln = await contract.getVulnerability(data.vulnerabilityId);
      const vResp = await fetch(`https://gateway.pinata.cloud/ipfs/${vuln.ipfsHash}`);
      const vBuf = await vResp.arrayBuffer();
      const vMeta = await decryptJson(vBuf, passphrase);

      setVulnData({
        title: vMeta.title || vuln.title,
        description: vMeta.description || vuln.description,
        contentHash: vuln.contentHash,
        reportCid: vMeta.reportCid,
        reportFilename: vMeta.reportFilename || `${(vMeta.title || 'vulnerability-report').replace(/\s+/g, '_')}_report`,
        fileHash: vMeta.fileHash,
        nonce: vMeta.nonce
      });

      let revokeReason = '';
      if (Number(data.status) === 3) {
        try { revokeReason = await contract.revocationReasons(idToFetch); } catch (e) { /* ignore */ }
      }

      setMetadata(Array.isArray(metaJson) ? metaJson : []);
      setPatchData({
        merkleRoot: data.merkleRoot,
        ipfsHash: data.ipfsHash,
        status: Number(data.status),
        revokeReason
      });
      setStatus('Data decrypted and loaded.');
    } catch (error) {
      setMetadata([]);
      setPatchData(null);
      setStatus('❌ ' + (error.message || error.reason || 'Failed to fetch/decrypt'));
    }
  };

  const handleSelectPending = (id) => {
    setPatchId(id.toString());
    fetchPatch(id);
  };

  // Decrypt and download readable plaintext file
  const downloadDecrypted = async (cid, filename) => {
    if (!passphrase) return alert('Enter the case passphrase first');
    try {
      setStatus(`Downloading & decrypting ${filename}...`);
      const resp = await fetch(`https://gateway.pinata.cloud/ipfs/${cid}`);
      const buf = await resp.arrayBuffer();
      const plainBuf = await decryptBytes(buf, passphrase);

      const url = URL.createObjectURL(new Blob([plainBuf]));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setStatus(`✅ Decrypted ${filename} downloaded.`);
    } catch (error) {
      setStatus('❌ ' + error.message);
    }
  };

  // Decrypt and open readable plaintext in a new tab (where browser supports it)
  const openDecrypted = async (cid, filename) => {
    if (!passphrase) return alert('Enter the case passphrase first');
    try {
      setStatus(`Downloading & decrypting ${filename}...`);
      const resp = await fetch(`https://gateway.pinata.cloud/ipfs/${cid}`);
      const buf = await resp.arrayBuffer();
      const plainBuf = await decryptBytes(buf, passphrase);

      const url = URL.createObjectURL(new Blob([plainBuf]));
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);

      setStatus(`✅ Decrypted ${filename} opened.`);
    } catch (error) {
      setStatus('❌ ' + error.message);
    }
  };

  const verifyFile = async (fileObj) => {
    try {
      setStatus(`Downloading encrypted ${fileObj.filename} from IPFS...`);
      const resp = await fetch(`https://gateway.pinata.cloud/ipfs/${fileObj.cid}`);
      const buf = await resp.arrayBuffer();

      setStatus('Decrypting file and hashing plaintext...');
      const plainBuf = await decryptBytes(buf, passphrase);
      const wordArray = CryptoJS.lib.WordArray.create(plainBuf);
      const computedHash = '0x' + CryptoJS.SHA256(wordArray).toString(CryptoJS.enc.Hex);

      if (computedHash.toLowerCase() !== fileObj.hash.toLowerCase()) {
        setStatus(`⚠️ TAMPERED! ${fileObj.filename} does not match the metadata record.`);
        return;
      }

      if (Array.isArray(fileObj.merkleProof)) {
        const proofOk = verifyMerkleProof(fileObj.hash, fileObj.merkleProof, patchData.merkleRoot);
        if (proofOk) {
          setStatus(`✅ INTEGRITY VERIFIED! ${fileObj.filename} is authentic. Merkle inclusion proof matches the on-chain root.`);
        } else {
          setStatus('⚠️ TAMPERED! Merkle inclusion proof does not match the on-chain Merkle root.');
        }
        return;
      }

      const allHashes = metadata.map(m => m.hash);
      const rebuiltRoot = generateMerkleRoot(allHashes);
      if (rebuiltRoot === patchData.merkleRoot) {
        setStatus(`✅ INTEGRITY VERIFIED! ${fileObj.filename} is authentic. Root matches blockchain.`);
      } else {
        setStatus('⚠️ TAMPERED! The metadata Merkle Root does not match the blockchain.');
      }
    } catch (error) {
      setStatus('❌ ' + error.message);
    }
  };

  const verifyReportCommitment = async () => {
    if (!vulnData) return;
    if (!passphrase) return alert('Enter the case passphrase first');
    try {
      setStatus('Downloading encrypted report from IPFS...');
      const response = await fetch(`https://gateway.pinata.cloud/ipfs/${vulnData.reportCid}`);
      const buf = await response.arrayBuffer();

      setStatus('Decrypting report and verifying commitment...');
      const plainBuf = await decryptBytes(buf, passphrase);
      const wordArray = CryptoJS.lib.WordArray.create(plainBuf);
      const computedFileHash = '0x' + CryptoJS.SHA256(wordArray).toString(CryptoJS.enc.Hex);

      if (computedFileHash.toLowerCase() !== vulnData.fileHash.toLowerCase()) {
        setStatus('⚠️ TAMPERED! Report file hash does not match disclosure metadata.');
        return;
      }

      const recomputedCommitment =
        '0x' + CryptoJS.SHA256(computedFileHash.slice(2) + vulnData.nonce.slice(2)).toString(CryptoJS.enc.Hex);

      if (recomputedCommitment.toLowerCase() === vulnData.contentHash.toLowerCase()) {
        setStatus('✅ COMMITMENT VERIFIED: SHA-256(fileHash || nonce) matches on-chain commitment.');
      } else {
        setStatus('⚠️ TAMPERED! Recomputed commitment does not match on-chain contentHash.');
      }
    } catch (error) {
      setStatus('❌ Error verifying commitment: ' + error.message);
    }
  };

  const attest = async (attestationStatus) => {
    try {
      setStatus('Sending attestation to blockchain...');
      const contract = await getContract();
      const tx = await contract.verifyPatch(patchId, attestationStatus, 'v1.0');
      await tx.wait();
      setStatus('✅ Attestation recorded!');
      setPatchData(null);
      setPatchId('');
    } catch (error) {
      setStatus('❌ Error: ' + (error.reason || error.message));
    }
  };

  return (
    <div style={{ border: '1px solid #cbd5e1', padding: '20px', marginTop: '20px', backgroundColor: '#ffffff', borderRadius: '12px' }}>
      <h2>Verify Patch (Verifier)</h2>

      <div style={{ marginBottom: '20px', background: '#f1f5f9', padding: '15px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
        <h3>Patches Pending Attestation</h3>
        {pendingPatches.length === 0 ? <p>No patches pending verification.</p> : (
          <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #cbd5e1' }}>
                <th>Patch ID</th><th>Vulnerability</th><th>Action</th>
              </tr>
            </thead>
            <tbody>
              {pendingPatches.map(p => (
                <tr key={p.patchId} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td>{p.patchId}</td>
                  <td>#{p.vulnId} - {p.title}</td>
                  <td>
                    <button onClick={() => handleSelectPending(p.patchId)} style={{ backgroundColor: '#eab308', color: '#0f172a', border: 'none', padding: '5px 10px' }}>
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div style={{ borderTop: '2px solid #cbd5e1', paddingTop: '20px' }}>
        <h3>Review Patch #{patchId}</h3>
        <div style={{ display: 'flex', gap: '10px', marginBottom: '15px', flexWrap: 'wrap' }}>
          <input
            type="password"
            placeholder="Case passphrase (shared out-of-band)"
            value={passphrase}
            onChange={e => setPassphrase(e.target.value)}
            style={{ maxWidth: '320px' }}
          />
          <input type="number" placeholder="Patch ID" value={patchId} onChange={e => setPatchId(e.target.value)} style={{ maxWidth: '150px' }} />
          <button onClick={() => fetchPatch()}>Fetch & Decrypt</button>
        </div>

        {patchData && (
          <div style={{ background: '#f8fafc', padding: '15px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <div style={{ marginBottom: '15px', padding: '10px', background: '#eef2ff', borderRadius: '5px', border: '1px solid #e2e8f0' }}>
              <h4 style={{ margin: '0 0 10px 0', color: '#b45309' }}>Original Vulnerability Report (decrypted)</h4>
              <p><strong>Title:</strong> {vulnData.title}</p>
              <p><strong>Description:</strong> {vulnData.description}</p>
              <p style={{ wordBreak: 'break-all' }}>
                <strong>On-Chain Commitment (contentHash):</strong> {vulnData.contentHash}
              </p>
              <p style={{ wordBreak: 'break-all', fontSize: '12px', color: '#475569' }}>
                <strong>Nonce:</strong> {vulnData.nonce}
              </p>
              <div style={{ marginTop: '8px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  onClick={() => downloadDecrypted(vulnData.reportCid, vulnData.reportFilename)}
                  style={{ backgroundColor: '#0ea5e9', color: '#ffffff', border: 'none', padding: '5px 10px' }}
                >
                  Decrypt & Download Report
                </button>
                <button
                  onClick={() => openDecrypted(vulnData.reportCid, vulnData.reportFilename)}
                  style={{ backgroundColor: '#6366f1', color: '#ffffff', border: 'none', padding: '5px 10px' }}
                >
                  Decrypt & Open Report
                </button>
                <button
                  onClick={verifyReportCommitment}
                  style={{ backgroundColor: '#eab308', color: '#0f172a', border: 'none', padding: '5px 10px' }}
                >
                  Verify Commitment
                </button>
                <span style={{ fontSize: '12px', color: '#64748b' }}>
                  (Raw IPFS blob is encrypted; use the buttons above to read it)
                </span>
              </div>
            </div>

            <p style={{ wordBreak: 'break-all' }}><strong>On-Chain Merkle Root:</strong> {patchData.merkleRoot}</p>
            <p><strong>Current Status:</strong> <span style={{ color: patchData.status === 3 ? '#b91c1c' : '#15803d' }}>{getStatusText(patchData.status)}</span></p>

            {patchData.status === 3 && (
              <p style={{ background: '#fee2e2', border: '1px solid #fecaca', padding: '10px', borderRadius: '6px', color: '#991b1b' }}>
                <strong>Revocation Reason (on-chain):</strong> {patchData.revokeReason || 'Not provided'}
              </p>
            )}

            <h4>Select a file to verify:</h4>
            <ul>
              {metadata.map((file, index) => (
                <li key={index} style={{ marginBottom: '10px' }}>
                  {file.filename}
                  <button onClick={() => verifyFile(file)} style={{ marginLeft: '10px', backgroundColor: '#eab308', color: '#0f172a', border: 'none' }}>
                    Verify
                  </button>
                  <button
                    onClick={() => downloadDecrypted(file.cid, file.filename)}
                    style={{ marginLeft: '10px', backgroundColor: '#0ea5e9', color: '#ffffff', border: 'none' }}
                  >
                    Decrypt & Download
                  </button>
                  <button
                    onClick={() => openDecrypted(file.cid, file.filename)}
                    style={{ marginLeft: '10px', backgroundColor: '#6366f1', color: '#ffffff', border: 'none' }}
                  >
                    Decrypt & Open
                  </button>
                  {file.merkleProof && (
                    <details style={{ marginTop: '5px' }}>
                      <summary style={{ cursor: 'pointer', fontSize: '12px', color: '#475569' }}>
                        Merkle Proof ({file.merkleProof.length} sibling hashes)
                      </summary>
                      <ul style={{ fontSize: '11px', wordBreak: 'break-all' }}>
                        {file.merkleProof.map((p, i) => <li key={i}>{p}</li>)}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ul>

            {patchData.status === 0 ? (
              <div style={{ marginTop: '15px', borderTop: '1px solid #cbd5e1', paddingTop: '15px', display: 'flex', gap: '10px' }}>
                <button onClick={() => attest(1)} style={{ backgroundColor: '#15803d', color: '#ffffff', border: 'none' }}>Mark Compliant</button>
                <button onClick={() => attest(2)} style={{ backgroundColor: '#b91c1c', color: '#ffffff', border: 'none' }}>Mark Non-Compliant</button>
                <button onClick={() => attest(0)} style={{ backgroundColor: '#eab308', color: '#0f172a', border: 'none' }}>Mark Indeterminate</button>
              </div>
            ) : (
              <p style={{ marginTop: '15px', color: '#64748b' }}>
                {patchData.status === 3
                  ? `This patch has been revoked by the Admin. Reason: ${patchData.revokeReason || 'Not provided'}`
                  : 'This patch has already been attested.'}
              </p>
            )}
          </div>
        )}
      </div>

      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#b45309' }}>{status}</p>}
    </div>
  );
}
import { useState, useEffect } from 'react';
import { getContract } from './web3Utils';
import { generateMerkleRoot, verifyMerkleProof } from './cryptoUtils';
import CryptoJS from 'crypto-js';

export default function VerifyPatch() {
  const [patchId, setPatchId] = useState('');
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
              pending.push({
                patchId: Number(patch.id),
                vulnId: Number(vuln.id),
                title: vuln.title
              });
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
    try {
      setStatus("Fetching data from blockchain...");
      const contract = await getContract();
      const data = await contract.getPatch(idToFetch);

      setStatus("Fetching metadata from IPFS...");
      const response = await fetch(`https://gateway.pinata.cloud/ipfs/${data.ipfsHash}`);
      const textData = await response.text();

      const vuln = await contract.getVulnerability(data.vulnerabilityId);

      // Try to parse vulnerability disclosure metadata (new salted-commitment format)
      let reportCid = vuln.ipfsHash;
      let isLegacy = true;
      let vFileHash = null;
      let vNonce = null;
      try {
        const metaResp = await fetch(`https://gateway.pinata.cloud/ipfs/${vuln.ipfsHash}`);
        const metaText = await metaResp.text();
        const parsed = JSON.parse(metaText);
        if (parsed && parsed.reportCid && parsed.fileHash && parsed.nonce) {
          reportCid = parsed.reportCid;
          isLegacy = false;
          vFileHash = parsed.fileHash;
          vNonce = parsed.nonce;
        }
      } catch (e) {
        // legacy format: vuln.ipfsHash is the raw report file
      }

      setVulnData({
        title: vuln.title,
        description: vuln.description,
        contentHash: vuln.contentHash,
        reportCid,
        fileHash: vFileHash,
        nonce: vNonce,
        isLegacy
      });

      let metaJson = [];
      try {
        metaJson = JSON.parse(textData);
        if (!Array.isArray(metaJson)) throw new Error("Not an array");
      } catch (e) {
        metaJson = [{ filename: "Original Raw File (Old Format)", hash: data.merkleRoot, cid: data.ipfsHash }];
      }

      // Fetch revocation reason if the attestation was revoked
      let revokeReason = '';
      if (Number(data.status) === 3) {
        try {
          revokeReason = await contract.revocationReasons(idToFetch);
        } catch (e) { /* ignore */ }
      }

      setMetadata(metaJson);
      setPatchData({
        merkleRoot: data.merkleRoot,
        ipfsHash: data.ipfsHash,
        status: Number(data.status),
        revokeReason
      });
      setStatus("Data fetched.");
    } catch (error) {
      setStatus("❌ Error: " + error.message);
    }
  };

  const handleSelectPending = (id) => {
    setPatchId(id.toString());
    fetchPatch(id);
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

        if (Array.isArray(fileObj.merkleProof)) {
          const proofOk = verifyMerkleProof(fileObj.hash, fileObj.merkleProof, patchData.merkleRoot);
          if (proofOk) {
            setStatus(`✅ INTEGRITY VERIFIED! ${fileObj.filename} is authentic. Merkle inclusion proof matches the on-chain root.`);
          } else {
            setStatus("⚠️ TAMPERED! Merkle inclusion proof does not match the on-chain Merkle root.");
          }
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

  const verifyReportCommitment = async () => {
    if (!vulnData) return;
    try {
      setStatus("Downloading original report from IPFS...");
      const response = await fetch(`https://gateway.pinata.cloud/ipfs/${vulnData.reportCid}`);
      const blob = await response.blob();

      const reader = new FileReader();
      reader.onload = (event) => {
        const wordArray = CryptoJS.lib.WordArray.create(event.target.result);
        const computedFileHash = '0x' + CryptoJS.SHA256(wordArray).toString(CryptoJS.enc.Hex);

        if (vulnData.isLegacy) {
          if (computedFileHash.toLowerCase() === vulnData.contentHash.toLowerCase()) {
            setStatus("✅ LEGACY COMMITMENT VERIFIED: report hash matches on-chain contentHash.");
          } else {
            setStatus("⚠️ TAMPERED! Report hash does not match on-chain contentHash.");
          }
          return;
        }

        if (computedFileHash.toLowerCase() !== vulnData.fileHash.toLowerCase()) {
          setStatus("⚠️ TAMPERED! Report file hash does not match disclosure metadata.");
          return;
        }

        const recomputedCommitment =
          '0x' + CryptoJS.SHA256(computedFileHash.slice(2) + vulnData.nonce.slice(2)).toString(CryptoJS.enc.Hex);

        if (recomputedCommitment.toLowerCase() === vulnData.contentHash.toLowerCase()) {
          setStatus("✅ COMMITMENT VERIFIED: SHA-256(fileHash || nonce) matches on-chain commitment.");
        } else {
          setStatus("⚠️ TAMPERED! Recomputed commitment does not match on-chain contentHash.");
        }
      };
      reader.readAsArrayBuffer(blob);
    } catch (error) {
      setStatus("❌ Error verifying commitment: " + error.message);
    }
  };

  const attest = async (attestationStatus) => {
    try {
      setStatus("Sending attestation to Blockchain...");
      const contract = await getContract();
      const tx = await contract.verifyPatch(patchId, attestationStatus, "v1.0");
      await tx.wait();
      setStatus("✅ Attestation recorded!");
      setPatchData(null);
      setPatchId('');
    } catch (error) {
      setStatus("❌ Error: " + (error.reason || error.message));
    }
  };

  return (
    <div style={{ border: '1px solid #cbd5e1', padding: '20px', marginTop: '20px', backgroundColor: '#ffffff', borderRadius: '12px' }}>
      <h2>Verify Patch (Verifier)</h2>

      {/* PENDING PATCHES TABLE */}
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

      {/* VERIFICATION DETAILS */}
      <div style={{ borderTop: '2px solid #cbd5e1', paddingTop: '20px' }}>
        <h3>Review Patch #{patchId}</h3>
        <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
          <input type="number" placeholder="Or enter Patch ID manually" value={patchId} onChange={e => setPatchId(e.target.value)} />
          <button onClick={() => fetchPatch()}>Fetch Patch Data</button>
        </div>

        {patchData && (
          <div style={{ background: '#f8fafc', padding: '15px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <div style={{ marginBottom: '15px', padding: '10px', background: '#eef2ff', borderRadius: '5px', border: '1px solid #e2e8f0' }}>
              <h4 style={{ margin: '0 0 10px 0', color: '#b45309' }}>Original Vulnerability Report</h4>
              <p><strong>Title:</strong> {vulnData.title}</p>
              <p><strong>Description:</strong> {vulnData.description}</p>
              <p style={{ wordBreak: 'break-all' }}>
                <strong>On-Chain Commitment (contentHash):</strong> {vulnData.contentHash}
              </p>
              {!vulnData.isLegacy && (
                <p style={{ wordBreak: 'break-all', fontSize: '12px', color: '#475569' }}>
                  <strong>Nonce:</strong> {vulnData.nonce}
                </p>
              )}
              <div style={{ marginTop: '8px' }}>
                <a
                  href={`https://gateway.pinata.cloud/ipfs/${vulnData.reportCid}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#15803d', textDecoration: 'underline' }}
                >
                  (Open Original Report File)
                </a>
                <button
                  onClick={verifyReportCommitment}
                  style={{ marginLeft: '10px', backgroundColor: '#eab308', color: '#0f172a', border: 'none', padding: '5px 10px' }}
                >
                  Verify Commitment
                </button>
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
                  <a
                    href={`https://gateway.pinata.cloud/ipfs/${file.cid}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ marginLeft: '10px', color: '#15803d', textDecoration: 'underline' }}
                  >
                    (Open File)
                  </a>
                  <button onClick={() => verifyFile(file)} style={{ marginLeft: '10px', backgroundColor: '#eab308', color: '#0f172a', border: 'none' }}>
                    Verify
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
                  : "This patch has already been attested."}
              </p>
            )}
          </div>
        )}
      </div>

      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#b45309' }}>{status}</p>}
    </div>
  );
}
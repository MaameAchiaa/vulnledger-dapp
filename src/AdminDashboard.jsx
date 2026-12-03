import { useState, useEffect } from 'react';
import { getContract } from './web3Utils';

export default function AdminDashboard() {
  const [openVulns, setOpenVulns] = useState([]);
  const [developers, setDevelopers] = useState([]);
  
  const [address, setAddress] = useState('');
  const [patchId, setPatchId] = useState('');
  const [status, setStatus] = useState('');
  
  // Track which vuln the admin is currently assigning
  const [assigningVulnId, setAssigningVulnId] = useState(null);
  const [selectedDev, setSelectedDev] = useState('');

  // Load Blockchain Data on Mount
  const loadBlockchainData = async () => {
    try {
      const contract = await getContract();
      
      // Fetch Developers
      const devs = await contract.getDevelopers();
      setDevelopers(devs);

      // Fetch Vulnerabilities
      const count = await contract.getVulnerabilityCount();
      const vulns = [];
      for (let i = 1; i <= count; i++) {
        const v = await contract.getVulnerability(i);
        // Status 0 = Open
        if (Number(v.status) === 0) {
          vulns.push({
            id: Number(v.id),
            title: v.title,
            severity: v.severity,
            researcher: v.researcher
          });
        }
      }
      setOpenVulns(vulns);
    } catch (error) {
      console.error("Error loading data:", error);
    }
  };

  useEffect(() => {
    loadBlockchainData();
  }, [status]); // Reload when a transaction completes

  const handleAssign = async (vulnId) => {
    if (!selectedDev) return alert("Please select a developer first!");
    try {
      setStatus(`Assigning Vuln #${vulnId}...`);
      const contract = await getContract();
      const tx = await contract.assignVulnerability(vulnId, selectedDev);
      await tx.wait();
      setStatus(`✅ Vuln #${vulnId} assigned successfully!`);
      setAssigningVulnId(null);
      setSelectedDev('');
    } catch (error) {
      setStatus("❌ Error: " + (error.reason || error.message));
    }
  };

  const revokeAttestation = async () => {
    try {
      setStatus(`Revoking attestation for Patch #${patchId}...`);
      const contract = await getContract();
      const tx = await contract.revokeAttestation(patchId);
      await tx.wait();
      setStatus("✅ Attestation Revoked!");
    } catch (error) {
      setStatus("❌ Error: " + (error.reason || error.message));
    }
  };

  return (
    <div style={{ border: '1px solid #0f3460', padding: '20px', marginTop: '20px', backgroundColor: '#16213e' }}>
      <h2>Admin Dashboard</h2>
      
      {/* NEW: TABLE OF OPEN VULNERABILITIES */}
      <h3>Action Required: Unassigned Vulnerabilities</h3>
      {openVulns.length === 0 ? <p>No open vulnerabilities.</p> : (
        <table style={{ width: '100%', textAlign: 'left', marginBottom: '20px', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #0f3460' }}>
              <th>ID</th>
              <th>Title</th>
              <th>Severity</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {openVulns.map(v => (
              <tr key={v.id} style={{ borderBottom: '1px solid #1a1a2e' }}>
                <td>{v.id}</td>
                <td>{v.title}</td>
                <td>{v.severity}</td>
                <td>
                  {assigningVulnId === v.id ? (
                    <div style={{ display: 'flex', gap: '5px' }}>
                      <select value={selectedDev} onChange={e => setSelectedDev(e.target.value)}>
                        <option value="">-- Select Developer --</option>
                        {developers.map((dev, idx) => (
                          <option key={idx} value={dev}>{dev}</option>
                        ))}
                      </select>
                      <button onClick={() => handleAssign(v.id)}>Save</button>
                      <button onClick={() => setAssigningVulnId(null)} style={{ backgroundColor: 'grey' }}>Cancel</button>
                    </div>
                  ) : (
                    <button onClick={() => setAssigningVulnId(v.id)}>Assign</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <hr style={{ margin: '20px 0', borderColor: '#0f3460' }} />

      {/* KEEP ROLE MANAGEMENT FOR REVOCATION */}
      <h3>Manage Wallet Roles</h3>
      <input type="text" placeholder="Wallet Address (0x...)" value={address} onChange={e => setAddress(e.target.value)} style={{ width: '100%', maxWidth: '400px', marginBottom: '10px' }} />
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button onClick={() => { setAddress(address); /* grant role logic here if needed */ }}>Grant Role (Optional)</button>
        <button style={{ backgroundColor: '#dc2626' }}>Revoke Hacked Wallet (Optional)</button>
      </div>

      <hr style={{ margin: '20px 0', borderColor: '#0f3460' }} />

      {/* REVOKE ATTESTATION */}
      <h3>Revoke Patch Attestation</h3>
      <div style={{ display: 'flex', gap: '10px' }}>
        <input type="number" placeholder="Patch ID" value={patchId} onChange={e => setPatchId(e.target.value)} style={{ width: '150px' }} />
        <button onClick={revokeAttestation} style={{ backgroundColor: '#dc2626' }}>Revoke Attestation</button>
      </div>
      
      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#fbbf24' }}>{status}</p>}
    </div>
  );
}
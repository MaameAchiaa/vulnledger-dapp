import { useState, useEffect } from 'react';
import { getContract } from './web3Utils';

export default function AdminDashboard() {
  const [openVulns, setOpenVulns] = useState([]);
  const [developers, setDevelopers] = useState([]);
  
  const [address, setAddress] = useState('');
  const [patchId, setPatchId] = useState('');
  const [status, setStatus] = useState('');
  
  const [assigningVulnId, setAssigningVulnId] = useState(null);
  const [selectedDev, setSelectedDev] = useState('');

  const loadBlockchainData = async () => {
    try {
      const contract = await getContract();
      const devs = await contract.getDevelopers();
      setDevelopers(devs);

      const count = await contract.getVulnerabilityCount();
      const vulns = [];
      for (let i = 1; i <= count; i++) {
        const v = await contract.getVulnerability(i);
        if (Number(v.status) === 0) { // Open
          vulns.push({ id: Number(v.id), title: v.title, severity: v.severity, researcher: v.researcher });
        }
      }
      setOpenVulns(vulns);
    } catch (error) {
      console.error("Error loading data:", error);
    }
  };

  useEffect(() => {
    loadBlockchainData();
  }, [status]); 

  // --- GRANT ROLES ---
  const grantRole = async (roleType) => {
    if (!address) return alert("Enter a wallet address first");
    try {
      setStatus(`Granting ${roleType} role...`);
      const contract = await getContract();
      let tx;
      if (roleType === 'Developer') tx = await contract.grantDeveloper(address);
      if (roleType === 'Verifier') tx = await contract.grantVerifier(address);
      if (roleType === 'Researcher') tx = await contract.grantResearcher(address);
      await tx.wait();
      setStatus(`✅ ${roleType} role granted to ${address}`);
      setAddress('');
    } catch (error) { setStatus("❌ Error: " + (error.reason || error.message)); }
  };

  // --- REVOKE ROLES (HACKED) ---
  const revokeWalletRole = async (roleType) => {
    if (!address) return alert("Enter a wallet address first");
    try {
      setStatus(`Revoking ${roleType} role...`);
      const contract = await getContract();
      let tx;
      if (roleType === 'Developer') tx = await contract.revokeRole(await contract.DEVELOPER_ROLE(), address);
      if (roleType === 'Verifier') tx = await contract.revokeRole(await contract.VERIFIER_ROLE(), address);
      if (roleType === 'Researcher') tx = await contract.revokeRole(await contract.RESEARCHER_ROLE(), address);
      await tx.wait();
      setStatus(`✅ ${roleType} role revoked from ${address}`);
      setAddress('');
    } catch (error) { setStatus("❌ Error: " + (error.reason || error.message)); }
  };

  // --- ASSIGN VULNERABILITY ---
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

  // --- REVOKE ATTESTATION ---
  const revokeAttestation = async () => {
    try {
      setStatus(`Revoking attestation for Patch #${patchId}...`);
      const contract = await getContract();
      const tx = await contract.revokeAttestation(patchId);
      await tx.wait();
      setStatus("✅ Attestation Revoked!");
    } catch (error) { setStatus("❌ Error: " + (error.reason || error.message)); }
  };

  return (
    <div style={{ border: '1px solid #334155', padding: '20px', marginTop: '20px', backgroundColor: '#1e293b' }}>
      <h2>Admin Dashboard</h2>
      
      {/* TABLE OF OPEN VULNERABILITIES */}
      <h3>Action Required: Unassigned Vulnerabilities</h3>
      {openVulns.length === 0 ? <p>No open vulnerabilities.</p> : (
        <table style={{ width: '100%', textAlign: 'left', marginBottom: '20px', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #334155' }}>
              <th>ID</th><th>Title</th><th>Severity</th><th>Action</th>
            </tr>
          </thead>
          <tbody>
            {openVulns.map(v => (
              <tr key={v.id} style={{ borderBottom: '1px solid #0f172a' }}>
                <td>{v.id}</td><td>{v.title}</td><td>{v.severity}</td>
                <td>
                  {assigningVulnId === v.id ? (
                    <div style={{ display: 'flex', gap: '5px' }}>
                      <select value={selectedDev} onChange={e => setSelectedDev(e.target.value)} style={{ padding: '5px' }}>
                        <option value="">-- Select Developer --</option>
                        {developers
                          // Hide the Admin's own wallet (which is 0xc43f...) from the list
                          .filter(dev => dev.toLowerCase() !== "0xc43f2b37b87fc0e68358e663a696505d71c8fe59") 
                          .map((dev, idx) => (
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

      <hr style={{ margin: '20px 0', borderColor: '#334155' }} />

      {/* ROLE MANAGEMENT */}
      <h3>Manage Wallet Roles</h3>
      <input type="text" placeholder="Wallet Address (0x...)" value={address} onChange={e => setAddress(e.target.value)} style={{ width: '100%', maxWidth: '400px', marginBottom: '15px' }} />
      
      <div style={{ marginBottom: '15px' }}>
        <strong>Grant Role:</strong>
        <div style={{ display: 'flex', gap: '10px', marginTop: '5px' }}>
          <button onClick={() => grantRole('Researcher')}>Grant Researcher</button>
          <button onClick={() => grantRole('Developer')}>Grant Developer</button>
          <button onClick={() => grantRole('Verifier')}>Grant Verifier</button>
        </div>
      </div>

      <div>
        <strong>Revoke Hacked Wallet:</strong>
        <div style={{ display: 'flex', gap: '10px', marginTop: '5px' }}>
         
          <button onClick={() => revokeWalletRole('Researcher')} style={{ backgroundColor: '#be123c' }}>Revoke Researcher</button>
          <button onClick={() => revokeWalletRole('Developer')} style={{ backgroundColor: '#be123c' }}>Revoke Developer</button>
          <button onClick={() => revokeWalletRole('Verifier')} style={{ backgroundColor: '#be123c' }}>Revoke Verifier</button>
        </div>
      </div>

      <hr style={{ margin: '20px 0', borderColor: '#334155' }} />

      {/* REVOKE ATTESTATION */}
      <h3>Revoke Patch Attestation</h3>
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        <input 
          type="number" 
          placeholder="Patch ID" 
          value={patchId} 
          onChange={e => setPatchId(e.target.value)} 
          style={{ width: '150px', margin: 0 }} // Removed default margin
        />
        <button 
          onClick={revokeAttestation} 
          style={{ backgroundColor: '#be123c', padding: '8px 16px', marginTop: 0, fontSize: '14px' }} // Forced small size
        >
          Revoke Attestation
        </button>
      </div>
      
      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#fbbf24' }}>{status}</p>}
    </div>
  );
}
import { useState } from 'react';
import { getContract } from './web3Utils';

export default function AdminDashboard() {
  const [address, setAddress] = useState('');
  const [patchId, setPatchId] = useState('');
  const [vulnIdToAssign, setVulnIdToAssign] = useState('');
  const [devAddress, setDevAddress] = useState('');
  const [status, setStatus] = useState('');

  // --- GRANT ROLES ---
  const grantRole = async (roleType) => {
    try {
      setStatus(`Granting ${roleType} role to ${address}...`);
      const contract = await getContract();
      let tx;
      if (roleType === 'Developer') tx = await contract.grantDeveloper(address);
      if (roleType === 'Verifier') tx = await contract.grantVerifier(address);
      if (roleType === 'Researcher') tx = await contract.grantResearcher(address);
      await tx.wait();
      setStatus(`✅ ${roleType} role granted!`);
    } catch (error) { setStatus("❌ Error: " + (error.reason || error.message)); }
  };

  // --- REVOKE ROLES (HACKED WALLETS) ---
  const revokeWalletRole = async (roleType) => {
    try {
      setStatus(`Revoking ${roleType} role from ${address}...`);
      const contract = await getContract();
      let tx;
      if (roleType === 'Developer') tx = await contract.revokeRole(await contract.DEVELOPER_ROLE(), address);
      if (roleType === 'Verifier') tx = await contract.revokeRole(await contract.VERIFIER_ROLE(), address);
      if (roleType === 'Researcher') tx = await contract.revokeRole(await contract.RESEARCHER_ROLE(), address);
      await tx.wait();
      setStatus(`✅ ${roleType} role revoked! Hacked wallet is now locked out.`);
    } catch (error) { setStatus("❌ Error: " + (error.reason || error.message)); }
  };

  // --- ASSIGN VULNERABILITY ---
  const assignVuln = async () => {
    try {
      setStatus(`Assigning Vuln #${vulnIdToAssign}...`);
      const contract = await getContract();
      const tx = await contract.assignVulnerability(vulnIdToAssign, devAddress);
      await tx.wait();
      setStatus("✅ Vulnerability Assigned!");
    } catch (error) { setStatus("❌ Error: " + (error.reason || error.message)); }
  };

  // --- REVOKE ATTESTATION ---
  const revokeAttestation = async () => {
    try {
      setStatus(`Revoking attestation for Patch #${patchId}...`);
      const contract = await getContract();
      const tx = await contract.revokeAttestation(patchId);
      await tx.wait();
      setStatus("✅ Attestation Revoked! Go to Verifier tab and fetch patch to see status.");
    } catch (error) { setStatus("❌ Error: " + (error.reason || error.message)); }
  };

  return (
    <div style={{ border: '1px solid #0f3460', padding: '20px', marginTop: '20px', backgroundColor: '#16213e' }}>
      <h2>Admin Dashboard</h2>
      
      {/* ROLE MANAGEMENT */}
      <h3>Manage Wallet Roles</h3>
      <input type="text" placeholder="Wallet Address (0x...)" value={address} onChange={e => setAddress(e.target.value)} style={{ width: '100%', maxWidth: '400px', marginBottom: '10px' }} />
      
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button onClick={() => grantRole('Researcher')}>Grant Researcher</button>
        <button onClick={() => grantRole('Developer')}>Grant Developer</button>
        <button onClick={() => grantRole('Verifier')}>Grant Verifier</button>
      </div>

      <div style={{ display: 'flex', gap: '10px', marginTop: '10px', flexWrap: 'wrap' }}>
        <button onClick={() => revokeWalletRole('Researcher')} style={{ backgroundColor: '#dc2626' }}>Revoke Researcher (Hacked)</button>
        <button onClick={() => revokeWalletRole('Developer')} style={{ backgroundColor: '#dc2626' }}>Revoke Developer (Hacked)</button>
        <button onClick={() => revokeWalletRole('Verifier')} style={{ backgroundColor: '#dc2626' }}>Revoke Verifier (Hacked)</button>
      </div>

      <hr style={{ margin: '20px 0', borderColor: '#0f3460' }} />

      {/* ASSIGN VULN */}
      <h3>Assign Vulnerability</h3>
      <div style={{ display: 'flex', gap: '10px' }}>
        <input type="number" placeholder="Vuln ID" value={vulnIdToAssign} onChange={e => setVulnIdToAssign(e.target.value)} style={{ width: '100px' }} />
        <input type="text" placeholder="Developer Wallet (0x...)" value={devAddress} onChange={e => setDevAddress(e.target.value)} style={{ flex: 1 }} />
        <button onClick={assignVuln}>Assign</button>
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
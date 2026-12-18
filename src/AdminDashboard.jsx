import { useState, useEffect } from 'react';
import { getContract } from './web3Utils';

const ROLE_NAMES = ['Researcher', 'Developer', 'Verifier'];
const PATCH_STATUS = ['Indeterminate', 'Compliant', 'Non-Compliant', 'Revoked'];

const shortAddr = (a) => (a ? `${a.slice(0, 6)}...${a.slice(-4)}` : '');

export default function AdminDashboard() {
  const [openVulns, setOpenVulns] = useState([]);
  const [users, setUsers] = useState([]); // { address, roles: [] }
  const [patches, setPatches] = useState([]);

  const [address, setAddress] = useState('');
  const [selectedUser, setSelectedUser] = useState('');
  const [selectedRole, setSelectedRole] = useState('Developer');
  const [roleRevokeReason, setRoleRevokeReason] = useState('');
  const [selectedPatchId, setSelectedPatchId] = useState('');
  const [revokeReason, setRevokeReason] = useState('');
  const [status, setStatus] = useState('');

  const [assigningVulnId, setAssigningVulnId] = useState(null);
  const [selectedDev, setSelectedDev] = useState('');

  const roleHash = async (contract, roleName) => {
    if (roleName === 'Researcher') return await contract.RESEARCHER_ROLE();
    if (roleName === 'Developer') return await contract.DEVELOPER_ROLE();
    if (roleName === 'Verifier') return await contract.VERIFIER_ROLE();
    throw new Error('Unknown role');
  };

  const loadBlockchainData = async () => {
    try {
      const contract = await getContract();

      const [adminRole, researcherRole, developerRole, verifierRole] = await Promise.all([
        contract.ADMIN_ROLE(),
        contract.RESEARCHER_ROLE(),
        contract.DEVELOPER_ROLE(),
        contract.VERIFIER_ROLE(),
      ]);

      // Load all users + active roles
      const userAddresses = await contract.getUsers();
      const userRows = [];
      for (const u of userAddresses) {
        const roles = [];
        if (await contract.hasRole(adminRole, u)) roles.push('Admin');
        if (await contract.hasRole(researcherRole, u)) roles.push('Researcher');
        if (await contract.hasRole(developerRole, u)) roles.push('Developer');
        if (await contract.hasRole(verifierRole, u)) roles.push('Verifier');
        userRows.push({ address: u, roles });
      }
      setUsers(userRows);

      // Load open vulnerabilities
      const count = await contract.getVulnerabilityCount();
      const vulns = [];
      for (let i = 1; i <= count; i++) {
        const v = await contract.getVulnerability(i);
        if (Number(v.status) === 0) {
          vulns.push({
            id: Number(v.id),
            title: v.title,
            severity: v.severity,
            researcher: v.researcher,
          });
        }
      }
      setOpenVulns(vulns);

      // Load non-revoked patch attestations
      const patchCount = await contract.getPatchCount();
      const patchRows = [];
      for (let i = 1; i <= patchCount; i++) {
        const p = await contract.getPatch(i);
        if (Number(p.status) !== 3) {
          patchRows.push({
            id: Number(p.id),
            vulnerabilityId: Number(p.vulnerabilityId),
            submittedBy: p.submittedBy,
            status: PATCH_STATUS[Number(p.status)] || 'Unknown',
            policyVersion: p.policyVersion,
          });
        }
      }
      setPatches(patchRows);
    } catch (error) {
      console.error('Error loading data:', error);
      setStatus('❌ Error loading data: ' + (error.reason || error.message));
    }
  };

  useEffect(() => {
    loadBlockchainData();
  }, []);

  // --- GRANT ROLES ---
  const grantRole = async (roleType) => {
    if (!address) return alert('Enter a wallet address first');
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
      await loadBlockchainData();
    } catch (error) {
      setStatus('❌ Error: ' + (error.reason || error.message));
    }
  };

  // --- REVOKE USER ROLE VIA DROPDOWN ---
  const revokeSelectedUserRole = async () => {
    if (!selectedUser) return alert('Select a user first');
    if (!selectedRole) return alert('Select a role to revoke');
    if (!roleRevokeReason.trim()) return alert('Please provide a reason for revocation (required for transparency)');
    try {
      setStatus(`Revoking ${selectedRole} role from ${shortAddr(selectedUser)}...`);
      const contract = await getContract();
      const hash = await roleHash(contract, selectedRole);
      const tx = await contract.revokeRole(hash, selectedUser, roleRevokeReason.trim());
      await tx.wait();
      setStatus(`✅ ${selectedRole} role revoked from ${selectedUser}. Reason: ${roleRevokeReason.trim()}`);
      setSelectedUser('');
      setRoleRevokeReason('');
      await loadBlockchainData();
    } catch (error) {
      setStatus('❌ Error: ' + (error.reason || error.message));
    }
  };

  // --- ASSIGN VULNERABILITY ---
  const handleAssign = async (vulnId) => {
    if (!selectedDev) return alert('Please select a developer first!');
    try {
      setStatus(`Assigning Vuln #${vulnId}...`);
      const contract = await getContract();
      const tx = await contract.assignVulnerability(vulnId, selectedDev);
      await tx.wait();
      setStatus(`✅ Vuln #${vulnId} assigned successfully!`);
      setAssigningVulnId(null);
      setSelectedDev('');
      await loadBlockchainData();
    } catch (error) {
      setStatus('❌ Error: ' + (error.reason || error.message));
    }
  };

  // --- REVOKE ATTESTATION VIA DROPDOWN ---
  const revokeSelectedAttestation = async () => {
    if (!selectedPatchId) return alert('Select an attestation/patch first');
    if (!revokeReason.trim()) return alert('Please provide a reason for revocation (required for transparency)');
    try {
      setStatus(`Revoking attestation for Patch #${selectedPatchId}...`);
      const contract = await getContract();
      const tx = await contract.revokeAttestation(selectedPatchId, revokeReason.trim());
      await tx.wait();
      setStatus(`✅ Attestation for Patch #${selectedPatchId} revoked. Reason: ${revokeReason.trim()}`);
      setSelectedPatchId('');
      setRevokeReason('');
      await loadBlockchainData();
    } catch (error) {
      setStatus('❌ Error: ' + (error.reason || error.message));
    }
  };

  const activeDevelopers = users.filter((u) => u.roles.includes('Developer'));
  const revocableUsers = users.filter((u) => !u.roles.includes('Admin'));

  return (
    <div style={{ border: '1px solid #cbd5e1', padding: '20px', marginTop: '20px', backgroundColor: '#ffffff', borderRadius: '12px' }}>
      <h2>Admin Dashboard</h2>

      {/* TABLE OF OPEN VULNERABILITIES */}
      <h3>Action Required: Unassigned Vulnerabilities</h3>
      {openVulns.length === 0 ? (
        <p>No open vulnerabilities.</p>
      ) : (
        <table style={{ width: '100%', textAlign: 'left', marginBottom: '20px', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #cbd5e1' }}>
              <th>ID</th><th>Title</th><th>Severity</th><th>Action</th>
            </tr>
          </thead>
          <tbody>
            {openVulns.map((v) => (
              <tr key={v.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td>{v.id}</td>
                <td>{v.title}</td>
                <td>{v.severity}</td>
                <td>
                  {assigningVulnId === v.id ? (
                    <div style={{ display: 'flex', gap: '5px' }}>
                      <select value={selectedDev} onChange={(e) => setSelectedDev(e.target.value)} style={{ padding: '5px' }}>
                        <option value="">-- Select Developer --</option>
                        {activeDevelopers.map((u, idx) => (
                          <option key={idx} value={u.address}>
                            {shortAddr(u.address)} ({u.address})
                          </option>
                        ))}
                      </select>
                      <button onClick={() => handleAssign(v.id)}>Save</button>
                      <button onClick={() => setAssigningVulnId(null)} style={{ backgroundColor: '#e2e8f0', color: '#0f172a' }}>Cancel</button>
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

      <hr style={{ margin: '20px 0', borderColor: '#cbd5e1' }} />

      {/* GRANT ROLES */}
      <h3>Grant Role (New Wallet)</h3>
      <input
        type="text"
        placeholder="Wallet Address (0x...)"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        style={{ width: '100%', maxWidth: '400px', marginBottom: '15px' }}
      />
      <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
        <button onClick={() => grantRole('Researcher')}>Grant Researcher</button>
        <button onClick={() => grantRole('Developer')}>Grant Developer</button>
        <button onClick={() => grantRole('Verifier')}>Grant Verifier</button>
      </div>

      <hr style={{ margin: '20px 0', borderColor: '#cbd5e1' }} />

      {/* REVOKE USER ROLE VIA DROPDOWN */}
      <h3>Revoke User Role (Hacked / Offboarding)</h3>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          value={selectedUser}
          onChange={(e) => setSelectedUser(e.target.value)}
          style={{ padding: '8px', minWidth: '360px' }}
        >
          <option value="">-- Select User --</option>
          {revocableUsers.map((u, idx) => (
            <option key={idx} value={u.address}>
              {u.address} ({u.roles.join(', ') || 'No active role'})
            </option>
          ))}
        </select>

        <select
          value={selectedRole}
          onChange={(e) => setSelectedRole(e.target.value)}
          style={{ padding: '8px' }}
        >
          {ROLE_NAMES.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
      </div>
      <input
        type="text"
        placeholder="Reason for revocation (required for transparency)"
        value={roleRevokeReason}
        onChange={(e) => setRoleRevokeReason(e.target.value)}
        style={{ marginTop: '10px', maxWidth: '500px' }}
      />
      <button
        onClick={revokeSelectedUserRole}
        style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', marginTop: '5px' }}
      >
        Revoke Role
      </button>

      <hr style={{ margin: '20px 0', borderColor: '#cbd5e1' }} />

      {/* REVOKE ATTESTATION VIA DROPDOWN */}
      <h3>Revoke Patch Attestation</h3>
      {patches.length === 0 ? (
        <p>No attestations available to revoke.</p>
      ) : (
        <>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              value={selectedPatchId}
              onChange={(e) => setSelectedPatchId(e.target.value)}
              style={{ padding: '8px', minWidth: '420px' }}
            >
              <option value="">-- Select Attestation --</option>
              {patches.map((p) => (
                <option key={p.id} value={p.id}>
                  Patch #{p.id} — Vuln #{p.vulnerabilityId} — {p.status} — {shortAddr(p.submittedBy)}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            placeholder="Reason for revocation (required for transparency)"
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            style={{ marginTop: '10px', maxWidth: '500px' }}
          />
          <button
            onClick={revokeSelectedAttestation}
            style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', marginTop: '5px' }}
          >
            Revoke Attestation
          </button>
        </>
      )}

      {status && <p style={{ marginTop: '15px', fontWeight: 'bold', color: '#b45309' }}>{status}</p>}
    </div>
  );
}
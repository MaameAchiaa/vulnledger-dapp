import { useState, useEffect } from 'react';
import { getContract } from './web3Utils';

export default function TrackDisclosure({ account }) {
  const [myReports, setMyReports] = useState([]);

  const loadReports = async () => {
    try {
      const contract = await getContract();
      const count = await contract.getVulnerabilityCount();
      const list = [];

      for (let i = 1; i <= count; i++) {
        const v = await contract.getVulnerability(i);
        if (v.researcher.toLowerCase() === account.toLowerCase()) {
          const statuses = ["Open", "Assigned to Developer", "Patch Submitted", "Verified ✅", "Closed/Revoked", "Disputed ❌"];
          list.push({
            id: Number(v.id),
            title: v.title,
            status: statuses[Number(v.status)]
          });
        }
      }
      setMyReports(list);
    } catch (error) {
      console.error(error);
    }
  };

  useEffect(() => {
    if (account) loadReports();
  }, [account]);

  return (
    <div style={{ border: '1px solid #cbd5e1', padding: '20px', marginTop: '20px', backgroundColor: '#ffffff', borderRadius: '12px' }}>
      <h2>My Disclosures (Researcher)</h2>
      {myReports.length === 0 ? <p style={{ color: '#64748b' }}>You haven't submitted any vulnerabilities yet.</p> : (
        <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #cbd5e1', color: '#475569' }}>
              <th style={{ paddingBottom: '10px' }}>ID</th><th style={{ paddingBottom: '10px' }}>Title</th><th style={{ paddingBottom: '10px' }}>Current Status</th>
            </tr>
          </thead>
          <tbody>
            {myReports.map(r => (
              <tr key={r.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '10px 0' }}>{r.id}</td>
                <td style={{ padding: '10px 0' }}>{r.title}</td>
                <td style={{ padding: '10px 0', color: r.status.includes('✅') ? '#15803d' : '#b45309', fontWeight: 'bold' }}>
                  {r.status}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
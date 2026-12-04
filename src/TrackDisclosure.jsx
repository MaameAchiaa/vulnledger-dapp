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
          // Translate status numbers to text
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
    <div style={{ border: '1px solid #0f3460', padding: '20px', marginTop: '20px', backgroundColor: '#16213e' }}>
      <h2>My Disclosures (Researcher)</h2>
      {myReports.length === 0 ? <p>You haven't submitted any vulnerabilities yet.</p> : (
        <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #0f3460' }}>
              <th>ID</th><th>Title</th><th>Current Status</th>
            </tr>
          </thead>
          <tbody>
            {myReports.map(r => (
              <tr key={r.id} style={{ borderBottom: '1px solid #1a1a2e' }}>
                <td>{r.id}</td>
                <td>{r.title}</td>
                <td style={{ color: r.status.includes('✅') ? '#4ade80' : '#fbbf24', fontWeight: 'bold' }}>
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
import { useState, useEffect } from 'react';
import { connectWallet, getContract } from './web3Utils';
import SubmitDisclosure from './SubmitDisclosure';
import SubmitPatch from './SubmitPatch';
import VerifyPatch from './VerifyPatch';
import AdminDashboard from './AdminDashboard';
import TrackDisclosure from './TrackDisclosure';
import './App.css';


function App() {
  const [account, setAccount] = useState('');
  const [role, setRole] = useState('None');

  useEffect(() => {
    if (window.ethereum) {
      window.ethereum.on('accountsChanged', (accounts) => {
        if (accounts.length > 0) {
          setAccount(accounts[0]);
          checkUserRole(accounts[0]);
        } else {
          setAccount('');
          setRole('None');
        }
      });
    }
  }, []);

  const handleConnect = async () => {
    const walletAddress = await connectWallet();
    if (walletAddress) {
      setAccount(walletAddress);
      checkUserRole(walletAddress);
    }
  };

  const checkUserRole = async (address) => {
    try {
      const contract = await getContract();
      const isAdmin = await contract.hasRole(await contract.ADMIN_ROLE(), address);
      if (isAdmin) { setRole('Admin'); return; }
      
      const isDev = await contract.hasRole(await contract.DEVELOPER_ROLE(), address);
      if (isDev) { setRole('Developer'); return; }
      
      const isVerifier = await contract.hasRole(await contract.VERIFIER_ROLE(), address);
      if (isVerifier) { setRole('Verifier'); return; }
      
      const isResearcher = await contract.hasRole(await contract.RESEARCHER_ROLE(), address);
      if (isResearcher) { setRole('Researcher'); return; }

      setRole('None');
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '800px', margin: '0 auto' }}>
      <h1>VulnLedger DApp</h1>
      
      {/* FIXED: Changed background to dark blue */}
      <div style={{ padding: '20px', backgroundColor: '#16213e', border: '1px solid #0f3460', borderRadius: '8px', marginBottom: '20px' }}>
        {!account ? (
          <button onClick={handleConnect} style={{ padding: '10px' }}>Connect MetaMask</button>
        ) : (
          <div>
            <p style={{ color: '#4ade80', fontWeight: 'bold' }}>✅ Connected: {account}</p>
            <p style={{ color: '#fbbf24', fontWeight: 'bold' }}><strong>Detected Role:</strong> {role}</p>
          </div>
        )}
      </div>

      {account && role === 'Admin' && <AdminDashboard />}
      {account && role === 'Researcher' && (
        <>
          <SubmitDisclosure account={account} />
          <TrackDisclosure account={account} />
        </>
      )}
      {account && role === 'Developer' && <SubmitPatch account={account} />}
      {account && role === 'Verifier' && <VerifyPatch />}
      
      {account && role === 'None' && (
        <p style={{ color: 'red', fontWeight: 'bold' }}>⚠️ No role assigned.</p>
      )}
    </div>
  );
}

export default App;
import { useState, useEffect } from 'react';
import { connectWallet, getContract, ensureEncryptionKeysRegistered } from './web3Utils';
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
      if (isAdmin) { setRole('Admin'); ensureEncryptionKeysRegistered(address).catch(console.warn); return; }
      const isDev = await contract.hasRole(await contract.DEVELOPER_ROLE(), address);
      if (isDev) { setRole('Developer'); ensureEncryptionKeysRegistered(address).catch(console.warn); return; }
      const isVerifier = await contract.hasRole(await contract.VERIFIER_ROLE(), address);
      if (isVerifier) { setRole('Verifier'); ensureEncryptionKeysRegistered(address).catch(console.warn); return; }
      const isResearcher = await contract.hasRole(await contract.RESEARCHER_ROLE(), address);
      if (isResearcher) { setRole('Researcher'); ensureEncryptionKeysRegistered(address).catch(console.warn); return; }
      setRole('None');
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <div className="app-container">
      <h1 style={{ textAlign: 'center', marginBottom: '30px', color: '#1d4ed8' }}>VulnLedger DApp</h1>

      <div className="wallet-box">
        {!account ? (
          <button className="connect-btn" onClick={handleConnect}>Connect MetaMask</button>
        ) : (
          <div>
            <p style={{ color: '#15803d', fontWeight: 'bold' }}>✅ Connected: {account}</p>
            <p style={{ color: '#b45309', fontWeight: 'bold' }}><strong>Detected Role:</strong> {role}</p>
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
      {account && role === 'Verifier' && <VerifyPatch account={account} />}

      {account && role === 'None' && (
        <p style={{ color: '#b91c1c', fontWeight: 'bold', textAlign: 'center' }}>⚠️ No role assigned.</p>
      )}
    </div>
  );
}

export default App;
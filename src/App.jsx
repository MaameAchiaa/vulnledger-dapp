import { useState } from 'react';
import { connectWallet } from './web3Utils';
import './App.css';

function App() {
  const [account, setAccount] = useState('');

  const handleConnect = async () => {
    const walletAddress = await connectWallet();
    if (walletAddress) {
      setAccount(walletAddress);
    }
  };

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '800px', margin: '0 auto' }}>
      <h1>VulnLedger DApp</h1>
      
      <div style={{ padding: '20px', backgroundColor: '#f0f8ff', borderRadius: '8px', marginBottom: '20px' }}>
        <h3>Wallet Connection</h3>
        {!account ? (
          <button onClick={handleConnect} style={{ padding: '10px 20px', cursor: 'pointer', backgroundColor: '#007bff', color: 'white', border: 'none', borderRadius: '5px' }}>
            Connect MetaMask
          </button>
        ) : (
          <p style={{ color: 'green', fontWeight: 'bold' }}>
            ✅ Connected: {account}
          </p>
        )}
      </div>

      {/* Phase 3 Testers can go below here... */}
    </div>
  );
}

export default App;
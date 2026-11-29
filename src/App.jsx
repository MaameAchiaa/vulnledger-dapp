import { useState } from 'react';
import { connectWallet } from './web3Utils';
import SubmitDisclosure from './SubmitDisclosure';
import './App.css';

function App() {
  const [account, setAccount] = useState('');

  const handleConnect = async () => {
    const walletAddress = await connectWallet();
    if (walletAddress) setAccount(walletAddress);
  };

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '800px', margin: '0 auto' }}>
      <h1>VulnLedger DApp</h1>
      
      <div style={{ padding: '20px', backgroundColor: '#f0f8ff', borderRadius: '8px' }}>
        {!account ? (
          <button onClick={handleConnect}>Connect MetaMask</button>
        ) : (
          <p style={{ color: 'green', fontWeight: 'bold' }}>✅ Connected: {account}</p>
        )}
      </div>

      {/* Render the form only if wallet is connected */}
      {account && <SubmitDisclosure account={account} />}
    </div>
  );
}

export default App;
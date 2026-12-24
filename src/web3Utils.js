import { ethers } from 'ethers';
import { VULNLEDGER_ABI, CONTRACT_ADDRESS } from './contractConfig';
import { generateUserKeyPair, saveKeyPair, loadKeyPair } from './cryptoUtils';

export const connectWallet = async () => {
  if (window.ethereum) {
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      return accounts[0];
    } catch (error) {
      console.error('User rejected connection', error);
      return null;
    }
  } else {
    alert('Please install MetaMask!');
    return null;
  }
};

export const getContract = async () => {
  if (!window.ethereum) throw new Error('MetaMask not installed');
  const provider = new ethers.BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  return new ethers.Contract(CONTRACT_ADDRESS, VULNLEDGER_ABI, signer);
};

// Register (or rotate) this wallet's ECDH public key on-chain — once per wallet
export const ensureEncryptionKeysRegistered = async (address) => {
  const contract = await getContract();
  const reg = await contract.getEncryptionPublicKey(address);

  let pair = loadKeyPair(address);
  if (!pair) {
    pair = await generateUserKeyPair();
    saveKeyPair(address, pair);
  }
  const pubStr = JSON.stringify(pair.publicJwk);
  if (reg !== pubStr) {
    const tx = await contract.setEncryptionPublicKey(pubStr);
    await tx.wait();
  }
};

// Fetch public keys of all active users holding any of the given roles
export const getRecipientPublicKeys = async (roleNames) => {
  const contract = await getContract();
  const users = await contract.getUsers();
  const hashes = {
    Admin: await contract.ADMIN_ROLE(),
    Researcher: await contract.RESEARCHER_ROLE(),
    Developer: await contract.DEVELOPER_ROLE(),
    Verifier: await contract.VERIFIER_ROLE()
  };
  const out = {};
  for (const u of users) {
    let ok = false;
    for (const r of roleNames) {
      if (await contract.hasRole(hashes[r], u)) { ok = true; break; }
    }
    if (!ok) continue;
    const pkStr = await contract.getEncryptionPublicKey(u);
    if (pkStr) {
      try { out[u.toLowerCase()] = JSON.parse(pkStr); } catch { /* skip bad */ }
    }
  }
  return out;
};
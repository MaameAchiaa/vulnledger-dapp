import { ethers } from 'ethers';
import { VULNLEDGER_ABI, CONTRACT_ADDRESS } from './contractConfig';

// 1. Connect to MetaMask
export const connectWallet = async () => {
  if (window.ethereum) {
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      return accounts[0]; // Returns the connected wallet address
    } catch (error) {
      console.error("User rejected connection", error);
      return null;
    }
  } else {
    alert("Please install MetaMask!");
    return null;
  }
};

// 2. Get the Smart Contract Instance for reading data
export const getContract = async () => {
  if (!window.ethereum) throw new Error("MetaMask not installed");
  
  const provider = new ethers.BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  return new ethers.Contract(CONTRACT_ADDRESS, VULNLEDGER_ABI, signer);
};
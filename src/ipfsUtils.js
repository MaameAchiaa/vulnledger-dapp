import axios from 'axios';

export const uploadToIPFS = async (file) => {
  try {
    const formData = new FormData();
    formData.append('file', file);

    const res = await axios.post("https://api.pinata.cloud/pinning/pinFileToIPFS", formData, {
      maxBodyLength: "Infinity",
      headers: {
        'Content-Type': `multipart/form-data; boundary=${formData._boundary}`,
        'Authorization': `Bearer ${import.meta.env.VITE_PINATA_JWT}`
      }
    });
    
    // This is the CID (the hash of the file on IPFS)
    return res.data.IpfsHash; 
  } catch (error) {
    console.error("IPFS Upload Error:", error);
    throw error;
  }
};
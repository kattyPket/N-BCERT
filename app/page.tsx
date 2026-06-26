'use client';

import { useState } from 'react';
import { ethers } from 'ethers';
import { createClient } from '@supabase/supabase-js';

declare global {
  interface Window {
    ethereum?: any;
  }
}

// 1. ตั้งค่า Supabase Client
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabase = createClient(supabaseUrl, supabaseKey);

// 2. ตั้งค่า Smart Contract
const CONTRACT_ADDRESS = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS!;
const CONTRACT_ABI = [
  "function safeMint(address _student, string memory _uri) external returns (uint256)",
  "event CertificateMinted(address indexed student, uint256 indexed tokenId, string tokenURI)",
  // ⭐️ เติมบรรทัดนี้เข้ามา เพื่อให้หน้าเว็บรู้จัก Event Transfer ที่เราเพิ่งเพิ่มในบล็อกเชน
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)" 
];

export default function Home() {
  const [studentName, setStudentName] = useState('');
  const [faculty, setFaculty] = useState('');
  const [walletAddress, setWalletAddress] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error' | 'info' | '', message: string }>({ type: '', message: '' });

  const handleMint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName || !faculty || !walletAddress || !file) {
      alert('กรุณากรอกข้อมูลให้ครบถ้วน');
      return;
    }

    setLoading(true);
    setStatus({ type: 'info', message: 'กำลังอัปโหลดไฟล์ไปที่ IPFS (Pinata)...' });

    try {
      // --- STEP 1: อัปโหลดรูปภาพและสร้าง Metadata ผ่าน API หลังบ้าน ---
      const formData = new FormData();
      formData.append('file', file);
      formData.append('studentName', studentName);
      formData.append('faculty', faculty);

      const uploadRes = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      const uploadData = await uploadRes.json();
      if (!uploadData.success) throw new Error(uploadData.error || 'อัปโหลด IPFS ล้มเหลว');
      
      const metadataURI = uploadData.metadataURI;

      // --- STEP 2: เชื่อมต่อ MetaMask และมินต์ NFT ลงบล็อกเชน ---
      if (!window.ethereum) {
        throw new Error('ไม่พบกระเป๋า MetaMask กรุณาติดตั้งส่วนขยายก่อน');
      }

      setStatus({ type: 'info', message: 'กรุณากดยืนยันธุรกรรมใน MetaMask...' });
      
      const provider = new ethers.BrowserProvider(window.ethereum as any);
      const signer = await provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);

      // สั่งมินต์เหรียญบนบล็อกเชน
      const tx = await contract.safeMint(walletAddress, metadataURI);
      
      setStatus({ type: 'info', message: 'กำลังบันทึกลงบล็อกเชน (รอประมาณ 10-15 วินาที)...' });
      const receipt = await tx.wait(); // รอจนบล็อกเชนยืนยันธุรกรรมสำเร็จ

      // ⭐️ STEP 2.5: ดักจับ Log ทั้งหมดออกมาโชว์ให้เห็น
      let mintedTokenId: number | null = null;
      console.log("Receipt logs:", receipt.logs); // ดูว่าบล็อกเชนส่งอะไรกลับมาบ้าง

for (const log of receipt.logs) {
  try {
    const parsedLog = contract.interface.parseLog(log);
    console.log("Parsed Log Name:", parsedLog?.name); // ดูว่าชื่อ Event ที่อ่านได้คืออะไรกันแน่

    if (parsedLog && (parsedLog.name === 'CertificateMinted' || parsedLog.name === 'Transfer')) {
      mintedTokenId = Number(parsedLog.args.tokenId);
      break;
    }
  } catch (err) {
    // ข้าม
  }
}

      // --- STEP 3: บันทึกข้อมูลลงฐานข้อมูล Supabase ---
      setStatus({ type: 'info', message: 'กำลังบันทึกข้อมูลลงฐานข้อมูล...' });
      
      const { error: dbError } = await supabase
        .from('certificates')
        .insert([
          {
            student_name: studentName,
            faculty: faculty,
            wallet_address: walletAddress,
            ipfs_cid: metadataURI,
            token_id: mintedTokenId, // ⭐️ ส่งเลขที่แกะได้ไปบันทึก (จะไม่เป็น NULL แล้ว!)
            status: 'success'
          }
        ]);

      if (dbError) throw dbError;

      // บันทึกสำเร็จทั้งหมด
      setStatus({ 
        type: 'success', 
        message: `🎉 ออกใบรับรองสำเร็จ! บันทึกข้อมูลลงระบบเรียบร้อยแล้ว (Token ID: ${mintedTokenId ?? 'รอยืนยัน'})` 
      });
      
      // ล้างฟอร์ม
      setStudentName('');
      setFaculty('');
      setWalletAddress('');
      setFile(null);

    } catch (error: any) {
      console.error(error);
      setStatus({ type: 'error', message: error.message || 'เกิดข้อผิดพลาดไม่ทราบสาเหตุ' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-100 py-12 px-4 flex flex-col items-center justify-center">
      <div className="max-w-xl w-full bg-white rounded-2xl shadow-xl overflow-hidden">
        {/* หัวข้อระบบ */}
        <div className="bg-blue-600 p-6 text-center text-white">
          <h1 className="text-2xl font-bold">ระบบออกใบรับรอง B-Certs</h1>
          <p className="text-sm text-blue-100 mt-1">อัปโหลดไฟล์ ฝังบล็อกเชน และบันทึกลงฐานข้อมูลในคลิกเดียว</p>
        </div>

        {/* ฟอร์มกรอกข้อมูล */}
        <form onSubmit={handleMint} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">ชื่อนักศึกษา</label>
            <input
              type="text"
              required
              placeholder="เช่น นายสมชาย ใจดี"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">คณะ / สาขาวิชา</label>
            <input
              type="text"
              required
              placeholder="เช่น วิทยาศาสตร์คอมพิวเตอร์"
              value={faculty}
              onChange={(e) => setFaculty(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">กระเป๋า MetaMask ของนักศึกษา (Wallet Address)</label>
            <input
              type="text"
              required
              placeholder="0x..."
              value={walletAddress}
              onChange={(e) => setWalletAddress(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm"
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">ไฟล์รูปภาพใบรับรอง</label>
            <input
              type="file"
              accept="image/*"
              required
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none bg-gray-50 text-sm"
              disabled={loading}
            />
          </div>

          {/* กล่องแสดงสถานะระบบ */}
          {status.message && (
            <div className={`p-4 rounded-lg text-sm font-medium ${
              status.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' :
              status.type === 'error' ? 'bg-red-50 text-red-700 border border-red-200' :
              'bg-blue-50 text-blue-700 border border-blue-200'
            }`}>
              {status.type === 'success' ? '🎉 ' : status.type === 'error' ? '❌ ' : '⏳ '}
              {status.message}
            </div>
          )}

          {/* ปุ่มกดสั่งงาน */}
          <button
            type="submit"
            disabled={loading}
            className={`w-full py-3 rounded-lg text-white font-semibold transition-all ${
              loading ? 'bg-blue-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700 shadow-md active:scale-[0.98]'
            }`}
          >
            {loading ? 'กำลังประมวลผลระบบ...' : 'ออกใบรับรอง (Mint Certificate)'}
          </button>
        </form>
      </div>
    </main>
  );
}
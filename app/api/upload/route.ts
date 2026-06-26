import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    // 1. รับข้อมูลจากหน้าเว็บ
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const studentName = formData.get('studentName');
    const faculty = formData.get('faculty');

    if (!file) {
      return NextResponse.json({ error: "กรุณาแนบไฟล์รูปภาพใบรับรอง" }, { status: 400 });
    }

    // 2. แปลงไฟล์เป็น Blob เพื่อเตรียมส่ง
    const bytes = await file.arrayBuffer();
    const blob = new Blob([bytes], { type: file.type });
    
    const fileData = new FormData();
    // ⭐️ จุดแก้บั๊ก 1: บังคับเปลี่ยนชื่อไฟล์เป็นภาษาอังกฤษ (certificate.png) เสมอ เพื่อหลีกเลี่ยง Error ByteString
    fileData.append('file', blob, "certificate.png");

    // ⭐️ จุดแก้บั๊ก 2: กรองเอาอักษรภาษาไทย/ลาว ที่อาจเผลอติดมาในไฟล์ .env ออกให้หมด
    const cleanApiKey = process.env.PINATA_API_KEY?.replace(/[^\x00-\x7F]/g, "").trim() || "";
    const cleanSecretKey = process.env.PINATA_SECRET_API_KEY?.replace(/[^\x00-\x7F]/g, "").trim() || "";

    // 3. อัปโหลดรูปภาพขึ้น Pinata (IPFS)
    const pinataFileRes = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
      method: "POST",
      headers: {
        'pinata_api_key': cleanApiKey,
        'pinata_secret_api_key': cleanSecretKey,
      },
      body: fileData,
    });
    
    if (!pinataFileRes.ok) {
        const errText = await pinataFileRes.text();
        throw new Error(`Pinata Image Error: ${errText}`);
    }

    const fileJson = await pinataFileRes.json();
    const imageCID = fileJson.IpfsHash;

    // 4. สร้าง JSON Metadata (รองรับภาษาไทย/ลาวได้ตามปกติ)
    const metadata = {
      name: `B-Certs: ${studentName}`,
      description: `ใบรับรองการศึกษาของ ${studentName} คณะ ${faculty}`,
      image: `ipfs://${imageCID}`,
      attributes: [
        { trait_type: "Student Name", value: studentName },
        { trait_type: "Faculty", value: faculty }
      ]
    };

    // 5. ส่ง Metadata ขึ้น Pinata
    const pinataMetadataRes = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
      method: "POST",
      headers: {
        'Content-Type': 'application/json',
        'pinata_api_key': cleanApiKey,
        'pinata_secret_api_key': cleanSecretKey,
      },
      body: JSON.stringify(metadata),
    });

    if (!pinataMetadataRes.ok) {
        throw new Error("Pinata ปฏิเสธการรับไฟล์ JSON Metadata");
    }

    const metadataJson = await pinataMetadataRes.json();
    const metadataCID = metadataJson.IpfsHash;

    // 6. ส่งรหัส CID ขั้นสุดท้ายกลับไปให้หน้าเว็บ
    return NextResponse.json({ success: true, metadataURI: `ipfs://${metadataCID}` });

  } catch (error: any) {
    console.error("Upload Error:", error);
    return NextResponse.json({ error: error.message || "เกิดข้อผิดพลาดในการเชื่อมต่อกับ Pinata" }, { status: 500 });
  }
}
# SBR Community Manager V9.2 — QA package
สถานะ: ชุดทดสอบการติดตั้ง (QA candidate) ยังไม่รับรองสำหรับใช้งานจริง

## ไฟล์
โฟลเดอร์ apps-script มีซอร์ส Apps Script ที่ผ่านชุดทดสอบของ GitHub Actions
BUILD.json ระบุ commit, run ID และสถานะ QA
SHA256SUMS.txt ระบุ SHA-256 ของแต่ละไฟล์
ไม่มี .clasp.json, Bot Token, ข้อมูลลูกค้า หรือแม่แบบอีเมลจริงในชุดนี้

## ขั้นตอนก่อนติดตั้งจริง
1. สำรองซอร์สของ Apps Script Project เดิมและบันทึก Deployment ID, Trigger ID, สถานะ ON/OFF และการจับคู่ชีตเดิมไว้เป็นส่วนตัว ห้ามส่งออก Script Properties ทั้งหมดหรือเผยแพร่ Token
2. ทดสอบชุดนี้ใน Apps Script Project แยก โดยใช้ Google Sheets สำหรับ QA และ Discord Server แยกที่ควบคุมได้เท่านั้น ไม่ใช้ชีตผู้รับจริงหรือ Bot production และไม่เปิดส่ง Email จริงโดยไม่ตั้งใจ
3. เปิด Advanced Services: Gmail API v1 และ Google Sheets API v4 รวมถึง API ใน Cloud project ที่เชื่อมอยู่ หากจำเป็น อนุญาตสิทธิ์เพิ่มเติมตาม manifest; Web App ต้องเป็น Execute as me และ Only myself
4. คัดลอกไฟล์จาก apps-script ลง Apps Script สำหรับ QA โดยคงชื่อไฟล์แต่ละไฟล์และชนิดไฟล์ .gs/.html; appsscript.json ต้องเปิดแสดง manifest ใน Project Settings ก่อนแก้ไข
5. Deploy เฉพาะ QA แล้วตรวจว่า Discord เป็น OFF และ Email ไม่มีแท็บ production ที่เปิดอยู่ก่อนทดสอบ
6. เชื่อมชีต QA ด้วยปฏิทินเดือนปัจจุบัน X–Z ที่มี Google Docs และรูปแบบโพสต์ 1/2/3 ครบ ทดสอบ Smart Chip, เวลา Bangkok, สิทธิ์ห้อง, การยกเลิก, ผลส่งจริงพร้อม Message ID/Poll ID, การเปลี่ยนเดือนและข้อผิดพลาด โดยใช้เฉพาะ Server QA
7. ตรวจรูปแบบข้อความ/ลิงก์/โพลจาก Docs ตัวอย่างที่ได้รับอนุญาต ตรวจเวลา Trigger และโควต้าจริง ก่อนอนุมัติใช้งานจริง
8. เมื่ออนุมัติ rollout แล้วเท่านั้น: พักงานที่กำลังส่ง ตรวจคิวว่างและสถานะค้าง เก็บหลักฐานเดิม ใช้ Script ID เดิม ห้ามลบ properties, mapping, receipt, history หรือ Trigger ทั้งหมด ห้ามใช้ Email Migration เป็นการอัปเกรดใน Project เดิม
9. หลังคัดลอกซอร์สใน Project เดิม ตรวจสิทธิ์อีกครั้งและอัปเดต Deployment เดิมเป็น Version ใหม่ เพื่อรักษา URL ตรวจ Trigger Email โดยใช้ปุ่มตรวจและรักษา Trigger เดิม ไม่บังคับแทนที่ทุกตัว
10. เปิดการส่งหรือโพสต์เฉพาะหลังตรวจครบและได้รับอนุมัติ โดยคืนสถานะ ON/OFF ตามที่บันทึกไว้และไม่ส่งซ้ำ

## ย้อนกลับ
ถ้าพบปัญหา ให้หยุด Discord และพัก Email ตามความจำเป็น ตรวจงานค้างและหลักฐานส่งก่อน ห้ามล้างประวัติหรือส่งงานที่ผลไม่แน่ชัดซ้ำ
กู้ซอร์สและ manifest เดิมลง HEAD ด้วย (ย้อน Deployment อย่างเดียวไม่ย้อนโค้ดที่ installable trigger ใช้)
ตรวจ Trigger Email และอัปเดต Deployment เดิมให้ตรงกับเวอร์ชันที่กู้คืน การลบ Discord trigger ให้เลือกเฉพาะ handler ของ Discord ไม่ลบ Trigger ทั้งโปรเจกต์

## ข้อจำกัด
CI ใช้ข้อมูลจำลองและ Chromium โดยไม่เชื่อม Google หรือ Discord จริง ชุดนี้ไม่ยืนยันเวลา Trigger จริง การใช้โควต้าจริง หรือรูปแบบ Docs จริง ห้ามนำไปเปิดการส่ง production จนกว่าการตรวจ QA บนบริการจริงจะผ่าน

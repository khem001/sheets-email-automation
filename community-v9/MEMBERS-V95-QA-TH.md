# V9.5 — Members Manager (ขั้นแรก: Snapshot เท่านั้น)
- ใช้ Bot/Guild/Relay เดิม เปิด Server Members Intent ของ Bot เดิมถ้ายังไม่ได้เปิด ไม่เพิ่ม Trigger, Bot, OAuth scope หรือการแก้ชีตหลัก
- Settings Discord > การเชื่อมต่อ > Members Manager > ดึงรายชื่อจาก Discord
- ดึง Roles และ List Guild Members ทุกหน้า (1000 ต่อหน้า) ตรวจ ID ซ้ำ, cursor, role และ bot ตัวเองก่อนบันทึก
- สร้างไฟล์ SBR Discord Members แบบส่วนตัวเมื่ออ่านครบครั้งแรก; Members เก็บ ID แบบข้อความ, Username, Display Name, Joined At UTC, Bot/Pending, Role IDs/Names; Roles เก็บ mapping และยอด snapshot
- อัปเดตทั้งสองแท็บใน batch เดียว; หาก Discord ส่งข้อมูลไม่ครบหรือ 403/429 จะไม่แก้ snapshot เก่า
- ยังไม่จำแนก Verified, Non-Verify, ลูกค้า, ทีมงาน หรือ Badge จนกว่าจะยืนยัน mapping; ไม่อ่านเนื้อหาการแนะนำตัว ไม่แก้สูตรเดิม
- หลัง deploy ให้ตรวจจำนวนบัญชีเทียบ Discord และใช้ปลั๊กอินเปรียบเทียบแบบอ่านอย่างเดียวกับ Community (Data) และ Discord & Deal TSV; ห้ามจับคู่ด้วยชื่อแสดงผลที่คลุมเครือ
- ต้องทดสอบจริงหลังอัปเดต Relay และ Apps Script เดิม; QA ไม่ใช่หลักฐาน Live.

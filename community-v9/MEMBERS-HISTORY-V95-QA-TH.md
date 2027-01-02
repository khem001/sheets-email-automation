# V9.5 — Member History candidate
- หลัง Snapshot สำเร็จ: ระบุ Channel ID ของ admin-notify / introduce-yourself และ Bot User ID ของ FS SkillPass Bot ที่ส่ง Embed จริง ไม่ใช้ token ใหม่
- ตรวจ guild, ชื่อห้อง, text channel, bot identity, owner-only file; ไม่อ่านห้องอื่น ไม่โพสต์ ไม่แก้ชีตหลัก ไม่เพิ่ม Trigger
- Admin history เก็บเหตุการณ์ Member Left Server, ID, วันที่, role ก่อนออก, linked/not linked, email เฉพาะที่ปรากฏใน embed ที่เชื่อถือได้ และลิงก์หลักฐาน; รูปแบบวันที่อ่านไม่ได้ติด REVIEW พร้อมข้อความวันที่เดิม
- Introductions เก็บ ID ผู้ส่งและ Message ID/เวลาเท่านั้น ไม่เก็บเนื้อหาและไม่ยืนยันว่าเป็นการแนะนำตัวจริงทุกข้อความ
- จำกัด 8 หน้า/คำสั่ง; checkpoint และ rows บันทึก transaction เดียว กดต่อจน COMPLETE; รอบถัดไปอ่านเฉพาะช่วงใหม่ ไม่ซ้ำ Message ID
- เปรียบเทียบด้วย ID ระหว่าง Members, Member History และ Introductions ผ่านปลั๊กอิน; ถ้า Joined At ปัจจุบันหลัง Left At เป็นหลักฐานกลับเข้าใหม่; ไม่ใช้ email เพียงอย่างเดียวรวมหลายบัญชีอัตโนมัติ
- ต้องเปิด Server Members Intent และ Message Content Intent ตามสิทธิ์ที่ได้รับ รวมถึง View Channel / Read Message History ของสองห้อง ทดสอบจริงก่อนใช้งาน
- ยังไม่กำหนด Role mapping ไม่คำนวณ Summary/Data Studio และไม่แก้ Community (Data) ตัวจริง

- UI: Discord > Members เป็นหน้าแยก มีสรุป snapshot ปุ่มอ่านและลิงก์ชีต; Discord > Settings > การเชื่อมต่อ > Members — ตั้งค่าห้อง เก็บ ID เฉพาะ guild เดิม; ประวัติโพสต์เข้าจาก Settings เท่านั้น ไม่อยู่ Sidebar

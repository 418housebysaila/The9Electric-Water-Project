# The9Electric&Water Project (V.3.1.0)

> **"Electric & Water Management System"**
> ระบบบริหารจัดการค่าน้ำ - ค่าไฟ คณะ 9 วัดมหาธาตุฯ เขตพระนคร กรุงเทพมหานคร
> มอบประสบการณ์การใช้งานที่ลื่นไหลเหมือน Native App บนมือถือ พร้อมเทคโนโลยี AI และระบบความปลอดภัยระดับสูง

---

![Google Apps Script](https://img.shields.io/badge/Google%20Apps%20Script-4285F4?style=for-the-badge&logo=google&logoColor=white)
![Google Sheets](https://img.shields.io/badge/Google%20Sheets-34A853?style=for-the-badge&logo=google-sheets&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)

---

## 📋 ภาพรวมโครงการ (Overview)

**The9Electric&Water (The9EWMS)** เป็นระบบ Single Page Application (SPA) ที่ถูกพัฒนาขึ้นเพื่อยกระดับการจัดการสาธารณูปโภคภายในสถานที่พักอาศัย จากการจดด้วยมือสู่ระบบดิจิทัลเต็มรูปแบบ โดยเน้นความสวยงาม ประสิทธิภาพที่รวดเร็ว และความปลอดภัยของข้อมูลที่รัดกุม

---

## 🌟 ฟีเจอร์เด่น (Key Features - V.3.1.0)

#### 🤖 AI-Powered OCR (Advanced)
- ระบบอ่านเลขมิเตอร์ไฟฟ้าอัตโนมัติจากรูปถ่าย โดยใช้ **Google Gemini API**
- ลดความผิดพลาดในการกรอกตัวเลขและประหยัดเวลาด้วยการวิเคราะห์ภาพถ่าย Real-time

#### 📄 New Monthly Reporting System
- **Action Modal Logic:** ปรับปรุง UI ใหม่สำหรับการสรุปรายงานรายเดือน แสดงผลผ่าน Action Modal ที่เรียบง่าย

#### 🛡️ Data Integrity & Security
- **Usage Sanity Check:** ระบบตรวจสอบความผิดปกติของการใช้งานอัตโนมัติ (แจ้งเตือนหากใช้ไฟเกิน 2 เท่าของค่าเฉลี่ย 3 เดือนล่าสุด)
- **Auth Guard:** ระบบตรวจสอบสิทธิ์ที่เข้มงวด ป้องกันการเข้าถึงข้อมูลโดยไม่ได้รับอนุญาต

#### 📊 Analytics & Monitoring
- กราฟเส้นและแผนภูมิแท่งแสดงแนวโน้มการใช้งาน 6 เดือนย้อนหลัง
- ระบบจัดอันดับผู้ใช้ (Yearly Ranking) เพื่อติดตามพฤติกรรมการใช้พลังงาน

---

## 🏗️ โครงสร้างไฟล์ (Project Structure)

```
The9EWMS/
├── Code.gs             # จุดเริ่มต้นระบบ, Auth Guard, Dashboard API
├── SheetService.gs     # ชั้นจัดการข้อมูล Sheets (เพิ่ม/ลบสมาชิก, จัดการ Admin/Staff)
├── Calculation.gs      # ตรรกะการคำนวณแบบแม่นยำ และระบบ Sanity Check
├── Index.html          # โครงสร้าง UI หลัก (SPA & Modals Structure)
├── Stylesheet.html     # Design System (Tailwind, Typography, Print Layouts)
├── JavaScript.html     # Client-side Logic (OCR, Charts, Printing Logic, State Management)
└── README.md           # คู่มือและประวัติเวอร์ชัน
```

---

## 🚀 การติดตั้งและใช้งาน (Deployment)

1. **SPREADSHEET_ID**: ระบุ ID ของ Google Sheets ใน Script Properties
2. **GEMINI_API_KEY**: ตั้งค่า API Key เพื่อเปิดใช้งานระบบ AI OCR
3. **Staff Setup**: เพิ่มรายการเจ้าหน้าที่ในหน้า "จัดการเจ้าหน้าที่" ใน Tab ตั้งค่า
4. **Deploy**: เลือกหน้าต่างเป็น Web App และให้สิทธิ์การเข้าถึงเป็น Anyone (ระบบจะเช็ค Auth ภายในแอป)

---

## 🛠️ เทคโนโลยีที่ใช้ (Tech Stack)

- **Backend**: Google Apps Script (V8 Engine)
- **Database**: Google Sheets Service
- **Styling**: Vanilla CSS with Tailwind CSS Utilities
- **AI**: Google Gemini Flash
- **Client Processing**: html2canvas, Chart.js, QR Generation API

---

## ⚖️ สัญญาอนุญาต (License)
โปรเจกต์นี้พัฒนาขึ้นโดย **Saila** สำหรับใช้งานภายใน **คณะ 9 วัดมหาธาตุฯ** สามารถนำไปพัฒนาต่อได้แต่ต้องให้เครดิตผู้พัฒนาเดิม

<p align="center">
  <strong>The9Electric&Water by Saila</strong><br>
  <em>"Smart Utility Management for Modern Monastic Life"</em>
</p>

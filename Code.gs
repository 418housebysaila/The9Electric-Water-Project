/**
 * ============================================================
 * EWMS - Code.gs (Main Entry Point)
 * ระบบบริหารจัดการค่าน้ำ - ค่าไฟ คณะ 9
 * วัดมหาธาตุฯ เขตพระนคร กรุงเทพมหานคร
 * ============================================================
 * The9Electric&Water
 * ============================================================
 */

// ==================== CONFIG & SETTINGS ====================
const SPREADSHEET_ID = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
if (!SPREADSHEET_ID) {
  throw new Error('❌ ยังไม่ได้ตั้งค่า SPREADSHEET_ID ใน Script Properties');
}

/**
 * getSettings() - ดึงค่าการตั้งค่าจาก PropertiesService
 */
function getSettings(token) {
  if (!checkAuth_(token)) return { ratePerUnit: 5, notifyDay: 25, error: 'Unauthorized' };
  var props = PropertiesService.getScriptProperties();
  return {
    ratePerUnit: parseFloat(props.getProperty('RATE_PER_UNIT')) || 5,
    notifyDay: parseInt(props.getProperty('NOTIFY_DAY')) || 25,
    waterBillGlobal: parseFloat(props.getProperty('LAST_WATER_BILL')) || 0,
    electricBillGlobal: parseFloat(props.getProperty('LAST_ELEC_BILL')) || 0,
    billingMonth: formatBillingMonth_(new Date()), // 📅 เพิ่มข้อมูลเดือนปัจจุบันสำหรับฝั่ง Client
    isAdmin: isAdmin_(token) // 🛡️ ตรวจสอบสิทธิ์ Admin จาก Server (Security Hardening)
  };
}

/**
 * updateSettings(settings) - บันทึกการตั้งค่า
 */
function updateSettings(settings) {
  var session = validateSession_(settings.token);
  if (!session) throw new Error('❌ ปฏิเสธการเข้าถึง: เซสชันหมดอายุหรือไม่มีสิทธิ์');
  var actor = (typeof session === 'object') ? session.u : session;

  var props = PropertiesService.getScriptProperties();
  
  if (settings.ratePerUnit !== undefined && settings.ratePerUnit !== '') {
    if (parseFloat(settings.ratePerUnit) <= 0) throw new Error('❌ ค่าไฟต่อหน่วยต้องมากกว่า 0');
    props.setProperty('RATE_PER_UNIT', settings.ratePerUnit.toString());
  }
  
  if (settings.notifyDay !== undefined && settings.notifyDay !== '') {
    var day = parseInt(settings.notifyDay);
    if (day < 1 || day > 31) throw new Error('❌ วันที่แจ้งเตือนต้องอยู่ระหว่าง 1-31');
    props.setProperty('NOTIFY_DAY', settings.notifyDay.toString());
  }

  if (settings.waterBillGlobal !== undefined) {
    if (parseFloat(settings.waterBillGlobal) < 0) throw new Error('❌ ยอดค่าน้ำต้องไม่ติดลบ');
    props.setProperty('LAST_WATER_BILL', settings.waterBillGlobal.toString());
  }
  if (settings.electricBillGlobal !== undefined) {
    if (parseFloat(settings.electricBillGlobal) < 0) throw new Error('❌ ยอดค่าไฟต้องไม่ติดลบ');
    props.setProperty('LAST_ELEC_BILL', settings.electricBillGlobal.toString());
  }
  
  writeLog_('ตั้งค่าระบบ', `บันทึกตั้งค่า: ค่าไฟ ${settings.ratePerUnit || '-'} บาท/หน่วย, เตือนวันที่ ${settings.notifyDay || '-'}`, actor);
  return { success: true };
}

// ชื่อชีทใน Spreadsheet
const SHEET_MEMBERS = 'Members';
const SHEET_RECORDS = 'Records';
const SHEET_PAYMENT = 'Payment_methods';
const SHEET_LOGS = 'Logs'; // 📝 5.1 Audit Log
const SHEET_AUTH = 'authorities'; // 🔒 ชีทสำหรับเก็บ Username/Hash PIN ผู้มีสิทธิ์

/**
 * ฟังก์ชันบันทึกประวัติการกระทำลงในชีท Logs (5.1)
 * @param {string} actionType - ตัวอย่างเช่น: 'ออกบิล', 'ย้อนกลับบิล', 'เพิ่มสมาชิก'
 * @param {string} details - รายละเอียด
 * @param {string} actor - ชื่อผู้ใช้งาน (Username) 
 */
function writeLog_(actionType, details, actor) {
  try {
    var sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_LOGS);
    
    // ถ้าไม่มีชีท Logs ให้สร้างใหม่ พร้อมใส่หัวตาราง
    if (!sheet) {
      sheet = SpreadsheetApp.openById(SPREADSHEET_ID).insertSheet(SHEET_LOGS);
      sheet.appendRow(['เวลา (Timestamp)', 'ผู้ใช้งาน (User)', 'หมวดหมู่ (Action)', 'รายละเอียด (Details)']);
      sheet.getRange("A1:D1").setFontWeight("bold").setBackground("#f3f4f6");
    }
    
    var timestamp = Utilities.formatDate(new Date(), "GMT+7", "yyyy-MM-dd HH:mm:ss");
    var userStr = sanitizeForSheet_(actor || Session.getActiveUser().getEmail() || 'Unknown/Anonymous');
    var safeAction = sanitizeForSheet_(actionType);
    var safeDetails = sanitizeForSheet_(details);
    
    sheet.appendRow([timestamp, userStr, safeAction, safeDetails]);
  } catch (e) {
    Logger.log('❌ ไม่สามารถเขียน Log ได้: ' + e.message);
  }
}

// ==================== SESSION MANAGEMENT ====================

/**
 * setSession_(username) - สร้างเซสชันและเก็บลง Cache
 * @param {string} username - ชื่อผู้ใช้งาน
 * @returns {string} token - UUID สำหรับใช้ระบุตัวตน
 */
function setSession_(username, role) {
  var token = Utilities.getUuid();
  var cache = CacheService.getScriptCache();
  // เก็บ User และ Role ในรูปแบบ JSON
  var sessionData = JSON.stringify({ u: username, r: role || 'STAFF' });
  // เก็บไว้ 6 ชั่วโมง (21,600 วินาที) - สูงสุดที่ GAS อนุญาต
  cache.put(token, sessionData, 21600);
  return token;
}

/**
 * validateSession_(token) - ตรวจสอบ Token และคืนค่า Username
 * @param {string} token - UUID สำรับระบุตัวตน
 * @returns {string|null} - ชื่อผู้ใช้งาน หรือ null ถ้าไม่พบ/หมดอายุ
 */
function validateSession_(token) {
  if (!token) return null;
  var cache = CacheService.getScriptCache();
  var data = cache.get(token);
  if (!data) return null;
  try {
    return JSON.parse(data); // คืนค่า {u: username, r: role}
  } catch (e) {
    return data; // Backward compatibility สำหรับเซสชันเก่า (แค่ username)
  }
}

/**
 * clearSession(token) - ลบเซสชัน (Logout)
 */
function clearSession(token) {
  if (token) {
    CacheService.getScriptCache().remove(token);
  }
}

/**
 * checkAuth_(token) - ตัวกลางตรวจสอบระดับสิทธิ์ (Server-side Guard)
 * @param {string} token - Token ที่ส่งมาจาก Client
 */
function checkAuth_(token) {
  return !!validateSession_(token);
}

/**
 * isAdmin_(token) - ตรวจสอบว่า Token นี้เป็นของ Admin หลักหรือไม่
 */
function isAdmin_(token) {
  var session = validateSession_(token);
  if (!session) return false;
  
  // เป็น Admin ถ้า Role เป็น 'ADMIN' หรือ Username เป็น 'admin_user'
  if (typeof session === 'object' && (session.r === 'ADMIN' || session.u === 'admin_user')) return true;
  
  // การตรวจสอบแบบเก่า (ย้อนกลับ)
  var u = (typeof session === 'object') ? session.u : session;
  return u === 'admin' || u === 'admin_user';
}

/**
 * hashPin_(pin) - แปลง PIN เป็น SHA-256 Hex String
 */
function hashPin_(pin) {
  if (!pin) return "";
  var signature = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(pin));
  var hash = "";
  for (var i = 0; i < signature.length; i++) {
    var byte = signature[i];
    if (byte < 0) byte += 256;
    var byteStr = byte.toString(16);
    if (byteStr.length == 1) byteStr = "0" + byteStr;
    hash += byteStr;
  }
  return hash;
}

/**
 * registerStaff_(username, pin, name, email) - ลงทะเบียนหรืออัปเดตข้อมูลเจ้าหน้าที่ลง Sheet
 */
function registerStaff_(username, pin, name, email, role) {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(SHEET_AUTH);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_AUTH);
    sheet.appendRow(['Username', 'Name', 'Pin (Hashed)', 'email', 'Role']);
    sheet.getRange("1:1").setFontWeight("bold").setBackground("#fecaca");
    sheet.setColumnWidth(1, 150);
    sheet.setColumnWidth(2, 200);
    sheet.setColumnWidth(3, 400); // ช่องรหัส Hash จะยาว
    sheet.setColumnWidth(5, 100);
  }
  
  var data = sheet.getDataRange().getValues();
  var headers = data[0];
  
  // 🛡️ Migration: ตรวจสอบและเพิ่มคอลัมน์ Role หากยังไม่มี
  if (headers.length < 5) {
    sheet.getRange(1, 5).setValue('Role').setFontWeight("bold").setBackground("#fecaca");
    sheet.setColumnWidth(5, 100);
    // เติมข้อมูล Role ให้แถวที่มีอยู่เดิม
    for (let i = 1; i < data.length; i++) {
        var existingUser = String(data[i][0]).toLowerCase().trim();
        var defaultRole = (existingUser === 'admin' || existingUser === 'admin_user') ? 'ADMIN' : 'STAFF';
        sheet.getRange(i + 1, 5).setValue(defaultRole);
    }
    // โหลดข้อมูลใหม่หลัง Migration
    data = sheet.getDataRange().getValues();
  }

  // 🛡️ GHOST MIGRATION: เปลี่ยน legacy 'admin' -> 'admin_user' ทันทีที่มีการเรียกใช้งาน
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase().trim() === 'admin') {
      sheet.getRange(i + 1, 1).setValue('admin_user');
      sheet.getRange(i + 1, 5).setValue('ADMIN');
      // อัปเดต data array เพื่อให้การทำงานในฟังก์ชันนี้ใช้ค่าใหม่
      data[i][0] = 'admin_user';
      data[i][4] = 'ADMIN';
    }
  }

  var userLower = String(username).toLowerCase().trim();
  var hashedPin = hashPin_(pin);
  var foundIndex = -1;
  var finalRole = (role || (userLower === 'admin' ? 'ADMIN' : 'STAFF')).toUpperCase();
  
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase().trim() === userLower) {
      foundIndex = i + 1;
      break;
    }
  }
  
  if (foundIndex > 0) {
    // M-1: ถ้าไม่ได้ส่ง PIN มา → เก็บ Hash เดิมไว้ไม่เขียนทับ
    var finalHash = hashedPin || String(data[foundIndex - 1][2]).trim();
    // ถ้าไม่ได้ระบุ Role และแถวเดิมมี Role อยู่แล้ว ให้ใช้ของเดิม
    if (!role) {
        finalRole = data[foundIndex - 1][4] || finalRole;
    }

    sheet.getRange(foundIndex, 1, 1, 5).setValues([[
      sanitizeForSheet_(userLower), 
      sanitizeForSheet_(name), 
      finalHash, 
      sanitizeForSheet_(email || ''),
      finalRole
    ]]);
    return "อัปเดตเจ้าหน้าที่ " + username + " เรียบร้อย";
  } else {
    if (!hashedPin) throw new Error('กรุณากรอก PIN สำหรับเจ้าหน้าที่ใหม่');
    sheet.appendRow([
      sanitizeForSheet_(userLower), 
      sanitizeForSheet_(name), 
      hashedPin, 
      sanitizeForSheet_(email || ''),
      finalRole
    ]);
    return "เพิ่มเจ้าหน้าที่ " + username + " เรียบร้อย";
  }
}

/**
 * sanitizeForSheet_(value) - ป้องกัน Formula Injection โดยการใส่ ' นำหน้า
 * ถ้าเป็น string และขึ้นต้นด้วย =, +, -, @
 */
function sanitizeForSheet_(value) {
  if (typeof value === 'string' && value.length > 0) {
    var firstChar = value.charAt(0);
    if (['=', '+', '-', '@'].indexOf(firstChar) !== -1) {
      return "'" + value;
    }
  }
  return value;
}

function verifyLogin(username, pin) {
  var userLower = String(username).toLowerCase().trim();
  var cache = CacheService.getScriptCache();
  var failKey = 'LOGIN_FAIL_' + userLower;
  var failCount = parseInt(cache.get(failKey) || 0);
  
  // 1. ตรวจสอบการ Brute-force (ล็อก 15 นาที)
  if (failCount >= 5) {
    return { success: false, error: '⚠️ ระงับการเข้าใช้ชั่วคราวเนื่องจากรหัสผิดพลาดหลายครั้ง กรุณาลองใหม่ใน 15 นาที' };
  }

  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var authSheet = ss.getSheetByName(SHEET_AUTH);
    
    // 🛡️ ระบบ Hardcode ถูกยกเลิกเพื่อความปลอดภัยสูงสุด
    if (!authSheet || authSheet.getLastRow() < 2) {
      return { success: false, error: '⚠️ ยังไม่ได้ตั้งค่าระบบเจ้าหน้าที่ กรุณาติดต่อแอดมินหรือรัน setupInitialAdmin' };
    }
    
    var lastRow = authSheet.getLastRow();
    // ดึง 5 คอลัมน์ (Username, Name, Pin, Email, Role)
    var range = authSheet.getRange(2, 1, lastRow - 1, 5);
    var data = range.getValues(); 
    var inputHash = hashPin_(pin);

    for (var i = 0; i < data.length; i++) {
      var dbUser = String(data[i][0]).toLowerCase().trim();
      var dbHash = String(data[i][2]).trim();
      var dbRole = (data[i][4] || '').toString().toUpperCase() || (dbUser === 'admin' || dbUser === 'admin_user' ? 'ADMIN' : 'STAFF');

      if (dbUser === userLower && dbHash === inputHash) {
        var actorName = data[i][1];
        var token = setSession_(dbUser, dbRole);
        
        // ล้างประวัติการกรอกผิดเมื่อสิทธิเข้าใช้งานผ่าน
        cache.remove(failKey);
        
        writeLog_('เข้าสู่ระบบ', `ผู้ใช้งาน ${dbUser} (${actorName}) เข้าสู่ระบบ [Role: ${dbRole}]`, dbUser);
        
        return { 
          success: true, 
          name: actorName, 
          token: token, 
          isAdmin: (dbRole === 'ADMIN'),
          role: dbRole
        };
      }
    }
    
    // บันทึกความผิดพลาด
    failCount++;
    cache.put(failKey, String(failCount), 900); // เก็บไว้ 15 นาที
    
    writeLog_('เข้าสู่ระบบ (ล้มเหลว)', `พยายามเข้าสู่ระบบด้วยชื่อ ${userLower} แต่รหัสผิด (ครั้งที่ ${failCount})`, userLower);
    return { success: false, error: 'ชื่อหรือรหัสผ่านไม่ถูกต้อง' + (failCount >= 3 ? ' (ครั้งที่ ' + failCount + '/5)' : '') };
    
  } catch (e) {
    Logger.log('verifyLogin Error: ' + e.toString());
    return { success: false, error: 'ระบบขัดข้องไม่สามารถล็อกอินได้ในขณะนี้' };
  }
}

/**
 * ➕ addNewStaffAccount()
 * ใช้เพิ่มหรืออัปเดตข้อมูลเจ้าหน้าที่คนอื่นๆ หรือตั้งค่าแอดมินคนแรก
 * (รันฟังก์ชันนี้ด้วยตนเองจากหน้า Script Editor)
 */
function addNewStaffAccount() {
  // ⚠️ ข้อแนะนำ: แก้ไขข้อมูลตรงนี้ให้เป็นความลับของคุณก่อนกดปุ่ม Run
  var user = 'admin'; 
  var pin  = '123456';
  var name = 'Administrator';
  var role = 'ADMIN'; // หรือ 'STAFF'
  
  if (user === 'YOUR_USERNAME' || pin === 'YOUR_PIN_6_DIGITS') {
    Logger.log('❌ กรุณาตั้งค่า Username และ PIN ให้เป็นค่าของคุณเองก่อนรันฟังก์ชันนี้');
    return;
  }
  
  var result = registerStaff_(user, pin, name, '', role);
  Logger.log('✅ ' + result);
  Logger.log('--------------------------------------------------');
  Logger.log('บันทึกข้อมูลเรียบร้อยแล้ว คุณสามารถลบค่าในฟังก์ชันนี้ทิ้งเพื่อความปลอดภัย');
}

// ==================== STAFF MANAGEMENT API (ADMIN ONLY) ====================

/**
 * getStaffList(token) - ดึงรายชื่อเจ้าหน้าที่ทั้งหมด
 */
function getStaffList(token) {
  if (!isAdmin_(token)) throw new Error('Unauthorized: Admin access required');
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(SHEET_AUTH);
    if (!sheet) return [];
    
    var requester = validateSession_(token);
    var requesterUser = (typeof requester === 'object') ? requester.u : requester;
    
    var data = sheet.getDataRange().getValues();
    var staff = [];
    for (var i = 1; i < data.length; i++) {
        var username = String(data[i][0]);
        
        // 🛡️ GHOST LOGIC: ถ้าสิทธิไม่ใช่ admin_user ห้ามโชว์ admin_user ในรายการ
        if (username === 'admin_user' && requesterUser !== 'admin_user') {
          continue;
        }

        staff.push({
            username: username,
            name: data[i][1],
            email: data[i][3] || '',
            role: data[i][4] || 'STAFF'
        });
    }
    return staff;
  } catch (e) {
    Logger.log('getStaffList Error: ' + e.toString());
    throw new Error('ไม่สามารถโหลดรายชื่อเจ้าหน้าที่ได้ในขณะนี้');
  }
}

/**
 * saveStaff(token, staffData) - เพิ่มหรือแก้ไขเจ้าหน้าที่
 */
function saveStaff(token, staffData) {
    if (!isAdmin_(token)) throw new Error('Unauthorized: Admin access required');
    var session = validateSession_(token);
    if (!session) throw new Error('Unauthorized');
    var actor = (typeof session === 'object') ? session.u : session;
    
    try {
        // 🛡️ SECURITY GUARD: ห้ามใครก็ตามแก้ไขบัญชี admin_user ยกเว้นตัว admin_user เอง
        if (staffData.username === 'admin_user' && actor !== 'admin_user') {
          throw new Error('ไม่อนุญาตให้แก้ไขข้อมูลบัญชีระบบหลัก');
        }

        var result = registerStaff_(staffData.username, staffData.pin, staffData.name, staffData.email, staffData.role);
        writeLog_('จัดการเจ้าหน้าที่', `บันทึกข้อมูลเจ้าหน้าที่: ${staffData.username} [Role: ${staffData.role}]`, actor);
        return { success: true, message: result };
    } catch (e) {
        Logger.log('saveStaff Error: ' + e.toString());
        return { success: false, error: 'ไม่สามารถบันทึกข้อมูลเจ้าหน้าที่ได้: ' + e.message };
    }
}

/**
 * removeStaff(token, username) - ลบเจ้าหน้าที่
 */
function removeStaff(token, username) {
    if (!isAdmin_(token)) throw new Error('Unauthorized: Admin access required');
    if (username === 'admin' || username === 'admin_user') throw new Error('ไม่สามารถลบผู้ดูแลระบบหลักได้');
    var session = validateSession_(token);
    if (!session) throw new Error('Unauthorized: Admin access required');
    var actor = (typeof session === 'object') ? session.u : session;
    
    try {
        var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
        var sheet = ss.getSheetByName(SHEET_AUTH);
        if (!sheet) return { success: false, error: 'ไม่พบชีทเจ้าหน้าที่' };
        
        var data = sheet.getDataRange().getValues();
        for (var i = 1; i < data.length; i++) {
            if (String(data[i][0]).toLowerCase().trim() === String(username).toLowerCase().trim()) {
                sheet.deleteRow(i + 1);
                writeLog_('จัดการเจ้าหน้าที่', `ลบเจ้าหน้าที่: ${username}`, actor);
                return { success: true };
            }
        }
        return { success: false, error: 'ไม่พบชื่อผู้ใช้งานนี้' };
    } catch (e) {
        Logger.log('removeStaff Error: ' + e.toString());
        return { success: false, error: 'ไม่สามารถลบเจ้าหน้าที่ได้' };
    }
}

// ==================== WEB APP ====================

/**
 * doGet() - จุดเริ่มต้นของ Web App
 */
function doGet() {
  // ✅ โหลดแอปปกติ (หน้าเว็บจะถูกบล็อกด้วย Login UI แทน)
  var template = HtmlService.createTemplateFromFile('Index');
  return template.evaluate()
    .setTitle('The9Electric&Water')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
}

/**
 * include() - สำหรับ include ไฟล์ HTML/CSS/JS แยก
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * testConnection() - ทดสอบการเชื่อมต่อ
 */
function testConnection(token) {
  if (!checkAuth_(token)) return { success: false, error: '❌ ปฏิเสธการเข้าถึง: เซสชันหมดอายุ' };
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(SHEET_MEMBERS);
    if (!sheet) return { success: false, error: 'ไม่พบชีท: ' + SHEET_MEMBERS };
    return { success: true, sheetName: sheet.getName(), rowCount: sheet.getLastRow() };
  } catch (e) {
    Logger.log('testConnection Error: ' + e.toString());
    return { success: false, error: 'ไม่สามารถเชื่อมต่อกับฐานข้อมูลได้' };
  }
}

// ==================== DASHBOARD DATA ====================

/**
 * getDashboardStats() - ดึงข้อมูลสรุปสำหรับ Dashboard
 */
function getDashboardStats(token) {
  if (!checkAuth_(token)) return { history: [], yearly: { water: 0, electric: 0, topUsers: [] }, error: '❌ ปฏิเสธการเข้าถึง: เซสชันหมดอายุ' };
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(SHEET_RECORDS);
    
    if (!sheet) {
      return { 
        history: [], 
        yearly: { water: 0, electric: 0, topUsers: [] },
        message: "ยังไม่มีข้อมูล"
      };
    }
    
    var data = sheet.getDataRange().getValues();
    
    if (data.length <= 1) {
      return { 
        history: [], 
        yearly: { water: 0, electric: 0, topUsers: [] },
        message: "ยังไม่มีข้อมูล"
      };
    }

    // ---- Column Index (ตรงกับ Header จริง) ----
    // 0:record_id, 1:billing_month, 2:created_at
    // 3:water_bill_total, 4:electric_bill_total, 5:rate_per_unit
    // 6:payment_method, 7:member_id, 8:member_name
    // 9:water_amount, 10:meter_before, 11:meter_after, 12:units_used
    // 13:room_electric, 14:common_electric, 15:total_amount
    // 16:water_active, 17:electric_active, 18:common_active

    var currentYear = new Date().getFullYear() + 543; // พ.ศ.
    var months = {};
    var yearlyWater = 0;
    var yearlyElec = 0;
    var userUsage = {};

    // ใช้ record_id เพื่อ group bill-level data (ไม่ซ้ำซ้อน)
    var processedRecords = {};

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var month = row[1] ? formatBillingMonth_(row[1]) : '';
      if (!month) continue;

      var recordId   = row[0] ? row[0].toString().trim() : '';
      var waterAuth  = parseFloat(row[3]) || 0;
      var elecAuth   = parseFloat(row[4]) || 0;
      var waterMember    = parseFloat(row[9])  || 0;
      var roomElecMember = parseFloat(row[13]) || 0;
      var commonElecMember = parseFloat(row[14]) || 0;
      var totalMember    = parseFloat(row[15]) || 0;
      var name = row[8] ? row[8].toString().trim() : '';

      // --- Trend Graph: Group by month ---
      // ใช้ waterAuth/elecAuth จาก record แรกของ record_id นั้น (ค่าเท่ากันทุก row)
      if (!months[month]) {
        months[month] = {
          month: month,
          water: 0,
          electric: 0,
          commonTotal: 0
        };
      }

      // บวก water_bill_total และ electric_bill_total แค่ครั้งเดียวต่อ record_id
      if (recordId && !processedRecords[recordId]) {
        processedRecords[recordId] = true;
        months[month].water    = waterAuth;   // ค่าคงที่ทั้ง record
        months[month].electric = elecAuth;
      }

      // commonTotal บวกทุก row (แต่ละสมาชิก)
      months[month].commonTotal += commonElecMember;

      // --- Yearly Stats ---
      if (month.indexOf(currentYear.toString()) > -1) {
        yearlyWater += waterMember;
        yearlyElec  += (roomElecMember + commonElecMember);

        if (name) {
          var mId = row[7] ? row[7].toString().trim() : 'UNKNOWN';
          if (!userUsage[mId]) userUsage[mId] = { name: name, total: 0 };
          userUsage[mId].total += totalMember;
        }
      }
    }

    // เรียง month ตามลำดับที่ปรากฏใน Sheet แล้วเอา 6 เดือนล่าสุด
    var historyArray = Object.keys(months)
      .map(k => months[k]);

    var topUsers = Object.keys(userUsage)
      .map(mId => ({ 
        memberId: mId,
        name: userUsage[mId].name, 
        total: userUsage[mId].total 
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);

    // Log เพื่อ debug (ดูใน Apps Script > Logs)
    Logger.log('Months found: ' + JSON.stringify(Object.keys(months)));
    Logger.log('currentYear: ' + currentYear);
    Logger.log('historyArray length: ' + historyArray.length);
    Logger.log('topUsers: ' + JSON.stringify(topUsers));

    return {
      history: historyArray,
      yearly: {
        water: yearlyWater,
        electric: yearlyElec,
        topUsers: topUsers
      }
    };

  } catch (e) {
    Logger.log("getDashboardStats Error: " + e.toString());
    return { 
      history: [], 
      yearly: { water: 0, electric: 0, topUsers: [] },
      error: 'ไม่สามารถโหลดข้อมูลสถิติได้' 
    };
  }
}

/**
 * getMemberUsageAvgs(token) - ดึงค่าเฉลี่ยการใช้งาน 3 เดือนล่าสุดของสมาชิกทุกราย
 * เพื่อใช้ทำ Sanity Check ก่อนยืนยันออกบิล
 */
function getMemberUsageAvgs(token) {
  if (!checkAuth_(token)) throw new Error('Unauthorized');
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(SHEET_RECORDS);
    if (!sheet) return {};

    var data = sheet.getDataRange().getValues();
    if (data.length <= 1) return {};

    var seenRecordIds = {}; 
    var memberHistory = {};

    // วนจากแถวล่างสุดขึ้นบน (ข้อมูลล่าสุดอยู่ล่าง)
    for (var i = data.length - 1; i >= 1; i--) {
      var row = data[i];
      var rid = String(row[0]).trim(); // Index 0 is record_id
      var mid = String(row[7]).trim();
      var units = parseFloat(row[12]);
      
      if (!mid || !rid || isNaN(units)) continue;
      
      if (!memberHistory[mid]) memberHistory[mid] = [];
      if (!seenRecordIds[mid]) seenRecordIds[mid] = {};

      // ป้องกันการนับ record_id ซ้ำสำหรับสมาชิกรายเดิม (ป้องกันข้อมูลซ้ำซ้อน)
      if (seenRecordIds[mid][rid]) continue;
      
      // เก็บข้อมูลการใช้งานย้อนหลังสูงสุด 3 รอบบิล
      if (memberHistory[mid].length < 3) {
        memberHistory[mid].push(units);
        seenRecordIds[mid][rid] = true;
      }
    }

    // คำนวณค่าเฉลี่ยรายบุคคล
    var averages = {};
    for (var mId in memberHistory) {
      var history = memberHistory[mId];
      if (history.length > 0) {
        var sum = history.reduce(function(a, b) { return a + b; }, 0);
        averages[mId] = Math.round((sum / history.length) * 100) / 100;
      }
    }

    return averages;
  } catch (e) {
    Logger.log('getMemberUsageAvgs Error: ' + e.toString());
    return {};
  }
}

/**
 * getMemberHistory(token, memberId) - ดึงประวัติการใช้น้ำ-ไฟ ย้อนหลัง 12 รอบบิล
 */
function getMemberHistory(token, memberId) {
  if (!checkAuth_(token)) throw new Error('Unauthorized');
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(SHEET_RECORDS);
    if (!sheet) return [];

    var data = sheet.getDataRange().getValues();
    if (data.length <= 1) return [];

    // Column Index Mapping:
    // 1: billing_month, 7: member_id, 9: water_amount, 11: meter_after, 
    // 12: units_used (elec), 15: total_amount
    var history = [];

    // วนจากล่างขึ้นบน (ล่าสุดอยู่ล่าง)
    for (var i = data.length - 1; i >= 1; i--) {
      var row = data[i];
      if (String(row[7]).trim() === memberId) {
        history.push({
          month: formatBillingMonth_(row[1]),
          units: parseFloat(row[12]) || 0,
          water: parseFloat(row[9]) || 0,
          elec: parseFloat(row[13]) || 0,
          common: parseFloat(row[14]) || 0,
          total: parseFloat(row[15]) || 0,
          meter: parseFloat(row[11]) || 0
        });
      }
      // ดึงสูงสุด 24 เดือน (เผื่อไว้พล็อตกราฟสวยๆ 12-24 เดือน)
      if (history.length >= 24) break;
    }

    // เรียงจากเก่าไปใหม่สำหรับพล็อตกราฟ
    return history.reverse();
    
  } catch (e) {
    Logger.log('getMemberHistory Error: ' + e.toString());
    return [];
  }
}

/**
 * getMonthlyReportData(token, billingMonth) - ดึงข้อมูลสมาชิกทุกคนในเดือนที่ระบุ เพื่อทำรายงานสรุป
 */
function getMonthlyReportData(token, billingMonth) {
  var session = validateSession_(token);
  if (!session) throw new Error('Unauthorized');
  
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    
    // 1. Get Staff Name
    var staffName = 'เจ้าหน้าที่ประจำเวร'; // Default
    var username = (typeof session === 'object') ? session.u : session;
    var authSheet = ss.getSheetByName(SHEET_AUTH);
    if (authSheet) {
      var authData = authSheet.getDataRange().getValues();
      for (var j = 1; j < authData.length; j++) {
        if (String(authData[j][0]).toLowerCase().trim() === String(username).toLowerCase().trim()) {
          staffName = authData[j][1] || staffName;
          break;
        }
      }
    }

    // 2. Get Report Data and Authority Bills
    var sheet = ss.getSheetByName(SHEET_RECORDS);
    if (!sheet) return { success: false, error: 'ไม่พบชีทข้อมูล' };

    var data = sheet.getDataRange().getValues();
    if (data.length <= 1) return { success: false, error: 'ยังไม่มีข้อมูลในระบบ' };

    var report = [];
    var totalRevenue = 0;
    var totalUnits = 0;
    var totalElecAmount = 0;
    var totalWaterAmount = 0;
    var totalCommonAmount = 0;
    
    var authorityWater = 0;
    var authorityElec = 0;
    var billFound = false;
    var notes = [];

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var rowMonth = formatBillingMonth_(row[1]);  // 🛠️ [FIX] แปลงค่าจาก Sheet ให้ตรงกับค่าจาก Dropdown
      if (rowMonth === billingMonth) {
        // Grab authority bills from the first matching row found
        if (!billFound) {
          authorityWater = parseFloat(row[3]) || 0;
          authorityElec = parseFloat(row[4]) || 0;
          billFound = true;
        }

        var memberName = row[8];
        var isWaterOff = (row[16] === false || row[16] === 'OFF' || row[16] === 'FALSE');
        var isElecOff = (row[17] === false || row[17] === 'OFF' || row[17] === 'FALSE');
        var isCommonOff = (row[18] === false || row[18] === 'OFF' || row[18] === 'FALSE');

        if (isWaterOff || isElecOff || isCommonOff) {
          var noteParts = [];
          if (isElecOff) noteParts.push('ค่าไฟ');
          if (isCommonOff) noteParts.push('ค่าไฟส่วนกลาง');
          if (isWaterOff) noteParts.push('ค่าน้ำ');
          notes.push(`${memberName} ไม่คิด${noteParts.join('และ')}`);
        }

        var record = {
          id: row[7],
          name: memberName,
          water: parseFloat(row[9]) || 0,
          roomElec: parseFloat(row[13]) || 0,
          commonElec: parseFloat(row[14]) || 0,
          total: parseFloat(row[15]) || 0,
          meterBefore: row[10],
          meterAfter: row[11],
          units: row[12]
        };
        
        report.push(record);
        totalRevenue += record.total;
        totalUnits += parseFloat(record.units) || 0;
        totalElecAmount += record.roomElec;
        totalWaterAmount += record.water;
        totalCommonAmount += record.commonElec;
      }
    }

    if (report.length === 0) return { success: false, error: 'ไม่พบข้อมูลของเดือน ' + billingMonth };

    return {
      success: true,
      billingMonth: billingMonth,
      report: report,
      summary: {
        totalRevenue: totalRevenue,
        totalUnits: totalUnits,
        totalElecAmount: totalElecAmount,
        totalWaterAmount: totalWaterAmount,
        totalCommonAmount: totalCommonAmount,
        authorityWater: authorityWater,
        authorityElec: authorityElec,
        staffName: staffName
      },
      notes: notes
    };

  } catch (e) {
    Logger.log('getMonthlyReportData Error: ' + e.toString());
    return { success: false, error: 'ระบบขัดข้อง: ' + e.message };
  }
}

/**
 * formatBillingMonth_(dateOrStr) - Helper สำหรับแปลงค่าเดือนให้เป็น Format เดียวกัน (มกราคม 2567)
 */
function formatBillingMonth_(val) {
  if (!val) return '';
  if (val instanceof Date) {
    var thaiMonths = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    return thaiMonths[val.getMonth()] + " " + (val.getFullYear() + 543);
  }
  return String(val).trim();
}

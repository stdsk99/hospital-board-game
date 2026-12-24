/**
 * รับผลจากเกมโรงพยาบาลจำลอง แล้วเพิ่มเป็นแถวใหม่ในชีตแรกของไฟล์นี้
 * วิธีติดตั้ง: ส่วนขยาย > Apps Script > วางโค้ดนี้ > บันทึก
 * > ทำให้ใช้งานได้ > การทำให้ใช้งานได้รายการใหม่ > เว็บแอป
 *   ดำเนินการในฐานะ: ฉัน   ผู้มีสิทธิ์เข้าถึง: ทุกคน
 * แล้วคัดลอกลิงก์ที่ลงท้ายด้วย /exec ไปวางในหน้าสำหรับอาจารย์ของเกม
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var data = JSON.parse(e.postData.contents);
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (!Array.isArray(data.head) || !Array.isArray(data.rows)) throw new Error('ข้อมูลไม่ถูกรูปแบบ');
    if (sheet.getLastRow() === 0) sheet.appendRow(data.head.map(String));
    data.rows.slice(0, 10).forEach(function (row) {
      // บันทึกเป็นข้อความหรือตัวเลขเท่านั้น และกันไม่ให้ขึ้นต้นด้วยเครื่องหมายสูตร
      sheet.appendRow(row.slice(0, 30).map(function (v) {
        if (typeof v === 'number') return v;
        var s = String(v).slice(0, 100);
        return /^[=+\-@]/.test(s) ? "'" + s : s;
      }));
    });
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

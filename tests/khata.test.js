'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../khata-core');

test('7-day rolling account store and pruning', () => {
  const today = '2026-11-28';
  const days = K.getSevenDayWindow(today);
  assert.equal(days.length, 7);
  assert.equal(days[0], '2026-11-22');
  assert.equal(days[6], '2026-11-28');

  const db = K.createDefaultDb();
  K.addKhataRow(
    db,
    { date: '2026-11-22', personName: 'A', purpose: 'Dues Jama', flowType: 'cash_in', amount: 200 },
    today
  );
  db.rows.push({
    id: 'K-99',
    date: '2026-11-21',
    personName: 'Old',
    flowType: 'cash_in',
    amount: 500
  });

  const pruned = K.pruneOlderThan7Days(db, today);
  assert.equal(pruned, 1);
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].personName, 'A');
});

test('Custom purpose, Cash+Paytm split payment, stock minus & CSV/HTML export', () => {
  const today = '2026-11-28';
  const db = K.createDefaultDb();
  const findPart = (id) => db.parts.find((p) => p.id === id);

  // Add custom article and increase stock
  const charger = K.addPart(db, 'EV Charger', 10, 1500);
  K.increasePartStock(db, charger.id, 15);
  assert.equal(charger.stock, 25);

  // Edit pre-added or newly added part (fix mistaken stock/name/price) & delete part
  K.updatePart(db, charger.id, { name: 'Fast EV Charger', stock: 12, used: 1, price: 1650 });
  assert.equal(charger.name, 'Fast EV Charger');
  assert.equal(charger.stock, 12);
  assert.equal(charger.used, 1);
  assert.equal(charger.price, 1650);

  // Delete a pre-added part (Clutch) and the added part
  K.deletePart(db, 'part-clutch');
  assert.equal(findPart('part-clutch'), undefined);
  K.deletePart(db, charger.id);
  assert.equal(findPart(charger.id), undefined);

  // A came for Seat Repair: ₹200 Cash + ₹600 Paytm (split_in) + 1 Seat used (40 -> 39)
  const aRow = K.addKhataRow(
    db,
    {
      date: today,
      personName: 'A',
      purpose: 'Seat cover + foam custom repair',
      flowType: 'split_in',
      cashAmount: 200,
      paytmAmount: 600,
      partsUsed: [{ partId: 'part-seats', qty: 1 }]
    },
    today
  );
  assert.equal(aRow.amount, 800);
  assert.equal(aRow.cashIn, 200);
  assert.equal(aRow.paytmIn, 600);
  assert.equal(findPart('part-seats').stock, 39);

  // B comes for Wheel; accountant adds row first then taps -1 Part Use
  const bRow = K.addKhataRow(
    db,
    {
      date: today,
      personName: 'B',
      purpose: 'Tire / Wheel Change',
      flowType: 'paytm_in',
      amount: 1200
    },
    today
  );
  K.addPartToRow(db, bRow.id, 'part-wheels', 1);
  assert.equal(findPart('part-wheels').stock, 69);

  // C took ₹50 cash
  K.addKhataRow(
    db,
    {
      date: today,
      personName: 'C',
      purpose: 'Chai paani kharch',
      flowType: 'cash_out',
      amount: 50
    },
    today
  );

  // Check totals: Cash Aaya = 200, Cash Diya = 50, Net Cash = 150, Paytm = 600 + 1200 = 1800
  const s = K.getDaySummary(db, today);
  assert.equal(s.cashIn, 200);
  assert.equal(s.cashOut, 50);
  assert.equal(s.netCash, 150);
  assert.equal(s.paytmIn, 1800);
  assert.equal(s.partsUsedCount, 2);

  const html = K.buildDayKhataHtml(db, today);
  assert.ok(html.includes('Cash ₹200 + Paytm ₹600'));
  assert.ok(html.includes('Seat cover + foam custom repair'));

  const csv = K.buildDayKhataCsv(db, today);
  assert.ok(csv.includes('200,600,0,0,800'));

  // Delete B's row restores Wheel stock
  K.deleteKhataRow(db, bRow.id);
  assert.equal(findPart('part-wheels').stock, 70);
});

test('Manual text entry for parts, payment modes, and inline row editing', () => {
  const today = '2026-11-28';
  const db = K.createDefaultDb();

  // Manual typed part matching stock by name ("brakes") + custom typed part ("Brake Wire")
  const row1 = K.addKhataRow(
    db,
    {
      date: today,
      time: '11:10 AM',
      personName: 'D',
      purpose: 'Full Brake Wiring',
      flowType: 'GPay',
      amount: 550,
      partsUsed: [
        { partName: 'brakes', qty: 1 },
        { partName: 'Brake Wire', qty: 2 }
      ]
    },
    today
  );
  assert.equal(row1.time, '11:10 AM');
  assert.equal(row1.flowType, 'paytm_in');
  assert.equal(row1.modeLabel, 'GPay');
  assert.equal(row1.partsUsed.length, 2);
  assert.equal(db.parts.find((p) => p.id === 'part-brakes').stock, 31);

  // Manual custom mode like "Bank Transfer" does not pollute Cash in drawer
  const row2 = K.addKhataRow(
    db,
    {
      date: today,
      personName: 'F',
      purpose: 'Battery Check',
      flowType: 'Bank Transfer',
      amount: 300
    },
    today
  );
  assert.equal(row2.flowType, 'other_in');
  assert.equal(K.getDaySummary(db, today).netCash, 0);

  // Inline row edit updates person, mode, and amounts
  K.updateKhataRow(db, row2.id, {
    personName: 'F Updated',
    flowType: 'Cash Aaya (+)',
    amount: 350,
    note: 'Edited manually'
  });
  assert.equal(row2.personName, 'F Updated');
  assert.equal(row2.cashIn, 350);
  assert.equal(K.getDaySummary(db, today).netCash, 350);

  // Add a custom manual part directly onto an existing row
  K.addPartToRow(db, row2.id, 'Indicator Bulb', 1);
  assert.equal(row2.partsUsed[0].partName, 'Indicator Bulb');

  // Manager took ₹60 for breakfast with "No (Koi Part Nahi)" -> zero parts recorded, stock untouched
  const breakfastRow = K.addKhataRow(
    db,
    {
      date: today,
      personName: 'Manager',
      purpose: 'Breakfast',
      flowType: 'Cash Diya / Liya (-)',
      amount: 60,
      partsUsed: [{ partName: 'No (Koi Part Nahi)', qty: 1 }]
    },
    today
  );
  assert.equal(breakfastRow.partsUsed.length, 0);
  assert.equal(breakfastRow.cashOut, 60);
});

test('1-Month Staff Attendance (In/Out 9-hr calculation), Auto Salary Deduction Calculator & Slip/CSV', () => {
  const today = '2026-11-28';
  const db = K.createDefaultDb();

  const mohan = K.addStaff(db, 'Mohan', 'Helper', 0);
  assert.equal(db.staff.length, 3);

  // Day 1 (today): 09:30 to 18:00 => 8.5 hrs (0.5h short of 9h)
  const rec1 = K.markAttendance(
    db,
    today,
    mohan.id,
    { status: 'P', inTime: '09:30', outTime: '18:00' },
    today
  );
  assert.equal(rec1.status, 'P');
  assert.equal(rec1.inDisplay, '09:30 AM');
  assert.equal(rec1.outDisplay, '06:00 PM');
  assert.equal(rec1.workedHours, 8.5);

  // Day 2..8 (7 days): full 9 hrs each (09:00 to 18:00 = 9h), except Day 2 has 10h (capped at 9h by default)
  K.markAttendance(db, K.addDays(today, -1), mohan.id, { status: 'P', inTime: '09:00', outTime: '19:00' }, today);
  for (let i = 2; i <= 7; i += 1) {
    K.markAttendance(db, K.addDays(today, -i), mohan.id, { status: 'P', inTime: '09:00', outTime: '18:00' }, today);
  }
  // Day 9 (8 days ago): Absent (0h)
  const recAbs = K.markAttendance(db, K.addDays(today, -8), mohan.id, { status: 'A' }, today);
  assert.equal(recAbs.status, 'A');

  // Exit time before In time throws error
  assert.throws(() => {
    K.markAttendance(db, today, mohan.id, { status: 'P', inTime: '18:00', outTime: '09:00' }, today);
  }, /Exit Time/);

  // Older than 31 days gets pruned
  db.attendance['2026-10-15'] = { [mohan.id]: { status: 'P', inTime: '09:00', outTime: '18:00', workedHours: 9 } };
  const pruned = K.pruneAttendanceOlderThan1Month(db, today);
  assert.equal(pruned, 1);
  assert.equal(db.attendance['2026-10-15'], undefined);

  // 9-day Salary Calculation with ₹9,000/month:
  // Full 9 days = 9 * (9000/30) = ₹2,700 (81 expected hrs).
  // Counted hrs (capped 9h/day) = 8.5 + (7 * 9) + 0 = 71.5 hrs (shortfall 9.5 hrs).
  // Payable = 71.5 * (9000 / 30 / 9) = 71.5 * 33.3333... = ₹2383.33, Deduction = ₹316.67
  const sal = K.calculateSalaryForPeriod(db, {
    fromDate: K.addDays(today, -8),
    toDate: today,
    salariesByStaffId: { [mohan.id]: 9000 },
    todayStr: today
  });
  assert.equal(sal.periodDays, 9);
  assert.equal(sal.expectedPeriodHours, 81);
  const mohanSal = sal.rows.find((r) => r.staff.id === mohan.id);
  assert.equal(mohanSal.presentDays, 8);
  assert.equal(mohanSal.absentDays, 1);
  assert.equal(mohanSal.countedHours, 71.5);
  assert.equal(mohanSal.shortfallHours, 9.5);
  assert.equal(mohanSal.fullPeriodSalary, 2700);
  assert.equal(mohanSal.payableSalary, 2383.33);
  assert.equal(mohanSal.deductionAmount, 316.67);

  // With overtime enabled, Day 2's 10h counts fully => 72.5 hrs
  const salOt = K.calculateSalaryForPeriod(db, {
    fromDate: K.addDays(today, -8),
    toDate: today,
    salariesByStaffId: { [mohan.id]: 9000 },
    includeOvertime: true,
    todayStr: today
  });
  assert.equal(salOt.rows.find((r) => r.staff.id === mohan.id).countedHours, 72.5);

  const slipHtml = K.buildSalarySlipHtml(mohanSal, sal.fromDate, sal.toDate);
  assert.ok(slipHtml.includes('Mohan'));
  assert.ok(slipHtml.includes('₹2383.33'));

  const csv = K.buildAttendanceCsv(db, today);
  assert.ok(csv.includes('HRK Merchants EV Scooty - 1 Month Staff Attendance'));
  assert.ok(csv.includes('09:30 AM-06:00 PM (8.5h)'));
  assert.ok(csv.includes('Absent'));
});

test('Anti-cheat live punchAttendanceNow, renameStaff & removeStaff', () => {
  const db = K.createDefaultDb();
  const rajuId = db.staff[0].id;

  // Rename staff
  K.renameStaff(db, rajuId, 'Raju Kumar');
  assert.equal(db.staff[0].name, 'Raju Kumar');
  assert.throws(() => K.renameStaff(db, rajuId, 'Suresh'), /pehle se list me hai/);

  // Live Check In at 10:30 AM
  const tIn = new Date(2026, 10, 29, 10, 30, 0);
  const punchIn = K.punchAttendanceNow(db, rajuId, 'in', tIn);
  assert.equal(punchIn.inDisplay, '10:30 AM');
  assert.equal(punchIn.workedHours, null);

  // Attempting to overwrite In Time throws error
  assert.throws(
    () => K.punchAttendanceNow(db, rajuId, 'in', new Date(2026, 10, 29, 9, 0, 0)),
    /lock hai/
  );

  // Live Exit at 06:00 PM => 7.5 hrs
  const tOut = new Date(2026, 10, 29, 18, 0, 0);
  const punchOut = K.punchAttendanceNow(db, rajuId, 'out', tOut);
  assert.equal(punchOut.outDisplay, '06:00 PM');
  assert.equal(punchOut.workedHours, 7.5);

  // Remove suspended staff
  K.removeStaff(db, rajuId);
  assert.equal(db.staff.find((s) => s.id === rajuId), undefined);
  assert.equal(db.attendance['2026-11-29'][rajuId], undefined);
});

test('Multi-device mergeDatabases merges Khata rows, stock updates, deletions, and attendance without conflicts', () => {
  const today = '2026-11-30';
  const devA = K.createDefaultDb();
  const devB = K.createDefaultDb();

  // Device A adds a Khata row, updates Wheels stock, and deletes Clutch
  const rowA = K.addKhataRow(
    devA,
    { date: today, personName: 'A', purpose: 'Seat Repair', flowType: 'cash_in', amount: 500 },
    today
  );
  K.updatePart(devA, 'part-wheels', { stock: 60 });
  K.deletePart(devA, 'part-clutch');

  // Device B adds a different Khata row and marks Suresh Present
  const rowB = K.addKhataRow(
    devB,
    { date: today, personName: 'B', purpose: 'Breakfast', flowType: 'cash_out', amount: 100 },
    today
  );
  K.markAttendance(devB, today, 'staff-2', { status: 'P', inTime: '10:00', outTime: '19:00' }, today);

  const merged = K.mergeDatabases(devA, devB, today);
  assert.equal(merged.rows.length, 2);
  assert.ok(merged.rows.some((r) => r.id === rowA.id));
  assert.ok(merged.rows.some((r) => r.id === rowB.id));
  assert.equal(merged.parts.find((p) => p.id === 'part-wheels').stock, 60);
  assert.equal(merged.parts.find((p) => p.id === 'part-clutch'), undefined);
  assert.equal(merged.attendance[today]['staff-2'].workedHours, 9);
});

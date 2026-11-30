(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HRKKhata = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function getLocalDateString(dateObj) {
    const d = dateObj || new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function addDays(dateStr, deltaDays) {
    const parts = String(dateStr).split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() + deltaDays);
    return getLocalDateString(d);
  }

  function getDateWindow(todayStr, numDays) {
    const end = /^\d{4}-\d{2}-\d{2}$/.test(String(todayStr || ''))
      ? String(todayStr)
      : getLocalDateString();
    const days = [];
    for (let i = numDays - 1; i >= 0; i -= 1) {
      days.push(addDays(end, -i));
    }
    return days;
  }

  function getSevenDayWindow(todayStr) {
    return getDateWindow(todayStr, 7);
  }

  function getOneMonthWindow(todayStr) {
    return getDateWindow(todayStr, 30);
  }

  function roundMoney(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) return 0;
    return Math.round(num * 100) / 100;
  }

  function toPositiveInt(value, label) {
    const num = Number(value);
    if (!Number.isInteger(num) || num <= 0) {
      throw new Error(`${label} 1 ya usse zyada hona chahiye.`);
    }
    return num;
  }

  function toNonNegativeInt(value, label) {
    const num = Number(value);
    if (!Number.isInteger(num) || num < 0) {
      throw new Error(`${label} 0 ya usse zyada hona chahiye.`);
    }
    return num;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function ensureDeletedMap(db) {
    db.deletedIds = db.deletedIds && typeof db.deletedIds === 'object' ? db.deletedIds : {};
    db.deletedIds.rows = db.deletedIds.rows && typeof db.deletedIds.rows === 'object' ? db.deletedIds.rows : {};
    db.deletedIds.parts = db.deletedIds.parts && typeof db.deletedIds.parts === 'object' ? db.deletedIds.parts : {};
    db.deletedIds.staff = db.deletedIds.staff && typeof db.deletedIds.staff === 'object' ? db.deletedIds.staff : {};
    return db.deletedIds;
  }

  function createDefaultDb() {
    const baseTs = 0; // base starter items yield to any user edits on any device
    return {
      version: 5,
      nextRowNo: 1,
      updatedAt: baseTs,
      deletedIds: { rows: {}, parts: {}, staff: {} },
      parts: [
        { id: 'part-wheels', name: 'Wheels', stock: 70, used: 0, price: 1200, updatedAt: baseTs },
        { id: 'part-seats', name: 'Seats', stock: 40, used: 0, price: 850, updatedAt: baseTs },
        { id: 'part-brakes', name: 'Brakes', stock: 32, used: 0, price: 350, updatedAt: baseTs },
        { id: 'part-clutch', name: 'Clutch', stock: 15, used: 0, price: 650, updatedAt: baseTs },
        { id: 'part-bearing', name: 'Bearing', stock: 24, used: 0, price: 180, updatedAt: baseTs }
      ],
      rows: [],
      staff: [
        { id: 'staff-1', name: 'Raju', role: 'Mechanic', monthlySalary: 0, updatedAt: baseTs },
        { id: 'staff-2', name: 'Suresh', role: 'Mechanic', monthlySalary: 0, updatedAt: baseTs }
      ],
      attendance: {} // { 'YYYY-MM-DD': { 'staff-1': { status, inTime, outTime, ... } } }
    };
  }

  function pruneOlderThan7Days(db, todayStr) {
    const valid = new Set(getSevenDayWindow(todayStr));
    const before = (db.rows || []).length;
    db.rows = (db.rows || []).filter((r) => valid.has(r.date));
    return before - db.rows.length;
  }

  function pruneAttendanceOlderThan1Month(db, todayStr) {
    db.staff = Array.isArray(db.staff) ? db.staff : [];
    db.attendance = db.attendance && typeof db.attendance === 'object' ? db.attendance : {};
    const valid = new Set(getDateWindow(todayStr, 31));
    let removed = 0;
    for (const dateKey of Object.keys(db.attendance)) {
      if (!valid.has(dateKey)) {
        delete db.attendance[dateKey];
        removed += 1;
      }
    }
    return removed;
  }

  // ---- PARTS STOCK ----
  function addPart(db, nameInput, qtyInput, priceInput) {
    const name = String(nameInput || '').trim();
    if (!name) throw new Error('Part ka naam likho.');
    const clash = db.parts.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (clash) {
      throw new Error(`"${clash.name}" pehle se list me hai. Uske aage "+ Qty" se stock badhao.`);
    }
    const stock = toNonNegativeInt(qtyInput ?? 0, 'Quantity');
    const price = roundMoney(priceInput ?? 0);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 18);
    const part = {
      id: `part-${slug || 'item'}-${Math.random().toString(16).slice(2, 6)}`,
      name,
      stock,
      used: 0,
      price,
      updatedAt: Date.now()
    };
    db.parts.push(part);
    db.updatedAt = Date.now();
    return part;
  }

  function increasePartStock(db, partId, addQty, newPrice) {
    const part = db.parts.find((p) => p.id === partId);
    if (!part) throw new Error('Part nahi mila.');
    const qty = toPositiveInt(addQty, 'Add quantity');
    part.stock += qty;
    if (newPrice !== undefined && newPrice !== '' && newPrice !== null) {
      part.price = roundMoney(newPrice);
    }
    part.updatedAt = Date.now();
    db.updatedAt = part.updatedAt;
    return part;
  }

  function usePartDirect(db, partId, qtyInput) {
    const part = db.parts.find((p) => p.id === partId);
    if (!part) throw new Error('Part nahi mila.');
    const qty = toPositiveInt(qtyInput ?? 1, 'Use quantity');
    if (part.stock < qty) {
      throw new Error(`Stock kam hai! "${part.name}" sirf ${part.stock} bache hain.`);
    }
    part.stock -= qty;
    part.used += qty;
    part.updatedAt = Date.now();
    db.updatedAt = part.updatedAt;
    return part;
  }

  function updatePart(db, partId, payload) {
    const part = db.parts.find((p) => p.id === partId);
    if (!part) throw new Error('Part nahi mila.');

    if (payload.name !== undefined) {
      const nextName = String(payload.name || '').trim();
      if (!nextName) throw new Error('Part ka naam khali nahi ho sakta.');
      const clash = db.parts.find(
        (p) => p.id !== partId && p.name.toLowerCase() === nextName.toLowerCase()
      );
      if (clash) throw new Error(`"${clash.name}" pehle se list me hai.`);
      part.name = nextName;
    }
    if (payload.stock !== undefined) {
      part.stock = toNonNegativeInt(payload.stock, 'Stock');
    }
    if (payload.used !== undefined) {
      part.used = toNonNegativeInt(payload.used, 'Used quantity');
    }
    if (payload.price !== undefined) {
      part.price = roundMoney(payload.price);
    }
    part.updatedAt = Date.now();
    db.updatedAt = part.updatedAt;
    return part;
  }

  function deletePart(db, partId) {
    const idx = db.parts.findIndex((p) => p.id === partId);
    if (idx === -1) throw new Error('Part nahi mila.');
    const [removed] = db.parts.splice(idx, 1);
    const del = ensureDeletedMap(db);
    del.parts[partId] = Date.now();
    db.updatedAt = del.parts[partId];
    return removed;
  }

  // ---- KHATA SHEET ----
  function classifyFlowInput(flowInput, isSplitValues) {
    const raw = String(flowInput || '').trim();
    const low = raw.toLowerCase();

    if (
      ['cash_in', 'paytm_in', 'split_in', 'cash_out', 'udhar', 'other_in'].includes(low)
    ) {
      return { flowType: low, modeLabel: '' };
    }
    if (isSplitValues || low.includes('dono') || low.includes('split') || (low.includes('cash') && low.includes('paytm'))) {
      return { flowType: 'split_in', modeLabel: raw };
    }
    if (low.includes('diya') || low.includes('liya') || low.includes('kharch') || low.includes('out') || low.includes('expense')) {
      return { flowType: 'cash_out', modeLabel: raw };
    }
    if (low.includes('udhar') || low.includes('baaki') || low.includes('due') || low.includes('pending')) {
      return { flowType: 'udhar', modeLabel: raw };
    }
    if (low.includes('paytm') || low.includes('upi') || low.includes('gpay') || low.includes('phonepe')) {
      return { flowType: 'paytm_in', modeLabel: raw };
    }
    if (low === '' || low.includes('cash')) {
      return { flowType: 'cash_in', modeLabel: raw };
    }
    // Custom manual mode like "Card", "Bank Transfer", "Cheque", etc.
    return { flowType: 'other_in', modeLabel: raw };
  }

  function resolveRowAmounts(payload) {
    const hasSplitInputs =
      (Number(payload.cashAmount) > 0 && Number(payload.paytmAmount) > 0) ||
      String(payload.flowType || '').trim().toLowerCase() === 'split_in';
    const { flowType, modeLabel } = classifyFlowInput(payload.flowType, hasSplitInputs);

    if (flowType === 'split_in') {
      const cashIn = roundMoney(payload.cashAmount ?? 0);
      const paytmIn = roundMoney(payload.paytmAmount ?? 0);
      const total = roundMoney(cashIn + paytmIn);
      if (total <= 0) {
        throw new Error('Cash aur Paytm dono milakar 0 se zyada rupaye likho.');
      }
      return { flowType, modeLabel, amount: total, cashIn, paytmIn, cashOut: 0, udharAmount: 0, otherIn: 0 };
    }

    const amount = roundMoney(payload.amount ?? 0);
    if (amount <= 0) throw new Error('Rupaye (Amount) 0 se zyada likho.');

    return {
      flowType,
      modeLabel,
      amount,
      cashIn: flowType === 'cash_in' ? amount : 0,
      paytmIn: flowType === 'paytm_in' ? amount : 0,
      cashOut: flowType === 'cash_out' ? amount : 0,
      udharAmount: flowType === 'udhar' ? amount : 0,
      otherIn: flowType === 'other_in' ? amount : 0
    };
  }

  function addKhataRow(db, payload, todayStr) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(payload.date || ''))
      ? String(payload.date)
      : todayStr || getLocalDateString();

    const validWindow = getSevenDayWindow(todayStr || getLocalDateString());
    if (!validWindow.includes(date)) {
      throw new Error(`Sirf pichle 7 din (${validWindow[0]} se ${validWindow[6]}) ka Khata save ho sakta hai.`);
    }

    const personName = String(payload.personName || '').trim();
    if (!personName) throw new Error('Naam (Kisne diya/liya) likhna zaroori hai.');

    const purpose = String(payload.purpose || '').trim() || 'General Work';
    const money = resolveRowAmounts(payload);

    const partsUsed = Array.isArray(payload.partsUsed) ? payload.partsUsed : [];
    const normalizedParts = [];
    const customParts = [];
    const qtyByPart = new Map();

    const NO_PART_VALUES = new Set(['no', 'none', 'nahi', 'koi part nahi', 'no (koi part nahi)', '-']);

    for (const item of partsUsed) {
      if (!item) continue;
      const qty = toPositiveInt(item.qty ?? 1, 'Part quantity');
      let matchedPart = null;
      if (item.partId) {
        matchedPart = db.parts.find((p) => p.id === item.partId);
        if (!matchedPart) throw new Error('Selected part stock me nahi mila.');
      } else if (item.partName) {
        const cleanName = String(item.partName).trim();
        if (!cleanName || NO_PART_VALUES.has(cleanName.toLowerCase())) continue;
        matchedPart = db.parts.find((p) => p.name.toLowerCase() === cleanName.toLowerCase()) || null;
        if (!matchedPart) {
          customParts.push({
            partId: null,
            partName: cleanName,
            qty,
            price: 0,
            isCustom: true
          });
          continue;
        }
      } else {
        continue;
      }
      qtyByPart.set(matchedPart.id, (qtyByPart.get(matchedPart.id) || 0) + qty);
    }

    for (const [partId, totalQty] of qtyByPart.entries()) {
      const part = db.parts.find((p) => p.id === partId);
      if (part.stock < totalQty) {
        throw new Error(`"${part.name}" stock me sirf ${part.stock} bache hain, ${totalQty} nahi nikal sakte.`);
      }
    }

    for (const [partId, totalQty] of qtyByPart.entries()) {
      const part = db.parts.find((p) => p.id === partId);
      part.stock -= totalQty;
      part.used += totalQty;
      normalizedParts.push({
        partId: part.id,
        partName: part.name,
        qty: totalQty,
        price: part.price,
        isCustom: false
      });
    }

    const nowTs = Date.now();
    const uidSuffix = Math.random().toString(36).slice(2, 5).toUpperCase();
    const row = {
      id: `K-${nowTs.toString(36).slice(-4).toUpperCase()}${uidSuffix}`,
      date,
      time: String(payload.time || '').trim() || new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      personName,
      purpose,
      flowType: money.flowType,
      modeLabel: money.modeLabel || '',
      amount: money.amount,
      cashIn: money.cashIn,
      paytmIn: money.paytmIn,
      cashOut: money.cashOut,
      udharAmount: money.udharAmount,
      otherIn: money.otherIn,
      partsUsed: [...normalizedParts, ...customParts],
      note: String(payload.note || '').trim(),
      staffName: String(payload.staffName || '').trim(),
      createdAt: nowTs,
      updatedAt: nowTs
    };
    db.nextRowNo = (db.nextRowNo || 1) + 1;
    db.updatedAt = nowTs;
    db.rows.unshift(row);
    return row;
  }

  function updateKhataRow(db, rowId, payload) {
    const row = db.rows.find((r) => r.id === rowId);
    if (!row) throw new Error('Khata row nahi mili.');

    const personName = String(payload.personName ?? row.personName).trim();
    if (!personName) throw new Error('Naam khali nahi ho sakta.');

    const purpose = String(payload.purpose ?? row.purpose).trim() || 'General Work';
    const money = resolveRowAmounts({
      flowType: payload.flowType !== undefined ? payload.flowType : row.modeLabel || row.flowType,
      amount: payload.amount !== undefined ? payload.amount : row.amount,
      cashAmount: payload.cashAmount !== undefined ? payload.cashAmount : row.cashIn,
      paytmAmount: payload.paytmAmount !== undefined ? payload.paytmAmount : row.paytmIn
    });

    row.personName = personName;
    row.purpose = purpose;
    row.flowType = money.flowType;
    row.modeLabel = money.modeLabel || '';
    row.amount = money.amount;
    row.cashIn = money.cashIn;
    row.paytmIn = money.paytmIn;
    row.cashOut = money.cashOut;
    row.udharAmount = money.udharAmount;
    row.otherIn = money.otherIn;
    if (payload.note !== undefined) row.note = String(payload.note).trim();
    if (payload.time !== undefined && String(payload.time).trim()) row.time = String(payload.time).trim();
    row.updatedAt = Date.now();
    db.updatedAt = row.updatedAt;
    return row;
  }

  function addPartToRow(db, rowId, partIdOrName, qtyInput) {
    const row = db.rows.find((r) => r.id === rowId);
    if (!row) throw new Error('Khata row nahi mili.');
    const raw = String(partIdOrName || '').trim();
    if (!raw) throw new Error('Part ka naam ya selection likho.');

    const qty = toPositiveInt(qtyInput ?? 1, 'Part quantity');
    const part =
      db.parts.find((p) => p.id === raw) ||
      db.parts.find((p) => p.name.toLowerCase() === raw.toLowerCase()) ||
      null;

    row.partsUsed = row.partsUsed || [];

    if (part) {
      if (part.stock < qty) {
        throw new Error(`"${part.name}" sirf ${part.stock} bache hain.`);
      }
      part.stock -= qty;
      part.used += qty;
      part.updatedAt = Date.now();
      const existing = row.partsUsed.find((p) => p.partId === part.id);
      if (existing) {
        existing.qty += qty;
      } else {
        row.partsUsed.push({
          partId: part.id,
          partName: part.name,
          qty,
          price: part.price,
          isCustom: false
        });
      }
      row.updatedAt = Date.now();
      db.updatedAt = row.updatedAt;
      return { row, part };
    }

    // Manual custom part not in stock sheet
    const existingCustom = row.partsUsed.find(
      (p) => !p.partId && p.partName.toLowerCase() === raw.toLowerCase()
    );
    if (existingCustom) {
      existingCustom.qty += qty;
    } else {
      row.partsUsed.push({
        partId: null,
        partName: raw,
        qty,
        price: 0,
        isCustom: true
      });
    }
    row.updatedAt = Date.now();
    db.updatedAt = row.updatedAt;
    return { row, part: { name: raw, stock: null } };
  }

  function deleteKhataRow(db, rowId) {
    const idx = db.rows.findIndex((r) => r.id === rowId);
    if (idx === -1) throw new Error('Row nahi mili.');
    const [removed] = db.rows.splice(idx, 1);
    const ts = Date.now();
    const del = ensureDeletedMap(db);
    del.rows[rowId] = ts;

    for (const item of removed.partsUsed || []) {
      const part = db.parts.find((p) => p.id === item.partId);
      if (part) {
        part.stock += item.qty;
        part.used = Math.max(0, part.used - item.qty);
        part.updatedAt = ts;
      }
    }
    db.updatedAt = ts;
    return removed;
  }

  function getRowBreakdown(r) {
    if (
      r.cashIn !== undefined ||
      r.paytmIn !== undefined ||
      r.cashOut !== undefined ||
      r.udharAmount !== undefined
    ) {
      return {
        cashIn: r.cashIn || 0,
        paytmIn: r.paytmIn || 0,
        cashOut: r.cashOut || 0,
        udharAmount: r.udharAmount || 0
      };
    }
    return {
      cashIn: r.flowType === 'cash_in' ? r.amount || 0 : 0,
      paytmIn: r.flowType === 'paytm_in' ? r.amount || 0 : 0,
      cashOut: r.flowType === 'cash_out' ? r.amount || 0 : 0,
      udharAmount: r.flowType === 'udhar' ? r.amount || 0 : 0
    };
  }

  function getDaySummary(db, dateStr) {
    const rows = (db.rows || []).filter((r) => r.date === dateStr);
    let cashIn = 0;
    let cashOut = 0;
    let paytmIn = 0;
    let udhar = 0;
    let partsUsedCount = 0;

    for (const r of rows) {
      const b = getRowBreakdown(r);
      cashIn += b.cashIn;
      cashOut += b.cashOut;
      paytmIn += b.paytmIn;
      udhar += b.udharAmount;

      for (const p of r.partsUsed || []) {
        partsUsedCount += p.qty || 0;
      }
    }

    return {
      date: dateStr,
      rows,
      count: rows.length,
      cashIn: roundMoney(cashIn),
      cashOut: roundMoney(cashOut),
      netCash: Math.round((cashIn - cashOut) * 100) / 100,
      paytmIn: roundMoney(paytmIn),
      udhar: roundMoney(udhar),
      partsUsedCount
    };
  }

  function flowLabel(rowOrType) {
    const flowType = typeof rowOrType === 'string' ? rowOrType : rowOrType.flowType;
    const custom = typeof rowOrType === 'object' && rowOrType && rowOrType.modeLabel ? rowOrType.modeLabel : '';
    if (flowType === 'cash_in') return custom || 'Cash Aaya (+)';
    if (flowType === 'paytm_in') return custom || 'Paytm Aaya (+)';
    if (flowType === 'split_in') {
      if (typeof rowOrType === 'object' && rowOrType) {
        return `Cash ₹${rowOrType.cashIn || 0} + Paytm ₹${rowOrType.paytmIn || 0}`;
      }
      return 'Cash + Paytm Dono';
    }
    if (flowType === 'cash_out') return custom || 'Cash Diya / Kharch (-)';
    if (flowType === 'other_in') return custom || 'Other Payment';
    return custom || 'Udhar / Baaki';
  }

  // ---- 1-MONTH STAFF ATTENDANCE (9-Hr Shift + In/Out Time + Auto Salary Calculator) ----
  const STANDARD_SHIFT_HOURS = 9;
  const STANDARD_MONTH_DAYS = 30;

  function addStaff(db, nameInput, roleInput, monthlySalaryInput) {
    db.staff = Array.isArray(db.staff) ? db.staff : [];
    const name = String(nameInput || '').trim();
    if (!name) throw new Error('Staff ka naam likho.');
    const clash = db.staff.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (clash) throw new Error(`"${clash.name}" pehle se staff list me hai.`);
    const ts = Date.now();
    const member = {
      id: `staff-${ts.toString(36)}-${Math.random().toString(16).slice(2, 5)}`,
      name,
      role: String(roleInput || 'Mechanic').trim() || 'Mechanic',
      monthlySalary: roundMoney(monthlySalaryInput ?? 0),
      updatedAt: ts
    };
    db.staff.push(member);
    db.updatedAt = ts;
    return member;
  }

  function renameStaff(db, staffId, newNameInput) {
    const member = (db.staff || []).find((s) => s.id === staffId);
    if (!member) throw new Error('Staff nahi mila.');
    const nextName = String(newNameInput || '').trim();
    if (!nextName) throw new Error('Staff ka naam khali nahi ho sakta.');
    const clash = db.staff.find(
      (s) => s.id !== staffId && s.name.toLowerCase() === nextName.toLowerCase()
    );
    if (clash) throw new Error(`"${clash.name}" pehle se list me hai.`);
    member.name = nextName;
    member.updatedAt = Date.now();
    db.updatedAt = member.updatedAt;
    return member;
  }

  function removeStaff(db, staffId) {
    db.staff = (db.staff || []).filter((s) => s.id !== staffId);
    const ts = Date.now();
    const del = ensureDeletedMap(db);
    del.staff[staffId] = ts;
    if (db.attendance) {
      for (const d of Object.keys(db.attendance)) {
        delete db.attendance[d][staffId];
      }
    }
    db.updatedAt = ts;
  }

  function parseTimeToMinutes(timeStr) {
    const raw = String(timeStr || '').trim();
    if (!raw) return null;
    const m24 = raw.match(/^(\d{1,2}):(\d{2})$/);
    if (m24) {
      const h = Number(m24[1]);
      const min = Number(m24[2]);
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return h * 60 + min;
    }
    const m12 = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (m12) {
      let h = Number(m12[1]);
      const min = Number(m12[2]);
      const ap = m12[3].toUpperCase();
      if (ap === 'PM' && h < 12) h += 12;
      if (ap === 'AM' && h === 12) h = 0;
      return h * 60 + min;
    }
    return null;
  }

  function formatMinutes12h(totalMins) {
    if (totalMins === null || totalMins === undefined) return '';
    let h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
  }

  function formatMinutes24h(totalMins) {
    if (totalMins === null || totalMins === undefined) return '';
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function computeWorkedHours(inTimeStr, outTimeStr) {
    const inMins = parseTimeToMinutes(inTimeStr);
    const outMins = parseTimeToMinutes(outTimeStr);
    if (inMins === null) throw new Error('Aane ka sahi time (In Time) daalo.');
    if (outMins === null) {
      return {
        inTime: formatMinutes24h(inMins),
        inDisplay: formatMinutes12h(inMins),
        outTime: '',
        outDisplay: '',
        workedHours: null
      };
    }
    if (outMins <= inMins) {
      throw new Error('Jaane ka time (Exit Time) aane ke time (In Time) ke baad ka hona chahiye.');
    }
    const hrs = Math.round(((outMins - inMins) / 60) * 100) / 100;
    return {
      inTime: formatMinutes24h(inMins),
      inDisplay: formatMinutes12h(inMins),
      outTime: formatMinutes24h(outMins),
      outDisplay: formatMinutes12h(outMins),
      workedHours: hrs
    };
  }

  function markAttendance(db, dateStr, staffId, statusOrObj, todayStr) {
    const valid = getDateWindow(todayStr || getLocalDateString(), 31);
    if (!valid.includes(dateStr)) {
      throw new Error('Attendance sirf pichle 1 mahine (31 din) ke liye save ho sakti hai.');
    }

    let status = '';
    let inTime = '';
    let outTime = '';
    if (statusOrObj && typeof statusOrObj === 'object') {
      status = String(statusOrObj.status || '').trim();
      inTime = String(statusOrObj.inTime || statusOrObj.time || '').trim();
      outTime = String(statusOrObj.outTime || '').trim();
    } else {
      status = String(statusOrObj || '').trim();
    }

    if (!['P', 'A', ''].includes(status)) {
      throw new Error('Attendance status Present (P) ya Absent (A) hona chahiye.');
    }

    db.attendance = db.attendance || {};
    db.attendance[dateStr] = db.attendance[dateStr] || {};

    const ts = Date.now();
    if (!status) {
      db.attendance[dateStr][staffId] = { deleted: true, updatedAt: ts };
      db.updatedAt = ts;
      return null;
    }

    if (status === 'P') {
      if (!inTime) {
        inTime = formatMinutes24h(new Date().getHours() * 60 + new Date().getMinutes());
      }
      const calc = computeWorkedHours(inTime, outTime);
      db.attendance[dateStr][staffId] = {
        status: 'P',
        inTime: calc.inTime,
        outTime: calc.outTime,
        inDisplay: calc.inDisplay,
        outDisplay: calc.outDisplay,
        workedHours: calc.workedHours,
        updatedAt: ts
      };
    } else {
      db.attendance[dateStr][staffId] = { status: 'A', inTime: '', outTime: '', workedHours: 0, updatedAt: ts };
    }
    db.updatedAt = ts;
    return db.attendance[dateStr][staffId];
  }

  // Anti-cheat live punch: uses ONLY the current running time (never allows backdating or editing time)
  function punchAttendanceNow(db, staffId, action, nowObj) {
    const now = nowObj || new Date();
    const todayStr = getLocalDateString(now);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const nowTime24 = formatMinutes24h(nowMins);
    const nowTime12 = formatMinutes12h(nowMins);
    const ts = now.getTime();

    db.attendance = db.attendance || {};
    db.attendance[todayStr] = db.attendance[todayStr] || {};
    const existing = normalizeAttRecord(db.attendance[todayStr][staffId]);

    if (action === 'in') {
      if (existing && existing.status === 'P' && existing.inTime) {
        throw new Error(`In Time pehle se ${existing.inDisplay} par lock hai — pichla time nahi badal sakte.`);
      }
      db.attendance[todayStr][staffId] = {
        status: 'P',
        inTime: nowTime24,
        outTime: '',
        inDisplay: nowTime12,
        outDisplay: '',
        workedHours: null,
        updatedAt: ts
      };
      db.updatedAt = ts;
      return db.attendance[todayStr][staffId];
    }

    if (action === 'out') {
      if (!existing || existing.status !== 'P' || !existing.inTime) {
        throw new Error('Pehle Check In (Abhi) karna zaroori hai.');
      }
      if (existing.outTime) {
        throw new Error(`Exit Time pehle se ${existing.outDisplay} par lock hai.`);
      }
      const inMins = parseTimeToMinutes(existing.inTime);
      let workedHours = 0;
      if (inMins !== null && nowMins > inMins) {
        workedHours = Math.round(((nowMins - inMins) / 60) * 100) / 100;
      }
      db.attendance[todayStr][staffId] = {
        status: 'P',
        inTime: existing.inTime,
        outTime: nowTime24,
        inDisplay: existing.inDisplay,
        outDisplay: nowTime12,
        workedHours,
        updatedAt: ts
      };
      db.updatedAt = ts;
      return db.attendance[todayStr][staffId];
    }

    if (action === 'absent') {
      db.attendance[todayStr][staffId] = { status: 'A', inTime: '', outTime: '', workedHours: 0, updatedAt: ts };
      db.updatedAt = ts;
      return db.attendance[todayStr][staffId];
    }

    throw new Error('Galat attendance action.');
  }

  function normalizeAttRecord(raw) {
    if (!raw || raw.deleted) return null;
    if (typeof raw === 'string') {
      if (raw === 'P' || raw === 'H') {
        return { status: 'P', inTime: '', outTime: '', inDisplay: 'Present', outDisplay: '', workedHours: null };
      }
      if (raw === 'A') return { status: 'A', inTime: '', outTime: '', inDisplay: '', outDisplay: '', workedHours: 0 };
      return null;
    }
    if (raw.status === 'P') {
      const inSrc = raw.inTime || raw.time || '';
      const inMins = parseTimeToMinutes(inSrc);
      const outMins = parseTimeToMinutes(raw.outTime || '');
      let worked = raw.workedHours !== undefined ? raw.workedHours : null;
      if (worked === null && inMins !== null && outMins !== null && outMins > inMins) {
        worked = Math.round(((outMins - inMins) / 60) * 100) / 100;
      }
      return {
        status: 'P',
        inTime: inMins !== null ? formatMinutes24h(inMins) : '',
        outTime: outMins !== null ? formatMinutes24h(outMins) : '',
        inDisplay: raw.inDisplay || (inMins !== null ? formatMinutes12h(inMins) : raw.time || 'Present'),
        outDisplay: raw.outDisplay || (outMins !== null ? formatMinutes12h(outMins) : ''),
        workedHours: worked
      };
    }
    if (raw.status === 'A') {
      return { status: 'A', inTime: '', outTime: '', inDisplay: '', outDisplay: '', workedHours: 0 };
    }
    return null;
  }

  function getMonthlyAttendanceSummary(db, todayStr) {
    const days = getOneMonthWindow(todayStr || getLocalDateString());
    const staff = db.staff || [];
    const att = db.attendance || {};

    return {
      days,
      rows: staff.map((member) => {
        let present = 0;
        let absent = 0;
        let totalHours = 0;
        const byDay = {};
        for (const d of days) {
          const rec = normalizeAttRecord(att[d] && att[d][member.id]);
          byDay[d] = rec;
          if (rec && rec.status === 'P') {
            present += 1;
            if (typeof rec.workedHours === 'number') totalHours += rec.workedHours;
          } else if (rec && rec.status === 'A') {
            absent += 1;
          }
        }
        return {
          staff: member,
          present,
          absent,
          totalHours: Math.round(totalHours * 100) / 100,
          byDay
        };
      })
    };
  }

  function getDatesInRange(fromDate, toDate) {
    const start = String(fromDate || '');
    const end = String(toDate || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
      throw new Error('Sahi From aur To date chuno.');
    }
    if (start > end) {
      throw new Error('From Date, To Date se pehle ki honi chahiye.');
    }
    const list = [];
    let cur = start;
    while (cur <= end && list.length < 35) {
      list.push(cur);
      cur = addDays(cur, 1);
    }
    return list;
  }

  function calculateSalaryForPeriod(db, options = {}) {
    const today = options.todayStr || getLocalDateString();
    const toDate = options.toDate || today;
    const fromDate = options.fromDate || addDays(toDate, -8); // default 9 days
    const includeOvertime = Boolean(options.includeOvertime);
    const salaryOverrides = options.salariesByStaffId || {};
    const days = getDatesInRange(fromDate, toDate);
    const periodDays = days.length;
    const expectedPeriodHours = periodDays * STANDARD_SHIFT_HOURS;
    const att = db.attendance || {};

    const rows = (db.staff || []).map((member) => {
      const monthlySalary = roundMoney(
        salaryOverrides[member.id] !== undefined ? salaryOverrides[member.id] : member.monthlySalary || 0
      );
      const perDayRate = monthlySalary / STANDARD_MONTH_DAYS;
      const perHourRate = perDayRate / STANDARD_SHIFT_HOURS;

      let presentDays = 0;
      let absentDays = 0;
      let pendingOutDays = 0;
      let rawHours = 0;
      let countedHours = 0;

      for (const d of days) {
        const rec = normalizeAttRecord(att[d] && att[d][member.id]);
        if (!rec) continue;
        if (rec.status === 'A') {
          absentDays += 1;
        } else if (rec.status === 'P') {
          presentDays += 1;
          if (typeof rec.workedHours === 'number') {
            rawHours += rec.workedHours;
            countedHours += includeOvertime
              ? rec.workedHours
              : Math.min(STANDARD_SHIFT_HOURS, rec.workedHours);
          } else {
            pendingOutDays += 1;
          }
        }
      }

      rawHours = Math.round(rawHours * 100) / 100;
      countedHours = Math.round(countedHours * 100) / 100;
      const shortfallHours = Math.max(0, Math.round((expectedPeriodHours - countedHours) * 100) / 100);

      const fullPeriodSalary = Math.round(periodDays * perDayRate * 100) / 100;
      const payableSalary = Math.round(countedHours * perHourRate * 100) / 100;
      const deductionAmount = Math.max(0, Math.round((fullPeriodSalary - payableSalary) * 100) / 100);

      return {
        staff: member,
        monthlySalary,
        perDayRate: Math.round(perDayRate * 100) / 100,
        perHourRate: Math.round(perHourRate * 100) / 100,
        periodDays,
        expectedPeriodHours,
        presentDays,
        absentDays,
        pendingOutDays,
        rawHours,
        countedHours,
        shortfallHours,
        fullPeriodSalary,
        deductionAmount,
        payableSalary
      };
    });

    return {
      fromDate,
      toDate,
      periodDays,
      expectedPeriodHours,
      includeOvertime,
      rows
    };
  }

  function buildSalarySlipHtml(row, fromDate, toDate) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Salary Slip — ${escapeHtml(row.staff.name)}</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 520px; margin: 28px auto; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 10px; padding: 22px; }
    h2 { margin: 0 0 4px; }
    .sub { color: #475569; margin-bottom: 16px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    td.num { text-align: right; font-weight: bold; }
    .final { background: #ecfdf5; color: #065f46; font-size: 16px; }
    .ded { color: #dc2626; }
  </style>
</head>
<body>
  <h2>HRK Merchants EV Scooty — Salary Slip</h2>
  <div class="sub">Staff: <strong>${escapeHtml(row.staff.name)}</strong> (${escapeHtml(row.staff.role)}) &bull; Period: <strong>${escapeHtml(fromDate)} to ${escapeHtml(toDate)} (${row.periodDays} din)</strong></div>
  <table>
    <tr><td>Monthly Salary Rate (30 din / 9 hr shift)</td><td class="num">₹${row.monthlySalary} (₹${row.perDayRate}/day &bull; ₹${row.perHourRate}/hr)</td></tr>
    <tr><td>Attendance</td><td class="num">${row.presentDays} Present &bull; ${row.absentDays} Absent</td></tr>
    <tr><td>Total Hours Counted / Expected</td><td class="num">${row.countedHours} hrs / ${row.expectedPeriodHours} hrs</td></tr>
    <tr><td>Shortfall / Late Hours</td><td class="num ded">-${row.shortfallHours} hrs</td></tr>
    <tr><td>Full ${row.periodDays}-Day Salary</td><td class="num">₹${row.fullPeriodSalary}</td></tr>
    <tr><td>Late / Absent Deduction</td><td class="num ded">-₹${row.deductionAmount}</td></tr>
    <tr class="final"><td><strong>Payable Salary (Dena Hai)</strong></td><td class="num"><strong>₹${row.payableSalary}</strong></td></tr>
  </table>
</body>
</html>`;
  }

  function csvCell(val) {
    const s = String(val == null ? '' : val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function buildAttendanceCsv(db, todayStr) {
    const summary = getMonthlyAttendanceSummary(db, todayStr);
    const lines = [
      ['HRK Merchants EV Scooty - 1 Month Staff Attendance (9 Hr Shift)', `${summary.days[0]} to ${summary.days[summary.days.length - 1]}`]
        .map(csvCell)
        .join(','),
      ['Staff Name', 'Role', 'Present (Din)', 'Absent (Din)', 'Total Hours', ...summary.days]
        .map(csvCell)
        .join(',')
    ];

    for (const r of summary.rows) {
      lines.push(
        [
          r.staff.name,
          r.staff.role,
          r.present,
          r.absent,
          r.totalHours,
          ...summary.days.map((d) => {
            const rec = r.byDay[d];
            if (!rec) return '-';
            if (rec.status === 'A') return 'Absent';
            if (rec.outDisplay) return `${rec.inDisplay}-${rec.outDisplay} (${rec.workedHours}h)`;
            return `In ${rec.inDisplay}`;
          })
        ]
          .map(csvCell)
          .join(',')
      );
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  function buildDayKhataHtml(db, dateStr) {
    const s = getDaySummary(db, dateStr);
    const ordered = s.rows.slice().reverse();

    const rowsHtml = ordered
      .map((r) => {
        const partsStr = (r.partsUsed || []).length
          ? r.partsUsed.map((p) => `${p.qty}x ${escapeHtml(p.partName)}`).join(', ')
          : '-';
        return `
        <tr>
          <td>${escapeHtml(r.id)} (${escapeHtml(r.time)})</td>
          <td><strong>${escapeHtml(r.personName)}</strong></td>
          <td>${escapeHtml(r.purpose)}</td>
          <td>${partsStr}</td>
          <td>${escapeHtml(flowLabel(r))}</td>
          <td style="text-align:right;"><strong>₹${r.amount}</strong></td>
          <td>${escapeHtml(r.note || r.staffName || '-')}</td>
        </tr>`;
      })
      .join('');

    const stockHtml = db.parts
      .map(
        (p) => `
      <tr>
        <td>${escapeHtml(p.name)}</td>
        <td style="text-align:right;"><strong>${p.stock}</strong></td>
        <td style="text-align:right;">${p.used}</td>
        <td style="text-align:right;">₹${p.price}</td>
      </tr>`
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>HRK Merchants EV Scooty — Khata ${escapeHtml(dateStr)}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 24px; color: #0f172a; }
    h1 { margin: 0 0 4px; font-size: 20px; }
    .sub { color: #475569; margin-bottom: 16px; }
    .boxes { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 18px; }
    .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; background: #f8fafc; }
    .box small { display: block; color: #475569; font-size: 11px; }
    .box strong { font-size: 16px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; }
    th { background: #e2e8f0; }
  </style>
</head>
<body>
  <h1>HRK Merchants EV Scooty — Daily Khata</h1>
  <div class="sub">Date: <strong>${escapeHtml(dateStr)}</strong></div>
  <div class="boxes">
    <div class="box"><small>Cash Aaya (+)</small><strong>₹${s.cashIn}</strong></div>
    <div class="box"><small>Cash Diya (-)</small><strong>₹${s.cashOut}</strong></div>
    <div class="box"><small>Galle me Net Cash</small><strong>₹${s.netCash}</strong></div>
    <div class="box"><small>Paytm Total</small><strong>₹${s.paytmIn}</strong></div>
    <div class="box"><small>Udhar / Baaki</small><strong>₹${s.udhar}</strong></div>
  </div>
  <table>
    <thead>
      <tr><th>No / Time</th><th>Naam</th><th>Kaam / Purpose</th><th>Parts Use Hua</th><th>Mode</th><th style="text-align:right;">Rupaye</th><th>Staff / Note</th></tr>
    </thead>
    <tbody>${rowsHtml || '<tr><td colspan="7" style="text-align:center;">Aaj koi entry nahi hai.</td></tr>'}</tbody>
  </table>
  <h3>Parts Stock Bacha Hai</h3>
  <table>
    <thead><tr><th>Part</th><th style="text-align:right;">Bacha Hai (Left)</th><th style="text-align:right;">Use Hua</th><th style="text-align:right;">Rate</th></tr></thead>
    <tbody>${stockHtml}</tbody>
  </table>
</body>
</html>`;
  }

  function buildDayKhataCsv(db, dateStr) {
    const s = getDaySummary(db, dateStr);
    const ordered = s.rows.slice().reverse();
    const lines = [
      ['HRK Merchants EV Scooty - Khata', dateStr].map(csvCell).join(','),
      ['No', 'Date', 'Time', 'Naam', 'Kaam / Purpose', 'Parts Used', 'Mode', 'Cash In', 'Paytm In', 'Cash Out', 'Udhar', 'Total Rupaye', 'Note'].map(csvCell).join(',')
    ];

    for (const r of ordered) {
      const partsStr = (r.partsUsed || []).map((p) => `${p.qty}x ${p.partName}`).join('; ');
      const b = getRowBreakdown(r);
      lines.push(
        [
          r.id,
          r.date,
          r.time,
          r.personName,
          r.purpose,
          partsStr,
          flowLabel(r),
          b.cashIn,
          b.paytmIn,
          b.cashOut,
          b.udharAmount,
          r.amount,
          r.note || r.staffName || ''
        ]
          .map(csvCell)
          .join(',')
      );
    }

    lines.push('');
    lines.push(['TOTAL', 'Cash Aaya', s.cashIn, 'Cash Diya', s.cashOut, 'Net Cash', s.netCash, 'Paytm', s.paytmIn, 'Udhar', s.udhar].map(csvCell).join(','));
    return '\uFEFF' + lines.join('\r\n');
  }

  // Merge two device databases safely by item id + updatedAt + deletedIds tombstones
  function mergeDeletedMaps(a, b) {
    const out = { rows: {}, parts: {}, staff: {} };
    for (const key of ['rows', 'parts', 'staff']) {
      const mA = (a && a[key]) || {};
      const mB = (b && b[key]) || {};
      for (const id of new Set([...Object.keys(mA), ...Object.keys(mB)])) {
        out[key][id] = Math.max(Number(mA[id]) || 0, Number(mB[id]) || 0);
      }
    }
    return out;
  }

  function mergeEntityList(listA, listB, deletedMap) {
    const map = new Map();
    for (const item of [...(listA || []), ...(listB || [])]) {
      if (!item || !item.id) continue;
      const prev = map.get(item.id);
      const itemTs = Number(item.updatedAt) || Number(item.createdAt) || 0;
      const prevTs = prev ? Number(prev.updatedAt) || Number(prev.createdAt) || 0 : -1;
      if (!prev || itemTs >= prevTs) {
        map.set(item.id, item);
      }
    }
    const result = [];
    for (const item of map.values()) {
      const delTs = Number(deletedMap[item.id]) || 0;
      const itemTs = Number(item.updatedAt) || Number(item.createdAt) || 0;
      if (delTs > 0 && delTs >= itemTs) continue;
      result.push(item);
    }
    return result;
  }

  function mergeDatabases(localDb, remoteDb, todayStr) {
    if (!remoteDb || typeof remoteDb !== 'object') return localDb;
    if (!localDb || typeof localDb !== 'object') return remoteDb;

    const deletedIds = mergeDeletedMaps(localDb.deletedIds, remoteDb.deletedIds);
    const parts = mergeEntityList(localDb.parts, remoteDb.parts, deletedIds.parts);
    const staff = mergeEntityList(localDb.staff, remoteDb.staff, deletedIds.staff);
    const rows = mergeEntityList(localDb.rows, remoteDb.rows, deletedIds.rows).sort(
      (a, b) => (Number(b.createdAt || b.updatedAt || 0) - Number(a.createdAt || a.updatedAt || 0))
    );

    const attendance = {};
    const attA = localDb.attendance || {};
    const attB = remoteDb.attendance || {};
    for (const d of new Set([...Object.keys(attA), ...Object.keys(attB)])) {
      const dayA = attA[d] || {};
      const dayB = attB[d] || {};
      attendance[d] = {};
      for (const staffId of new Set([...Object.keys(dayA), ...Object.keys(dayB)])) {
        const recA = dayA[staffId];
        const recB = dayB[staffId];
        const tsA = recA && typeof recA === 'object' ? Number(recA.updatedAt) || 0 : 0;
        const tsB = recB && typeof recB === 'object' ? Number(recB.updatedAt) || 0 : 0;
        const chosen = !recA ? recB : !recB ? recA : tsB >= tsA ? recB : recA;
        if (chosen) attendance[d][staffId] = chosen;
      }
    }

    const merged = {
      version: Math.max(Number(localDb.version) || 5, Number(remoteDb.version) || 5),
      nextRowNo: Math.max(Number(localDb.nextRowNo) || 1, Number(remoteDb.nextRowNo) || 1),
      updatedAt: Math.max(Number(localDb.updatedAt) || 0, Number(remoteDb.updatedAt) || 0),
      deletedIds,
      parts,
      rows,
      staff,
      attendance
    };

    const today = todayStr || getLocalDateString();
    pruneOlderThan7Days(merged, today);
    pruneAttendanceOlderThan1Month(merged, today);
    return merged;
  }

  function sha256Hex(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const maxWord = Math.pow(2, 32);
    const words = [];
    const asciiBitLength = ascii.length * 8;
    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};

    for (let candidate = 2; primeCounter < 64; candidate += 1) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
        primeCounter += 1;
      }
    }

    let padded = ascii + '\x80';
    while ((padded.length % 64) - 56) padded += '\x00';
    for (let i = 0; i < padded.length; i += 1) {
      words[i >> 2] |= padded.charCodeAt(i) << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i += 1) {
        const w15 = w[i - 15];
        const w2 = w[i - 2];
        const a = hash[0];
        const e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i += 1) hash[i] = (hash[i] + oldHash[i]) | 0;
    }

    let result = '';
    for (let i = 0; i < 8; i += 1) {
      for (let j = 3; j >= 0; j -= 1) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  return {
    getLocalDateString,
    addDays,
    getDateWindow,
    getSevenDayWindow,
    getOneMonthWindow,
    createDefaultDb,
    pruneOlderThan7Days,
    pruneAttendanceOlderThan1Month,
    addPart,
    increasePartStock,
    usePartDirect,
    updatePart,
    deletePart,
    addKhataRow,
    updateKhataRow,
    addPartToRow,
    deleteKhataRow,
    getDaySummary,
    flowLabel,
    STANDARD_SHIFT_HOURS,
    addStaff,
    renameStaff,
    removeStaff,
    computeWorkedHours,
    markAttendance,
    punchAttendanceNow,
    getMonthlyAttendanceSummary,
    calculateSalaryForPeriod,
    buildSalarySlipHtml,
    buildAttendanceCsv,
    buildDayKhataHtml,
    buildDayKhataCsv,
    mergeDatabases,
    sha256Hex
  };
});

'use strict';

(() => {
  const K = window.HRKKhata;

  // Starter Login ID: hrk_owner | Starter Password: HRK@scooty2026
  const AUTH_CONFIG = {
    loginId: 'hrk_owner',
    passwordSha256: '3cc4be4133fb2a969b4464074aec4d1b87071792b366564ee6c943bdec1ba6d2'
  };

  // Optional: paste your Firebase Realtime Database URL here to pre-connect every device automatically
  const DEFAULT_CLOUD_SYNC_URL = '';

  const DB_KEY = 'hrk_merchants_ev_simple_v3';
  const SESSION_KEY = 'hrk_merchants_ev_session';
  const SYNC_URL_KEY = 'hrk_merchants_cloud_sync_url';

  const state = {
    db: null,
    selectedDate: K.getLocalDateString(),
    attDate: K.getLocalDateString(),
    salStaffId: '',
    salDays: 9,
    salTillDate: K.getLocalDateString(),
    activeTab: 'khata',
    stagedParts: [],
    editingRowId: null,
    editingPartId: null,
    editingStaffId: null,
    partAddRowId: null,
    syncInFlight: false,
    lastSyncStatus: 'idle'
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function rs(val) {
    return `₹${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  }

  function dayLabel(dateStr, today) {
    if (dateStr === today) return 'Aaj (Today)';
    if (dateStr === K.addDays(today, -1)) return 'Kal (Yesterday)';
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short'
    });
  }

  function miniDayHeader(dateStr) {
    const [, m, d] = dateStr.split('-').map(Number);
    return `${d}/${m}`;
  }

  function normalizeSyncBaseUrl(rawUrl) {
    let url = String(rawUrl || '').trim();
    if (!url) return '';
    url = url.replace(/\/+$/, '');
    url = url.replace(/\/hrk_db\.json$/i, '');
    return url;
  }

  function getSyncBaseUrl() {
    return normalizeSyncBaseUrl(localStorage.getItem(SYNC_URL_KEY) || DEFAULT_CLOUD_SYNC_URL);
  }

  function updateSyncBadge(status, detail) {
    state.lastSyncStatus = status;
    const btn = document.getElementById('sync-status-btn');
    const modalInfo = document.getElementById('sync-modal-status');
    const url = getSyncBaseUrl();
    if (!url) {
      btn.className = 'btn btn-sync-off btn-sm';
      btn.textContent = '⚪ Local Only (Sync)';
      if (modalInfo) modalInfo.textContent = 'Abhi sirf is device me save ho raha hai. Cloud sync lagane ke liye upar Firebase URL daalo.';
      return;
    }
    if (status === 'syncing') {
      btn.className = 'btn btn-sync-off btn-sm';
      btn.textContent = '🔄 Syncing...';
    } else if (status === 'error') {
      btn.className = 'btn btn-sync-err btn-sm';
      btn.textContent = '🔴 Sync Error';
      if (modalInfo) modalInfo.textContent = detail || 'Cloud se connect nahi ho paya (internet ya Firebase rules check karo).';
    } else {
      btn.className = 'btn btn-sync-on btn-sm';
      btn.textContent = '🟢 Live Sync On';
      if (modalInfo) {
        modalInfo.textContent = detail || `Synced (${new Date().toLocaleTimeString('en-IN')})`;
      }
    }
  }

  async function syncWithCloud(options = {}) {
    const baseUrl = getSyncBaseUrl();
    if (!baseUrl) {
      updateSyncBadge('idle');
      return;
    }
    if (state.syncInFlight) return;
    state.syncInFlight = true;
    const endpoint = `${baseUrl}/hrk_db.json`;

    try {
      if (!options.silent) updateSyncBadge('syncing');
      const res = await fetch(endpoint, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Cloud error (${res.status})`);
      const remoteDb = await res.json();

      const today = K.getLocalDateString();
      const beforeJson = JSON.stringify(state.db);
      const merged = K.mergeDatabases(state.db, remoteDb, today);
      state.db = merged;
      localStorage.setItem(DB_KEY, JSON.stringify(merged));

      const mergedJson = JSON.stringify(merged);
      const remoteJson = remoteDb ? JSON.stringify(remoteDb) : '';

      if (options.push || mergedJson !== remoteJson) {
        const putRes = await fetch(endpoint, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: mergedJson
        });
        if (!putRes.ok) throw new Error(`Cloud save error (${putRes.status})`);
      }

      updateSyncBadge('synced', `Last synced: ${new Date().toLocaleTimeString('en-IN')}`);
      const isUserInlineEditing = Boolean(state.editingRowId || state.editingPartId || state.editingStaffId);
      if (mergedJson !== beforeJson && !isUserInlineEditing) {
        renderAll();
      }
    } catch (err) {
      updateSyncBadge('error', err.message);
    } finally {
      state.syncInFlight = false;
    }
  }

  function loadDb() {
    const today = K.getLocalDateString();
    let db = null;
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) db = JSON.parse(raw);
    } catch {
      db = null;
    }
    if (!db || !Array.isArray(db.parts) || !Array.isArray(db.rows)) {
      db = K.createDefaultDb();
    }
    if (!Array.isArray(db.staff)) {
      db.staff = K.createDefaultDb().staff;
    }
    if (!db.attendance || typeof db.attendance !== 'object') {
      db.attendance = {};
    }
    K.pruneOlderThan7Days(db, today);
    K.pruneAttendanceOlderThan1Month(db, today);
    saveDb(db, { skipCloud: true });
    state.db = db;
  }

  function saveDb(db = state.db, opts = {}) {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    if (!opts.skipCloud && getSyncBaseUrl()) {
      syncWithCloud({ push: true, silent: true });
    }
  }

  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function showLogin() {
    sessionStorage.removeItem(SESSION_KEY);
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('login-screen').classList.remove('hidden');
  }

  function showApp() {
    sessionStorage.setItem(SESSION_KEY, AUTH_CONFIG.loginId);
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    loadDb();
    renderAll();
    updateSyncBadge('idle');
    syncWithCloud({ silent: false });
  }

  function isSplitFlowText(val) {
    const low = String(val || '').trim().toLowerCase();
    return low === 'split_in' || low.includes('dono') || low.includes('split') || (low.includes('cash') && low.includes('paytm'));
  }

  function syncPaymentInputsUI() {
    const flow = document.getElementById('in-flow').value;
    const isSplit = isSplitFlowText(flow);
    document.getElementById('single-amount-box').classList.toggle('hidden', isSplit);
    document.getElementById('split-amount-box').classList.toggle('hidden', !isSplit);
    document.getElementById('in-amount').required = !isSplit;
  }

  // ---- RENDERING ----
  function renderAll() {
    renderSevenDayBar();
    renderPartDropdown();
    renderStagedPartTags();
    renderKhataSection();
    renderPartsSection();
    renderAttendanceSection();
  }

  function renderSevenDayBar() {
    const today = K.getLocalDateString();
    const days = K.getSevenDayWindow(today);
    document.getElementById('seven-day-bar').innerHTML = days
      .map((d) => {
        const s = K.getDaySummary(state.db, d);
        const active = d === state.selectedDate ? 'active' : '';
        return `
        <button type="button" class="day-tab ${active}" data-day="${d}">
          <div class="dt-label">${esc(dayLabel(d, today))}</div>
          <div class="dt-sub">${d} &bull; ${s.count} entries</div>
          <div class="dt-net">Net Cash: ${rs(s.netCash)}</div>
        </button>`;
      })
      .join('');
  }

  const NO_PART_SET = new Set(['', 'no', 'none', 'nahi', 'koi part nahi', 'no (koi part nahi)', '-']);

  function isNoPartText(val) {
    return NO_PART_SET.has(String(val || '').trim().toLowerCase());
  }

  function syncNoPartBtn() {
    const val = document.getElementById('in-part-input').value;
    const isNo = isNoPartText(val) && state.stagedParts.length === 0;
    document.getElementById('in-no-part-btn').classList.toggle('btn-no-active', isNo);
  }

  function renderPartDropdown() {
    const dl = document.getElementById('parts-datalist');
    dl.innerHTML =
      '<option value="No (Koi Part Nahi)">No (Koi Part Nahi)</option>' +
      state.db.parts
        .map((p) => `<option value="${esc(p.name)}">${esc(p.name)} (${p.stock} bache - ${rs(p.price)})</option>`)
        .join('');
  }

  function renderStagedPartTags() {
    const box = document.getElementById('in-selected-parts');
    if (!state.stagedParts.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = state.stagedParts
      .map((item, idx) => {
        const part = item.partId ? state.db.parts.find((p) => p.id === item.partId) : null;
        const name = part ? part.name : item.partName;
        return `<span class="part-tag">${item.qty}x ${esc(name)} <button type="button" data-remove-staged="${idx}">&times;</button></span>`;
      })
      .join('');
  }

  function renderKhataSection() {
    const today = K.getLocalDateString();
    const s = K.getDaySummary(state.db, state.selectedDate);

    document.getElementById('selected-day-label').textContent =
      `${dayLabel(state.selectedDate, today)} • ${state.selectedDate}`;
    document.getElementById('khata-table-heading').textContent =
      `📒 ${dayLabel(state.selectedDate, today)} ka Khata Sheet (${state.selectedDate})`;

    document.getElementById('sum-cash-in').textContent = rs(s.cashIn);
    document.getElementById('sum-cash-out').textContent = rs(s.cashOut);
    document.getElementById('sum-net-cash').textContent = rs(s.netCash);
    document.getElementById('sum-paytm').textContent = rs(s.paytmIn);
    document.getElementById('sum-udhar').textContent = rs(s.udhar);

    document.getElementById('live-stock-pills').innerHTML = state.db.parts
      .map((p) => {
        const cls = p.stock === 0 ? 'out' : p.stock <= 5 ? 'low' : '';
        return `<span class="stock-pill ${cls}">${esc(p.name)}: ${p.stock} bache</span>`;
      })
      .join('');

    const q = document.getElementById('khata-search').value.trim().toLowerCase();
    let rows = s.rows;
    if (q) {
      rows = rows.filter((r) => {
        const partHit = (r.partsUsed || []).some((p) => p.partName.toLowerCase().includes(q));
        return (
          r.personName.toLowerCase().includes(q) ||
          r.purpose.toLowerCase().includes(q) ||
          (r.note || '').toLowerCase().includes(q) ||
          partHit
        );
      });
    }

    const tbody = document.getElementById('khata-table-body');
    const tfoot = document.getElementById('khata-table-foot');
    if (!rows.length) {
      tbody.innerHTML =
        '<tr><td colspan="8" class="empty-cell">Is din ki koi entry nahi hai. Upar "Nayi Entry Likho" me daal ke "+ Add Karo" dabao!</td></tr>';
      tfoot.innerHTML = '';
      return;
    }

    tbody.innerHTML = rows
      .map((r) => {
        const isEditing = state.editingRowId === r.id;
        const isAddingPart = state.partAddRowId === r.id;
        const badgeClass =
          r.flowType === 'cash_in'
            ? 'b-cash-in'
            : r.flowType === 'paytm_in'
              ? 'b-paytm'
              : r.flowType === 'split_in'
                ? 'b-split'
                : r.flowType === 'cash_out'
                  ? 'b-cash-out'
                  : 'b-udhar';

        const partsText = (r.partsUsed || []).length
          ? r.partsUsed.map((p) => `<span class="part-chip">${p.qty}x ${esc(p.partName)}</span>`).join('')
          : '<span class="muted small">—</span>';

        if (isEditing) {
          return `
          <tr>
            <td>
              <strong>${esc(r.id)}</strong>
              <input type="text" data-edit-time="${esc(r.id)}" value="${esc(r.time)}" style="margin-top:4px;font-size:0.78rem;height:30px;" />
            </td>
            <td><input type="text" data-edit-name="${esc(r.id)}" value="${esc(r.personName)}" style="height:32px;" /></td>
            <td><input type="text" list="purpose-list" data-edit-purpose="${esc(r.id)}" value="${esc(r.purpose)}" style="height:32px;" /></td>
            <td>${partsText}</td>
            <td>
              <input type="text" list="flow-list" data-edit-flow="${esc(r.id)}" value="${esc(r.modeLabel || K.flowLabel(r))}" style="height:32px;" />
              <div class="split-inputs" style="margin-top:4px;">
                <input type="number" min="0" step="1" data-edit-split-cash="${esc(r.id)}" value="${r.cashIn || 0}" placeholder="Cash ₹" title="Split Cash" style="height:30px;" />
                <input type="number" min="0" step="1" data-edit-split-paytm="${esc(r.id)}" value="${r.paytmIn || 0}" placeholder="Paytm ₹" title="Split Paytm" style="height:30px;" />
              </div>
            </td>
            <td><input type="number" min="1" step="1" data-edit-amount="${esc(r.id)}" value="${r.amount}" style="height:32px;" /></td>
            <td><input type="text" data-edit-note="${esc(r.id)}" value="${esc(r.note || r.staffName || '')}" style="height:32px;" /></td>
            <td>
              <div class="inline-stock-add">
                <button type="button" class="btn btn-green btn-xs" data-save-row="${esc(r.id)}">Save</button>
                <button type="button" class="btn btn-gray btn-xs" data-cancel-edit="1">Cancel</button>
              </div>
            </td>
          </tr>`;
        }

        const inlinePartBar = isAddingPart
          ? `<div class="inline-use-part no-print">
               <input type="text" list="parts-datalist" placeholder="Part likho/chuno" data-row-part-input="${esc(r.id)}" autofocus />
               <button type="button" class="btn btn-blue btn-xs" data-use-on-row="${esc(r.id)}">-1 Use</button>
               <button type="button" class="btn btn-gray btn-xs" data-close-row-part="1">&times;</button>
             </div>`
          : '';

        return `
        <tr>
          <td>
            <strong>${esc(r.id)}</strong>
            <div class="muted small">${esc(r.time)}</div>
          </td>
          <td><strong>${esc(r.personName)}</strong></td>
          <td>${esc(r.purpose)}</td>
          <td>
            <div>${partsText}</div>
            ${inlinePartBar}
          </td>
          <td><span class="badge ${badgeClass}">${esc(K.flowLabel(r))}</span></td>
          <td class="num"><strong>${rs(r.amount)}</strong></td>
          <td>${esc(r.note || r.staffName || '—')}</td>
          <td class="no-print">
            <div class="inline-stock-add">
              <button type="button" class="btn btn-gray btn-xs" data-toggle-row-part="${esc(r.id)}" title="Part add karo">+Part</button>
              <button type="button" class="btn btn-gray btn-xs" data-start-edit="${esc(r.id)}">Edit</button>
              <button type="button" class="btn btn-danger-sm btn-xs" data-del-row="${esc(r.id)}">Del</button>
            </div>
          </td>
        </tr>`;
      })
      .join('');

    tfoot.innerHTML = `
      <tr>
        <td colspan="4">Day Total (${s.count} entries &bull; ${s.partsUsedCount} parts used)</td>
        <td>Net Cash: ${rs(s.netCash)} | Paytm: ${rs(s.paytmIn)}</td>
        <td class="num">${rs(s.cashIn + s.paytmIn + s.udhar)}</td>
        <td colspan="2" class="muted small">Cash Aaya ${rs(s.cashIn)} &bull; Diya ${rs(s.cashOut)} &bull; Udhar ${rs(s.udhar)}</td>
      </tr>`;
  }

  function renderPartsSection() {
    const q = document.getElementById('parts-search').value.trim().toLowerCase();
    const list = state.db.parts.filter((p) => !q || p.name.toLowerCase().includes(q));
    const tbody = document.getElementById('parts-table-body');

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">Koi part nahi mila.</td></tr>';
      return;
    }

    tbody.innerHTML = list
      .map((p) => {
        if (state.editingPartId === p.id) {
          return `
          <tr>
            <td><input type="text" data-edit-part-name="${esc(p.id)}" value="${esc(p.name)}" style="height:32px;" /></td>
            <td><input type="number" min="0" step="1" data-edit-part-stock="${esc(p.id)}" value="${p.stock}" style="height:32px;width:90px;" /></td>
            <td><input type="number" min="0" step="1" data-edit-part-used="${esc(p.id)}" value="${p.used}" style="height:32px;width:90px;" /></td>
            <td><input type="number" min="0" step="1" data-edit-part-price="${esc(p.id)}" value="${p.price}" style="height:32px;width:95px;" /></td>
            <td class="muted small">Edit karke Save dabao</td>
            <td>
              <div class="inline-stock-add">
                <button type="button" class="btn btn-green btn-xs" data-save-part="${esc(p.id)}">Save</button>
                <button type="button" class="btn btn-gray btn-xs" data-cancel-part-edit="1">Cancel</button>
              </div>
            </td>
          </tr>`;
        }

        return `
        <tr>
          <td><strong>${esc(p.name)}</strong></td>
          <td class="num"><strong style="font-size:1.08rem;">${p.stock}</strong></td>
          <td class="num">${p.used}</td>
          <td class="num">${rs(p.price)}</td>
          <td>
            <div class="inline-stock-add">
              <button type="button" class="btn btn-gray btn-xs" data-inc-part="${esc(p.id)}" data-inc-val="1">+1</button>
              <button type="button" class="btn btn-gray btn-xs" data-inc-part="${esc(p.id)}" data-inc-val="5">+5</button>
              <button type="button" class="btn btn-gray btn-xs" data-inc-part="${esc(p.id)}" data-inc-val="10">+10</button>
              <input type="number" min="1" step="1" placeholder="Qty" data-custom-inc-input="${esc(p.id)}" />
              <button type="button" class="btn btn-blue btn-xs" data-custom-inc-btn="${esc(p.id)}">+ Add</button>
            </div>
          </td>
          <td>
            <div class="inline-stock-add">
              <button type="button" class="btn btn-gray btn-xs" data-direct-use="${esc(p.id)}">-1 Use</button>
              <button type="button" class="btn btn-gray btn-xs" data-start-part-edit="${esc(p.id)}">Edit</button>
              <button type="button" class="btn btn-danger-sm btn-xs" data-del-part="${esc(p.id)}">Del</button>
            </div>
          </td>
        </tr>`;
      })
      .join('');
  }

  function getNowTime24() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  function getStaffInitials(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    return parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : String(name || '?').slice(0, 2).toUpperCase();
  }

  function renderShiftProgressHtml(workedHours) {
    if (typeof workedHours !== 'number') return '';
    const pct = Math.min(100, Math.round((workedHours / 9) * 100));
    const isShort = workedHours < 9;
    return `
      <div class="shift-bar-wrap" title="${workedHours}h / 9h">
        <div class="shift-bar-fill ${isShort ? 'short' : ''}" style="width:${pct}%"></div>
      </div>`;
  }

  function renderSimpleSalaryBox() {
    const today = K.getLocalDateString();
    const staffList = state.db.staff || [];
    const staffSel = document.getElementById('sal-staff-select');

    document.querySelectorAll('[data-sal-days-preset]').forEach((btn) => {
      btn.className =
        Number(btn.dataset.salDaysPreset) === Number(state.salDays)
          ? 'btn btn-blue btn-xs'
          : 'btn btn-gray btn-xs';
    });

    if (!staffList.length) {
      staffSel.innerHTML = '<option value="">Koi staff nahi</option>';
      document.getElementById('sal-rate-banner').innerHTML = 'Pehle Staff Attendance tab me staff add karo.';
      document.getElementById('sal-result-box').innerHTML =
        '<div class="sal-stat"><span>Info</span><strong>Koi staff nahi</strong></div>';
      document.getElementById('sal-history-body').innerHTML = '';
      document.getElementById('sal-all-staff-body').innerHTML = '';
      return;
    }

    if (!staffList.some((s) => s.id === state.salStaffId)) {
      state.salStaffId = staffList[0].id;
    }

    staffSel.innerHTML = staffList
      .map((s) => `<option value="${esc(s.id)}" ${s.id === state.salStaffId ? 'selected' : ''}>${esc(s.name)}</option>`)
      .join('');

    const selectedStaff = staffList.find((s) => s.id === state.salStaffId);
    const daysEl = document.getElementById('sal-days-input');
    const monthlyEl = document.getElementById('sal-monthly-input');
    const tillEl = document.getElementById('sal-till-date');

    const daysCount = Math.min(30, Math.max(1, parseInt(state.salDays, 10) || 9));
    if (String(daysEl.value) !== String(daysCount)) daysEl.value = daysCount;
    if (document.activeElement !== monthlyEl) {
      monthlyEl.value = selectedStaff.monthlySalary || '';
    }
    if (!state.salTillDate) state.salTillDate = today;
    if (tillEl.value !== state.salTillDate) tillEl.value = state.salTillDate;

    const fromDate = K.addDays(state.salTillDate, -(daysCount - 1));
    const calc = K.calculateSalaryForPeriod(state.db, {
      fromDate,
      toDate: state.salTillDate,
      todayStr: today
    });
    const row = calc.rows.find((r) => r.staff.id === selectedStaff.id);
    if (!row) return;

    document.getElementById('sal-rate-banner').innerHTML = `
      <span><strong>Staff:</strong> ${esc(selectedStaff.name)}</span>
      <span><strong>Period:</strong> ${fromDate} se ${state.salTillDate} (${daysCount} din)</span>
      <span><strong>Daily Rate:</strong> ${rs(row.perDayRate)} / din</span>
      <span><strong>Hourly Rate:</strong> ${rs(row.perHourRate)} / hour (9h shift)</span>
    `;

    document.getElementById('sal-result-box').innerHTML = `
      <div class="sal-stat">
        <span>${daysCount} Din ka Expected</span>
        <strong>${row.expectedPeriodHours} hrs</strong>
      </div>
      <div class="sal-stat">
        <span>Total Kaam Hua</span>
        <strong>${row.countedHours} hrs <small class="muted">(${row.presentDays}P / ${row.absentDays}A)</small></strong>
      </div>
      <div class="sal-stat">
        <span>${daysCount} Din ki Poori Salary</span>
        <strong>${rs(row.fullPeriodSalary)}</strong>
      </div>
      <div class="sal-stat ded-highlight">
        <span>Late / Absent Katoti</span>
        <strong>-${rs(row.deductionAmount)}</strong>
      </div>
      <div class="sal-stat pay-highlight">
        <span>👉 Kitna Dena Hai</span>
        <strong>${rs(row.payableSalary)}</strong>
      </div>
    `;

    document.getElementById('sal-history-title').textContent =
      `📅 ${selectedStaff.name} ki Din-by-Din Attendance (${fromDate} se ${state.salTillDate})`;
    const daysList = K.getDateWindow(state.salTillDate, daysCount).slice().reverse();
    const att = state.db.attendance || {};

    document.getElementById('sal-history-body').innerHTML = daysList
      .map((d) => {
        const raw = att[d] && att[d][selectedStaff.id];
        let inStr = '—';
        let outStr = '—';
        let hrsStr = '0 hrs';
        let barHtml = renderShiftProgressHtml(0);
        let badge = '<span class="muted small">Mark nahi</span>';

        if (raw && raw.status === 'A') {
          badge = '<span class="badge b-cash-out">Absent</span>';
        } else if (raw && raw.status === 'P') {
          inStr = raw.inDisplay || raw.inTime || '—';
          outStr = raw.outDisplay || raw.outTime || 'Exit baki';
          if (typeof raw.workedHours === 'number') {
            const kam = Math.max(0, Math.round((9 - raw.workedHours) * 100) / 100);
            hrsStr = `${raw.workedHours} hrs`;
            barHtml = renderShiftProgressHtml(raw.workedHours);
            badge =
              kam > 0
                ? `<span class="badge b-udhar">-${kam}h kam</span>`
                : '<span class="badge b-cash-in">9h Poora</span>';
          } else {
            hrsStr = '—';
            barHtml = '';
            badge = '<span class="badge b-paytm">Exit baki</span>';
          }
        }
        return `
        <tr>
          <td><strong>${esc(dayLabel(d, today))}</strong> <span class="muted small">(${d})</span></td>
          <td>${esc(inStr)}</td>
          <td>${esc(outStr)}</td>
          <td><strong>${esc(hrsStr)}</strong></td>
          <td>${barHtml}</td>
          <td>${badge}</td>
        </tr>`;
      })
      .join('');

    document.getElementById('sal-all-period-label').textContent = `${fromDate} se ${state.salTillDate} (${daysCount} din)`;
    document.getElementById('sal-all-staff-body').innerHTML = calc.rows
      .map(
        (r) => `
      <tr>
        <td><strong>${esc(r.staff.name)}</strong></td>
        <td class="num">${r.monthlySalary ? rs(r.monthlySalary) : '<span class="muted">Set nahi</span>'}</td>
        <td><span class="badge b-cash-in">${r.presentDays} P</span> <span class="badge b-cash-out">${r.absentDays} A</span></td>
        <td class="num"><strong>${r.countedHours}h</strong> / ${r.expectedPeriodHours}h</td>
        <td class="num">${rs(r.fullPeriodSalary)}</td>
        <td class="num text-out">-${rs(r.deductionAmount)}</td>
        <td class="num text-cash"><strong>${rs(r.payableSalary)}</strong></td>
      </tr>`
      )
      .join('');
  }

  function renderAttendanceSection() {
    const today = K.getLocalDateString();
    const monthDays = K.getOneMonthWindow(today);
    if (!monthDays.includes(state.attDate)) {
      state.attDate = today;
    }

    const activeDayLabel = dayLabel(state.attDate, today);
    document.getElementById('att-kpi-date-label').textContent = activeDayLabel;
    document.getElementById('att-selected-chip').textContent = `${activeDayLabel} • ${state.attDate}`;

    const dateSel = document.getElementById('att-date-select');
    dateSel.innerHTML = monthDays
      .slice()
      .reverse()
      .map((d) => `<option value="${d}" ${d === state.attDate ? 'selected' : ''}>${esc(dayLabel(d, today))} (${d})</option>`)
      .join('');

    const summary = K.getMonthlyAttendanceSummary(state.db, today);

    // Daily KPIs
    let presentCount = 0;
    let shortCount = 0;
    let absentCount = 0;
    for (const r of summary.rows) {
      const rec = r.byDay[state.attDate];
      if (!rec) continue;
      if (rec.status === 'A') absentCount += 1;
      else if (rec.status === 'P') {
        presentCount += 1;
        if (typeof rec.workedHours === 'number' && rec.workedHours < 9) shortCount += 1;
      }
    }
    document.getElementById('att-kpi-total').textContent = String(summary.rows.length);
    document.getElementById('att-kpi-present').textContent = String(presentCount);
    document.getElementById('att-kpi-short').textContent = String(shortCount);
    document.getElementById('att-kpi-absent').textContent = String(absentCount);

    const tbody = document.getElementById('att-daily-body');
    const isToday = state.attDate === today;

    if (!summary.rows.length) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="empty-cell">Koi staff nahi hai. Upar "+ Staff Add Karo" se naam daalo.</td></tr>';
    } else {
      tbody.innerHTML = summary.rows
        .map((r) => {
          const rec = r.byDay[state.attDate];
          const isP = rec && rec.status === 'P';
          const isA = rec && rec.status === 'A';
          const isRenaming = state.editingStaffId === r.staff.id;

          let hrsHtml = '<span class="muted small">Mark nahi hua</span>';
          if (isA) {
            hrsHtml = '<span class="badge b-cash-out">Absent (0 hrs)</span>';
          } else if (isP) {
            if (typeof rec.workedHours === 'number') {
              const kam = Math.max(0, Math.round((9 - rec.workedHours) * 100) / 100);
              hrsHtml =
                (kam > 0
                  ? `<span class="badge b-udhar">${rec.workedHours} hrs (-${kam}h kam)</span>`
                  : `<span class="badge b-cash-in">${rec.workedHours} hrs (Poora)</span>`) +
                renderShiftProgressHtml(rec.workedHours);
            } else {
              hrsHtml = '<span class="badge b-paytm">Exit Time baki</span>';
            }
          }

          const inBadge =
            isP && rec.inDisplay
              ? `<span class="time-lock-badge">🔒 ${esc(rec.inDisplay)}</span>`
              : '<span class="muted">—</span>';
          const outBadge =
            isP && rec.outDisplay
              ? `<span class="time-lock-badge">🔒 ${esc(rec.outDisplay)}</span>`
              : '<span class="muted">—</span>';

          let actionCellHtml = '';
          if (!isToday) {
            actionCellHtml =
              isP || isA
                ? '<span class="muted small">🔒 Locked (Past Date)</span>'
                : `<div class="inline-stock-add">
                     <button type="button" class="att-mark-btn" data-mark-absent="${esc(r.staff.id)}">❌ Absent</button>
                     <button type="button" class="btn btn-gray btn-xs" data-go-today="1">Aaj par Jao</button>
                   </div>`;
          } else if (isP && !rec.outTime) {
            actionCellHtml = `
              <div class="inline-stock-add">
                <button type="button" class="btn btn-blue btn-sm" data-punch-out="${esc(r.staff.id)}">🚪 Exit (Abhi)</button>
                <button type="button" class="att-mark-btn" data-mark-absent="${esc(r.staff.id)}">❌ Absent</button>
              </div>`;
          } else if (isP && rec.outTime) {
            actionCellHtml = '<span class="badge b-cash-in">✅ Shift Done (Locked)</span>';
          } else {
            actionCellHtml = `
              <div class="inline-stock-add">
                <button type="button" class="btn btn-green btn-sm" data-punch-in="${esc(r.staff.id)}">🟢 Check In (Abhi)</button>
                <button type="button" class="att-mark-btn ${isA ? 'active-A' : ''}" data-mark-absent="${esc(r.staff.id)}">❌ Absent</button>
              </div>`;
          }

          const staffNameCell = isRenaming
            ? `<div class="inline-stock-add">
                 <input type="text" data-rename-staff-input="${esc(r.staff.id)}" value="${esc(r.staff.name)}" style="height:32px;width:150px;" />
                 <button type="button" class="btn btn-green btn-xs" data-save-staff-name="${esc(r.staff.id)}">Save</button>
                 <button type="button" class="btn btn-gray btn-xs" data-cancel-staff-name="1">Cancel</button>
               </div>`
            : `<div class="staff-name-cell">
                 <div class="staff-avatar">${esc(getStaffInitials(r.staff.name))}</div>
                 <div>
                   <strong>${esc(r.staff.name)}</strong>
                   <div class="muted small">${r.present}P &bull; ${r.absent}A &bull; ${r.totalHours}h (30d)</div>
                 </div>
               </div>`;

          const manageCell = `
            <div class="inline-stock-add">
              <button type="button" class="btn btn-gray btn-xs" data-start-rename-staff="${esc(r.staff.id)}">✏️ Rename</button>
              <button type="button" class="btn btn-danger-sm btn-xs" data-del-staff="${esc(r.staff.id)}">🗑 Remove</button>
            </div>`;

          return `
          <tr>
            <td>${staffNameCell}</td>
            <td>${inBadge}</td>
            <td>${outBadge}</td>
            <td>${hrsHtml}</td>
            <td class="no-print">${actionCellHtml}</td>
            <td class="no-print">${manageCell}</td>
          </tr>`;
        })
        .join('');
    }

    // Visual 1-Month Register Grid
    const regTable = document.getElementById('att-register-table');
    if (!summary.rows.length) {
      regTable.innerHTML =
        '<tbody><tr><td class="empty-cell">Staff add karne ke baad yahan 1 mahine ka visual attendance register dikhega.</td></tr></tbody>';
    } else {
      const displayDays = monthDays.slice().reverse();
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const dayHeaders = displayDays
        .map((d) => {
          const [y, m, dayNum] = d.split('-').map(Number);
          const dt = new Date(y, m - 1, dayNum);
          const wk = dt.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 2);
          const selCls = d === state.attDate ? 'col-selected' : '';
          return `<th class="${selCls}" title="${d}"><div class="att-date-hd"><strong>${dayNum} ${monthNames[m - 1]}</strong><span>${wk}</span></div></th>`;
        })
        .join('');

      const regRows = summary.rows
        .map((r) => {
          const cells = displayDays
            .map((d) => {
              const rec = r.byDay[d];
              let cls = '';
              let txt = '·';
              let tip = `${r.staff.name} (${d}): Mark nahi hua — click karke mark karo`;
              if (rec) {
                if (rec.status === 'A') {
                  cls = 'tile-A';
                  txt = 'A';
                  tip = `${r.staff.name} (${d}): Absent`;
                } else if (typeof rec.workedHours === 'number') {
                  cls = rec.workedHours >= 9 ? 'tile-P' : 'tile-short';
                  txt = `${rec.workedHours}h`;
                  tip = `${r.staff.name} (${d}): ${rec.inDisplay} – ${rec.outDisplay} (${rec.workedHours} hrs)`;
                } else {
                  cls = 'tile-in';
                  txt = 'In';
                  tip = `${r.staff.name} (${d}): In ${rec.inDisplay} (Exit time baki)`;
                }
              }
              if (d === state.attDate) cls += ' tile-sel';
              return `<td><button type="button" class="att-tile ${cls}" data-pick-att-date="${d}" title="${esc(tip)}">${esc(txt)}</button></td>`;
            })
            .join('');

          return `
          <tr>
            <td>
              <div class="staff-name-cell">
                <div class="staff-avatar">${esc(getStaffInitials(r.staff.name))}</div>
                <div>
                  <strong>${esc(r.staff.name)}</strong>
                  <div class="muted small">${r.present}P &bull; ${r.absent}A &bull; ${r.totalHours}h</div>
                </div>
              </div>
            </td>
            ${cells}
          </tr>`;
        })
        .join('');

      regTable.innerHTML = `
        <thead>
          <tr>
            <th>Staff (30-Day Summary)</th>
            ${dayHeaders}
          </tr>
        </thead>
        <tbody>${regRows}</tbody>
      `;
    }

    renderSimpleSalaryBox();
  }

  // ---- EVENTS ----
  function bindEvents() {
    document.getElementById('toggle-pw').addEventListener('click', () => {
      const inp = document.getElementById('login-password');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    document.getElementById('login-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const err = document.getElementById('login-error');
      err.classList.add('hidden');
      const id = document.getElementById('login-id').value.trim();
      const pw = document.getElementById('login-password').value;

      if (id === AUTH_CONFIG.loginId && K.sha256Hex(pw) === AUTH_CONFIG.passwordSha256) {
        document.getElementById('login-password').value = '';
        showApp();
      } else {
        err.textContent = 'Login ID ya Password galat hai.';
        err.classList.remove('hidden');
      }
    });

    document.getElementById('logout-btn').addEventListener('click', showLogin);

    // Tab switch
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('section-khata').classList.toggle('hidden', state.activeTab !== 'khata');
        document.getElementById('section-parts').classList.toggle('hidden', state.activeTab !== 'parts');
        document.getElementById('section-attendance').classList.toggle('hidden', state.activeTab !== 'attendance');
        document.getElementById('section-salary').classList.toggle('hidden', state.activeTab !== 'salary');
        renderAll();
      });
    });

    // Downloads & Print
    document.getElementById('dl-html-btn').addEventListener('click', () => {
      const html = K.buildDayKhataHtml(state.db, state.selectedDate);
      downloadFile(`HRK-Khata-${state.selectedDate}.html`, html, 'text/html;charset=utf-8');
      toast(`${state.selectedDate} ka Khata download ho gaya!`);
    });

    document.getElementById('dl-csv-btn').addEventListener('click', () => {
      const csv = K.buildDayKhataCsv(state.db, state.selectedDate);
      downloadFile(`HRK-Khata-${state.selectedDate}.csv`, csv, 'text/csv;charset=utf-8');
      toast(`${state.selectedDate} ki Excel (CSV) file download ho gayi!`);
    });

    document.getElementById('dl-att-csv-btn').addEventListener('click', () => {
      const today = K.getLocalDateString();
      const csv = K.buildAttendanceCsv(state.db, today);
      downloadFile(`HRK-Attendance-1Month-${today}.csv`, csv, 'text/csv;charset=utf-8');
      toast('1 Mahine ki Attendance Excel (CSV) download ho gayi!');
    });

    document.getElementById('print-btn').addEventListener('click', () => window.print());

    // Purpose input auto-hint for Cash Liya / Breakfast / Kharch
    document.getElementById('in-purpose').addEventListener('input', (e) => {
      const val = e.target.value.trim().toLowerCase();
      if (val.includes('cash liya') || val.includes('kharch') || val.includes('breakfast') || val.includes('chai')) {
        document.getElementById('in-flow').value = 'Cash Diya / Liya (-)';
        syncPaymentInputsUI();
        if (state.stagedParts.length === 0) {
          document.getElementById('in-part-input').value = 'No (Koi Part Nahi)';
          syncNoPartBtn();
        }
      }
    });

    document.getElementById('in-flow').addEventListener('input', syncPaymentInputsUI);
    document.getElementById('in-flow').addEventListener('change', syncPaymentInputsUI);

    document.getElementById('in-no-part-btn').addEventListener('click', () => {
      state.stagedParts = [];
      document.getElementById('in-part-input').value = 'No (Koi Part Nahi)';
      renderStagedPartTags();
      syncNoPartBtn();
    });

    document.getElementById('in-part-input').addEventListener('input', (e) => {
      syncNoPartBtn();
      const typed = e.target.value.trim().toLowerCase();
      const part = state.db.parts.find((p) => p.name.toLowerCase() === typed);
      const amtInput = document.getElementById('in-amount');
      const qty = Math.max(1, parseInt(document.getElementById('in-part-qty').value, 10) || 1);
      if (part && part.price > 0 && !amtInput.value && !isSplitFlowText(document.getElementById('in-flow').value)) {
        amtInput.value = part.price * qty;
      }
    });

    document.getElementById('in-add-part-tag').addEventListener('click', () => {
      const partName = document.getElementById('in-part-input').value.trim();
      const qty = Math.max(1, parseInt(document.getElementById('in-part-qty').value, 10) || 1);
      if (isNoPartText(partName)) {
        toast('Pehle koi part likho ya select karo!');
        return;
      }
      const matched = state.db.parts.find((p) => p.name.toLowerCase() === partName.toLowerCase());
      state.stagedParts.push({
        partId: matched ? matched.id : null,
        partName: matched ? matched.name : partName,
        qty
      });
      document.getElementById('in-part-input').value = '';
      document.getElementById('in-part-qty').value = '1';
      renderStagedPartTags();
      syncNoPartBtn();
    });

    // Submit Khata Entry
    document.getElementById('khata-add-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const errBox = document.getElementById('khata-form-error');
      errBox.classList.add('hidden');

      const partsUsed = [...state.stagedParts];
      const directPartName = document.getElementById('in-part-input').value.trim();
      const directQty = Math.max(1, parseInt(document.getElementById('in-part-qty').value, 10) || 1);
      if (!isNoPartText(directPartName)) {
        const matched = state.db.parts.find((p) => p.name.toLowerCase() === directPartName.toLowerCase());
        partsUsed.push({
          partId: matched ? matched.id : null,
          partName: matched ? matched.name : directPartName,
          qty: directQty
        });
      }

      const flowType = document.getElementById('in-flow').value.trim();

      try {
        const row = K.addKhataRow(
          state.db,
          {
            date: state.selectedDate,
            time: document.getElementById('in-time').value.trim(),
            personName: document.getElementById('in-name').value.trim(),
            purpose: document.getElementById('in-purpose').value.trim(),
            flowType,
            amount: Number(document.getElementById('in-amount').value) || 0,
            cashAmount: Number(document.getElementById('in-split-cash').value) || 0,
            paytmAmount: Number(document.getElementById('in-split-paytm').value) || 0,
            partsUsed,
            note: document.getElementById('in-note').value.trim()
          },
          K.getLocalDateString()
        );
        saveDb();
        state.stagedParts = [];
        document.getElementById('in-name').value = '';
        document.getElementById('in-purpose').value = '';
        document.getElementById('in-amount').value = '';
        document.getElementById('in-split-cash').value = '';
        document.getElementById('in-split-paytm').value = '';
        document.getElementById('in-time').value = '';
        document.getElementById('in-note').value = '';
        document.getElementById('in-part-input').value = '';
        document.getElementById('in-part-qty').value = '1';
        renderAll();
        syncNoPartBtn();
        toast(`${row.id} add ho gaya!${partsUsed.length ? ' Parts update ho gaye.' : ''}`);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    // Add New Part Form
    document.getElementById('add-part-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const errBox = document.getElementById('part-form-error');
      errBox.classList.add('hidden');
      try {
        const part = K.addPart(
          state.db,
          document.getElementById('new-part-name').value.trim(),
          parseInt(document.getElementById('new-part-qty').value, 10) || 0,
          Number(document.getElementById('new-part-price').value) || 0
        );
        saveDb();
        document.getElementById('new-part-name').value = '';
        document.getElementById('new-part-qty').value = '10';
        document.getElementById('new-part-price').value = '0';
        renderAll();
        toast(`"${part.name}" (${part.stock} pcs) stock me add ho gaya!`);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    // Add Staff Form
    document.getElementById('add-staff-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const errBox = document.getElementById('staff-form-error');
      errBox.classList.add('hidden');
      try {
        const m = K.addStaff(
          state.db,
          document.getElementById('new-staff-name').value.trim(),
          'Staff',
          0
        );
        state.salStaffId = m.id;
        saveDb();
        document.getElementById('new-staff-name').value = '';
        renderAll();
        toast(`Staff "${m.name}" add ho gaya!`);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    document.getElementById('att-date-select').addEventListener('change', (e) => {
      state.attDate = e.target.value;
      renderAttendanceSection();
    });

    document.getElementById('sal-staff-select').addEventListener('change', (e) => {
      state.salStaffId = e.target.value;
      renderSimpleSalaryBox();
    });

    document.getElementById('sal-days-input').addEventListener('input', (e) => {
      state.salDays = Math.min(30, Math.max(1, parseInt(e.target.value, 10) || 1));
      renderSimpleSalaryBox();
    });

    document.getElementById('sal-monthly-input').addEventListener('input', (e) => {
      const val = Math.max(0, Number(e.target.value) || 0);
      const member = state.db.staff.find((s) => s.id === state.salStaffId);
      if (member) {
        member.monthlySalary = val;
        saveDb();
        renderSimpleSalaryBox();
      }
    });

    document.getElementById('sal-till-date').addEventListener('change', (e) => {
      if (e.target.value) {
        state.salTillDate = e.target.value;
        renderSimpleSalaryBox();
      }
    });

    document.getElementById('dl-selected-slip-btn').addEventListener('click', () => {
      const daysCount = Math.min(30, Math.max(1, parseInt(state.salDays, 10) || 9));
      const fromDate = K.addDays(state.salTillDate, -(daysCount - 1));
      const calc = K.calculateSalaryForPeriod(state.db, {
        fromDate,
        toDate: state.salTillDate,
        todayStr: K.getLocalDateString()
      });
      const row = calc.rows.find((r) => r.staff.id === state.salStaffId);
      if (!row) return;
      const html = K.buildSalarySlipHtml(row, calc.fromDate, calc.toDate);
      downloadFile(`HRK-Salary-${row.staff.name}-${calc.toDate}.html`, html, 'text/html;charset=utf-8');
      toast(`${row.staff.name} ki Salary Slip download ho gayi!`);
    });

    document.getElementById('khata-search').addEventListener('input', renderKhataSection);
    document.getElementById('parts-search').addEventListener('input', renderPartsSection);

    // Delegated clicks
    document.body.addEventListener('click', (e) => {
      const dayBtn = e.target.closest('[data-day]');
      if (dayBtn) {
        state.selectedDate = dayBtn.dataset.day;
        renderSevenDayBar();
        renderKhataSection();
        return;
      }

      const remStaged = e.target.dataset.removeStaged;
      if (remStaged !== undefined) {
        state.stagedParts.splice(Number(remStaged), 1);
        renderStagedPartTags();
        return;
      }

      const toggleRowPartId = e.target.dataset.toggleRowPart;
      if (toggleRowPartId) {
        state.partAddRowId = state.partAddRowId === toggleRowPartId ? null : toggleRowPartId;
        renderKhataSection();
        return;
      }

      if (e.target.dataset.closeRowPart) {
        state.partAddRowId = null;
        renderKhataSection();
        return;
      }

      const rowIdForPart = e.target.dataset.useOnRow;
      if (rowIdForPart) {
        const inp = document.querySelector(`[data-row-part-input="${CSS.escape(rowIdForPart)}"]`);
        const partVal = inp ? inp.value.trim() : '';
        if (!partVal) {
          toast('Pehle part ka naam likho ya chuno!');
          return;
        }
        try {
          const res = K.addPartToRow(state.db, rowIdForPart, partVal, 1);
          state.partAddRowId = null;
          saveDb();
          renderAll();
          toast(
            res.part.stock !== null
              ? `1x ${res.part.name} use hua (${res.part.stock} bache)!`
              : `1x ${res.part.name} row me add hua!`
          );
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      const startEditId = e.target.dataset.startEdit;
      if (startEditId) {
        state.editingRowId = startEditId;
        renderKhataSection();
        return;
      }

      if (e.target.dataset.cancelEdit) {
        state.editingRowId = null;
        renderKhataSection();
        return;
      }

      const saveRowId = e.target.dataset.saveRow;
      if (saveRowId) {
        const sel = (attr) => document.querySelector(`[${attr}="${CSS.escape(saveRowId)}"]`);
        try {
          const flowVal = sel('data-edit-flow').value.trim();
          K.updateKhataRow(state.db, saveRowId, {
            time: sel('data-edit-time').value.trim(),
            personName: sel('data-edit-name').value.trim(),
            purpose: sel('data-edit-purpose').value.trim(),
            flowType: flowVal,
            amount: Number(sel('data-edit-amount').value) || 0,
            cashAmount: Number(sel('data-edit-split-cash').value) || 0,
            paytmAmount: Number(sel('data-edit-split-paytm').value) || 0,
            note: sel('data-edit-note').value.trim()
          });
          state.editingRowId = null;
          saveDb();
          renderAll();
          toast(`${saveRowId} update ho gaya!`);
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      const delRowId = e.target.dataset.delRow;
      if (delRowId) {
        try {
          K.deleteKhataRow(state.db, delRowId);
          saveDb();
          renderAll();
          toast(`Row ${delRowId} delete ho gayi (stock wapas jud gaya).`);
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      const incPartId = e.target.dataset.incPart;
      if (incPartId) {
        try {
          const val = Number(e.target.dataset.incVal) || 1;
          const part = K.increasePartStock(state.db, incPartId, val);
          saveDb();
          renderAll();
          toast(`${part.name}: +${val} add hua (ab ${part.stock} bache)`);
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      const customIncId = e.target.dataset.customIncBtn;
      if (customIncId) {
        const inp = document.querySelector(`[data-custom-inc-input="${CSS.escape(customIncId)}"]`);
        const qty = parseInt(inp ? inp.value : '', 10);
        if (!qty || qty <= 0) {
          toast('Pehle quantity likho (jaise 4 ya 50).');
          return;
        }
        try {
          const part = K.increasePartStock(state.db, customIncId, qty);
          saveDb();
          renderAll();
          toast(`${part.name}: +${qty} add hua (ab ${part.stock} bache)`);
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      const directUseId = e.target.dataset.directUse;
      if (directUseId) {
        try {
          const part = K.usePartDirect(state.db, directUseId, 1);
          saveDb();
          renderAll();
          toast(`1x ${part.name} minus hua (${part.stock} bache)`);
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      const startPartEditId = e.target.dataset.startPartEdit;
      if (startPartEditId) {
        state.editingPartId = startPartEditId;
        renderPartsSection();
        return;
      }

      if (e.target.dataset.cancelPartEdit) {
        state.editingPartId = null;
        renderPartsSection();
        return;
      }

      const savePartId = e.target.dataset.savePart;
      if (savePartId) {
        const sel = (attr) => document.querySelector(`[${attr}="${CSS.escape(savePartId)}"]`);
        try {
          const updated = K.updatePart(state.db, savePartId, {
            name: sel('data-edit-part-name').value.trim(),
            stock: parseInt(sel('data-edit-part-stock').value, 10),
            used: parseInt(sel('data-edit-part-used').value, 10),
            price: Number(sel('data-edit-part-price').value) || 0
          });
          state.editingPartId = null;
          saveDb();
          renderAll();
          toast(`"${updated.name}" update ho gaya (${updated.stock} bache)!`);
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      const delPartId = e.target.dataset.delPart;
      if (delPartId) {
        const part = state.db.parts.find((p) => p.id === delPartId);
        if (!part) return;
        if (!window.confirm(`"${part.name}" ko Repair Samaan stock list se delete karein?`)) return;
        try {
          K.deletePart(state.db, delPartId);
          saveDb();
          renderAll();
          toast(`"${part.name}" stock list se delete ho gaya.`);
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      // Live Check In (uses ONLY current running clock)
      const punchInStaffId = e.target.dataset.punchIn;
      if (punchInStaffId) {
        try {
          const rec = K.punchAttendanceNow(state.db, punchInStaffId, 'in', new Date());
          saveDb();
          renderAttendanceSection();
          toast(`Check In lock hua: ${rec.inDisplay}`);
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      // Live Exit (uses ONLY current running clock)
      const punchOutStaffId = e.target.dataset.punchOut;
      if (punchOutStaffId) {
        try {
          const rec = K.punchAttendanceNow(state.db, punchOutStaffId, 'out', new Date());
          saveDb();
          renderAttendanceSection();
          toast(`Exit lock hua: ${rec.outDisplay} (${rec.workedHours}h kaam)`);
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      if (e.target.dataset.goToday) {
        state.attDate = K.getLocalDateString();
        renderAttendanceSection();
        return;
      }

      // Attendance: Absent
      const absentStaffId = e.target.dataset.markAbsent;
      if (absentStaffId) {
        const curr = state.db.attendance[state.attDate] && state.db.attendance[state.attDate][absentStaffId];
        if (curr && curr.status === 'P' && !window.confirm('Yeh staff Check In ho chuka hai. Kya isko Absent mark karein?')) {
          return;
        }
        const nextStatus = curr && curr.status === 'A' ? '' : 'A';
        try {
          K.markAttendance(
            state.db,
            state.attDate,
            absentStaffId,
            nextStatus ? { status: 'A' } : '',
            K.getLocalDateString()
          );
          saveDb();
          renderAttendanceSection();
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      // Salary days preset (7, 9, 15, 30)
      const presetDays = e.target.dataset.salDaysPreset;
      if (presetDays) {
        state.salDays = Number(presetDays) || 9;
        renderSimpleSalaryBox();
        return;
      }

      // Clicking a date tile in 1-Month Register jumps Quick-Mark to that date
      const pickAttDate = e.target.dataset.pickAttDate;
      if (pickAttDate) {
        state.attDate = pickAttDate;
        renderAttendanceSection();
        toast(`${pickAttDate} select hua.`);
        return;
      }

      // Rename staff inline
      const startRenameId = e.target.dataset.startRenameStaff;
      if (startRenameId) {
        state.editingStaffId = startRenameId;
        renderAttendanceSection();
        return;
      }

      if (e.target.dataset.cancelStaffName) {
        state.editingStaffId = null;
        renderAttendanceSection();
        return;
      }

      const saveRenameId = e.target.dataset.saveStaffName;
      if (saveRenameId) {
        const inp = document.querySelector(`[data-rename-staff-input="${CSS.escape(saveRenameId)}"]`);
        try {
          const updated = K.renameStaff(state.db, saveRenameId, inp ? inp.value : '');
          state.editingStaffId = null;
          saveDb();
          renderAll();
          toast(`Staff naam "${updated.name}" update ho gaya!`);
        } catch (err) {
          toast(err.message);
        }
        return;
      }

      // Remove / Suspend staff from attendance list
      const delStaffId = e.target.dataset.delStaff;
      if (delStaffId) {
        const member = (state.db.staff || []).find((s) => s.id === delStaffId);
        if (!member) return;
        if (!window.confirm(`Kya aap "${member.name}" ko Attendance list se hatana (remove/suspend) chahte hain?`)) {
          return;
        }
        K.removeStaff(state.db, delStaffId);
        saveDb();
        renderAll();
        toast(`"${member.name}" attendance list se hata diya gaya.`);
      }
    });

    // Cloud Sync Modal Controls
    document.getElementById('sync-status-btn').addEventListener('click', () => {
      document.getElementById('sync-url-input').value = getSyncBaseUrl();
      updateSyncBadge(state.lastSyncStatus);
      document.getElementById('sync-modal').classList.remove('hidden');
    });

    document.getElementById('close-sync-modal').addEventListener('click', () => {
      document.getElementById('sync-modal').classList.add('hidden');
    });

    document.getElementById('save-sync-url-btn').addEventListener('click', async () => {
      const clean = normalizeSyncBaseUrl(document.getElementById('sync-url-input').value);
      if (!clean || !/^https?:\/\//i.test(clean)) {
        toast('Sahi Firebase URL daalo (https://...firebaseio.com)');
        return;
      }
      localStorage.setItem(SYNC_URL_KEY, clean);
      await syncWithCloud({ push: true, silent: false });
      toast('Cloud Sync connect ho gaya!');
    });

    document.getElementById('copy-sync-link-btn').addEventListener('click', async () => {
      const clean = normalizeSyncBaseUrl(document.getElementById('sync-url-input').value || getSyncBaseUrl());
      if (!clean) {
        toast('Pehle Firebase URL save karo.');
        return;
      }
      const shareUrl = `${window.location.origin}${window.location.pathname}?sync=${encodeURIComponent(clean)}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        toast('Device B ka Sync Link copy ho gaya!');
      } catch {
        window.prompt('Yeh link copy karke Device B me kholo:', shareUrl);
      }
    });

    document.getElementById('disconnect-sync-btn').addEventListener('click', () => {
      localStorage.removeItem(SYNC_URL_KEY);
      document.getElementById('sync-url-input').value = '';
      updateSyncBadge('idle');
      toast('Cloud Sync disconnect ho gaya (Local mode active).');
    });

    document.getElementById('export-json-btn').addEventListener('click', () => {
      const today = K.getLocalDateString();
      downloadFile(`HRK-Backup-${today}.json`, JSON.stringify(state.db, null, 2), 'application/json');
      toast('Backup JSON download ho gaya!');
    });

    document.getElementById('import-json-input').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          state.db = K.mergeDatabases(state.db, parsed, K.getLocalDateString());
          saveDb();
          renderAll();
          toast('Backup merge & import ho gaya!');
        } catch (err) {
          toast(err.message || 'Invalid backup file.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  function startLiveClock() {
    const updateClock = () => {
      const el = document.getElementById('live-clock-pill');
      if (!el) return;
      el.textContent = `🕒 ${new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      })}`;
    };
    updateClock();
    setInterval(updateClock, 1000);
  }

  function startCloudAutoSync() {
    setInterval(() => {
      if (!document.hidden && sessionStorage.getItem(SESSION_KEY) === AUTH_CONFIG.loginId && getSyncBaseUrl()) {
        syncWithCloud({ silent: true });
      }
    }, 5000);

    window.addEventListener('focus', () => {
      if (sessionStorage.getItem(SESSION_KEY) === AUTH_CONFIG.loginId && getSyncBaseUrl()) {
        syncWithCloud({ silent: true });
      }
    });

    window.addEventListener('online', () => {
      if (sessionStorage.getItem(SESSION_KEY) === AUTH_CONFIG.loginId && getSyncBaseUrl()) {
        syncWithCloud({ push: true, silent: true });
      }
    });
  }

  function captureSyncParamFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const syncParam = params.get('sync');
      if (syncParam) {
        const clean = normalizeSyncBaseUrl(syncParam);
        if (/^https?:\/\//i.test(clean)) {
          localStorage.setItem(SYNC_URL_KEY, clean);
        }
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } catch {
      // ignore URL parsing errors on file://
    }
  }

  function init() {
    captureSyncParamFromUrl();
    bindEvents();
    startLiveClock();
    startCloudAutoSync();
    syncPaymentInputsUI();
    syncNoPartBtn();
    if (sessionStorage.getItem(SESSION_KEY) === AUTH_CONFIG.loginId) {
      showApp();
    } else {
      showLogin();
    }
  }

  init();
})();

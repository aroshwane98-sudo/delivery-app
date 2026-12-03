/* =========================================================
 *  پانێلی بەڕێوبەر — Admin Dashboard
 *  بینین، گەڕان و تەواوی کردارەکانی (CRUD) لەسەر هەردوو سەب بەیسەکە:
 *  ١. تۆمارەکانی گەیاندن (delivery_records)
 *  ٢. بەکارهێنەران (usersv2)
 *  ٣. زۆنەکان (zonesv2)
 * ========================================================= */

const AdminView = (() => {

  const $ = (sel, root) => (root || document).querySelector(sel);

  // ڕۆژەکانی حەفتە بە ڕیزی کوردی (شەممە دەستپێکە) — ناوەکان هاوتای UI.weekdayKu
  const WEEKDAY_OPTIONS = ['شەممە', 'یەکشەممە', 'دووشەممە', 'سێشەممە', 'چوارشەممە', 'پێنجشەممە', 'هەینی'];

  let container = null;
  let refreshTimer = null;

  let state = {
    subtab: 'records', // 'records' | 'users' | 'zones' | 'vehicles' | 'trash'
    loading: false,

    // خشتەی تۆمارەکان
    records: [],
    // لە یەکی ئەم مانگە تا ئەمڕۆ بە خۆکاری
    from: UI.monthStartStr(),
    to: UI.todayStr(),
    recordSearch: '',
    selectedUser: '', // دانە بەدانەی یوسەرەکان
    dayFilter: '', // فلتەری ڕۆژەکانی حەفتە
    recSort: { key: 'record_date', dir: 'desc' }, // ڕیزکردنی خشتە بە داگرتن لەسەر سەرپەڕە

    // خشتەی بەکارهێنەران
    users: [],
    userSearch: '',
    userProfFilter: '',
    showAllPass: false, // پشاندانی هەموو تێپەڕەوشەکان

    // خشتەی زۆنەکان
    zones: [],
    zoneSearch: '',
    vehicles: [],
    vehiclesError: '',
    vehicleSearch: '',

    // ڕەشکراوەکان
    trashSearch: '',
    trashKind: '',

    secondOnly: false, // تەنها باری دووەم پیشان بدە
    firstOnly: false,  // تەنها باری یەکەم پیشان بدە
    outZoneOnly: false, // تەنها تۆمارەکانی دەرێی زۆن (هەمان فلتەری فۆڕمی ڕاپۆرت)
    arrivalOnly: false, // تەنها تۆمارەکانی گەشتنەوە (هەمان فلتەری فۆڕمی ڕاپۆرت)
  };

  const norm = s => UI.toLatinDigits(String(s || ''))
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ی').replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ').trim().toLowerCase();

  // ئایا تۆمارەکە باری دووەم/سێیەمە؟ — بەپێی پاشگری ناوی شۆفێر، دابەشکار یان مەندوب («دوو»/«سێ»)
  const cargoIdxOf = r => {
    if (!r) return 0;
    const d = String(r.driver || '').replace(/\s*\+\s*$/, '').trim();
    if (/(?:^|\s)دوو$/.test(d) || /\bدوو\b/.test(d)) return 1;
    if (/(?:^|\s)سێ$/.test(d) || /\bسێ\b/.test(d)) return 2;
    const dist = String(r.distributor || '').replace(/\s*\+\s*$/, '').trim();
    if (/(?:^|\s)دوو$/.test(dist) || /\bدوو\b/.test(dist)) return 1;
    if (/(?:^|\s)سێ$/.test(dist) || /\bسێ\b/.test(dist)) return 2;
    const del = String(r.delegate || '').replace(/\s*\+\s*$/, '').trim();
    if (/(?:^|\s)دوو$/.test(del) || /\bدوو\b/.test(del)) return 1;
    if (/(?:^|\s)سێ$/.test(del) || /\bسێ\b/.test(del)) return 2;
    return 0;
  };

  /* دووگمەی بارەکان — سووڕانەوە: «١» هەموو دەرچوونەکان ← «٢» تەنها باری یەکەم ← «٠» تەنها باری دووەم ← «١» ...
   * ژمارەکە نیشانی ئەو دۆخەیە کە لەسەر شاشەیە؛ داگرتن دەچێتە دۆخی دواتر (ئایکۆنەکە ژمارەی دۆخی نوێ پیشان دەدات). */
  const cargoModeLabel = () => state.secondOnly ? '0' : (state.firstOnly ? '2' : '1');
  const cargoModeTitle = () => state.secondOnly ? 'ئێستا: تەنها باری دووەم — داگرتن: هەموو دەرچوونەکان'
    : (state.firstOnly ? 'ئێستا: تەنها باری یەکەم — داگرتن: تەنها باری دووەم' : 'ئێستا: هەموو دەرچوونەکان — داگرتن: تەنها باری یەکەم');
  const cycleCargoMode = () => {
    if (state.secondOnly) { state.secondOnly = false; state.firstOnly = false; }
    else if (state.firstOnly) { state.firstOnly = false; state.secondOnly = true; }
    else { state.firstOnly = true; }
  };
  const syncCargoBtn = btn => {
    btn.textContent = cargoModeLabel();
    btn.title = cargoModeTitle();
    btn.classList.toggle('active', !!(state.firstOnly || state.secondOnly));
  };

  /* بەتەنیا دەرچوون — خانەی دابەشکار «بەتەنها» (یان بەتەنیا / تەنها) بێت،
   * و خانەی سایەق تەنها یەک ناوی تێدا بێت (پاشگری دوو/سێ ڕێگەپێدراوە، «و» + ناوی تر نا) */
  const ALONE_RE = /(?:^|\s)(?:بە\s*)?(?:تەنها|تەنیا)(?:\s|$)/;
  const isAloneDistributor = v => ALONE_RE.test(UI.norm(v));
  const isSingleDriver = v => {
    const t = UI.norm(v).replace(/\s*\+\s*$/, '').replace(/\s*(?:دوو|سێ)$/, '').trim();
    if (!t) return false;
    return t.split(/\s+و\s+|\s*\(\s*و\s*\)\s*|\s*[,،&+/]\s*/).filter(Boolean).length === 1;
  };
  const isAloneTrip = r => !!r && isAloneDistributor(r.distributor) && isSingleDriver(r.driver);

  // هەڵبژاردەی فلتەری بەکارهێنەر ئایدی یوسەرە لە usersv2 — نەک ناو
  function selectedUserObj() {
    if (!state.selectedUser) return null;
    return state.users.find(u => String(u.id) === String(state.selectedUser)) || null;
  }

  // هاوتاکردنی تۆمار لەگەڵ بەکارهێنەر — بە ئایدی ئەگەر هەبێت، ئەگینا بە ناو
  function userMatchesRecord(user, r) {
    if (!user || !r) return false;
    return (
      UI.recMatchesUser(r, 'driver', user) ||
      UI.recMatchesUser(r, 'distributor', user) ||
      UI.recMatchesUser(r, 'delegate', user)
    );
  }

  /* ---------------- بارکردنی داتا ---------------- */

  async function loadData({ silent = false } = {}) {
    if (!silent) {
      state.loading = true;
      if (container) {
        const wrap = $('#admin-content', container);
        if (wrap) wrap.classList.add('loading');
      }
    }

    try {
      // هێنانی لیستەکان (usersv2 + zonesv2) — لە کاشەوە ئەگەر نوێ بێت
      // (پاش هەر گۆڕانکارییەک کاشەکە بە خۆکاری نوێ دەکرێتەوە) — بۆ خێرایی
      const ls = await Store.loadLists();
      state.users = ls.users || [];
      state.zones = ls.zones || [];
      // سەیارەکان — ڕاستەوخۆ لە Supabase (نەک کاش) و هەڵەکەش پیشان دەدرێت
      try {
        const freshVeh = await API.Lists.vehicles();
        state.vehicles = Array.isArray(freshVeh) ? freshVeh : [];
        state.vehiclesError = '';
        if ((ls.vehicles || []).length !== state.vehicles.length) Store.invalidateLists();
      } catch (verr) {
        state.vehicles = ls.vehicles || [];
        state.vehiclesError = verr.message || String(verr);
      }

      // هێنانی تۆمارەکان (delivery_records) بەپێی بەروار
      const params = { select: '*', order: 'record_date.desc,id.desc' };
      const range = [];
      if (state.from) range.push(`gte.${state.from}`);
      if (state.to) range.push(`lte.${state.to}`);
      if (range.length) params.record_date = range;

      state.records = await API.Records.list(params);

      renderContent();
    } catch (err) {
      UI.toast('هەڵە لە بارکردنی زانیارییەکان: ' + err.message, 'error', 4200);
    } finally {
      state.loading = false;
      if (container) {
        const wrap = $('#admin-content', container);
        if (wrap) wrap.classList.remove('loading');
      }
    }
  }

  /* ---------------- فلتەرکردنی داتاکان ---------------- */

  function filteredRecords() {
    let rows = state.records || [];

    // فلتەری دانە بەدانەی یوسەرەکان — بە ئایدی
    if (state.selectedUser) {
      const su = selectedUserObj();
      if (su) rows = rows.filter(r => userMatchesRecord(su, r));
    }

    // فلتەری ڕۆژەکانی حەفتە — بەپێی ڕۆژی بەرواری تۆمارەکە
    if (state.dayFilter) {
      rows = rows.filter(r => r.record_date && UI.weekdayKu(new Date(r.record_date + 'T00:00:00')) === state.dayFilter);
    }

    // گەڕان
    if (state.recordSearch) {
      const q = norm(state.recordSearch);
      rows = rows.filter(r =>
        [r.driver, r.distributor, r.delegate, r.zone, r.vehicle, r.receipt_number]
          .some(v => norm(v).includes(q))
      );
    }

    // تەنها باری دووەم — ئەو بارانەی دوای دەرچوونی یەکەم تۆمارکراون (پاشگری دوو/سێ)
    if (state.secondOnly) {
      rows = rows.filter(r => cargoIdxOf(r) >= 1);
    }
    if (state.firstOnly) {
      rows = rows.filter(r => cargoIdxOf(r) === 0);
    }

    // فلتەری دەرێی زۆن — تۆمارەکانی دەرێی زۆن کردووە بەبێ گەشتنەوە (وەک فۆڕمی ڕاپۆرت)
    if (state.outZoneOnly) {
      rows = rows.filter(r => r.out_zone_time && !r.arrival_time);
    }
    // فلتەری گەشتنەوە — تۆمارەکانی گەشتنەوەیان ئەنجام داوە
    if (state.arrivalOnly) {
      rows = rows.filter(r => !!r.arrival_time);
    }

    // ڕیزکردن بەپێی ستوونی هەڵبژێردراو (بە داگرتن لەسەر سەرپەڕە)
    const s = state.recSort || { key: 'record_date', dir: 'desc' };
    const dir = s.dir === 'asc' ? 1 : -1;
    const numKeys = ['cargo_weight', 'pieces_count', 'receipt_number', 'collected_money'];
    rows = [...rows].sort((a, b) => {
      if (numKeys.includes(s.key)) {
        return (Number(a[s.key] || 0) - Number(b[s.key] || 0)) * dir;
      }
      const c = String(a[s.key] || '').localeCompare(String(b[s.key] || ''), 'ckb');
      if (c !== 0) return c * dir;
      return (Number(a.id || 0) - Number(b.id || 0)) * dir;
    });
    return rows;
  }

  function filteredUsers() {
    let rows = state.users || [];
    if (state.userProfFilter) {
      rows = rows.filter(u => u.profession === state.userProfFilter);
    }
    if (state.userSearch) {
      const q = norm(state.userSearch);
      rows = rows.filter(u =>
        [u.username, u.profession, u.password, u.phone_number_1, u.phone_number_2, u.location].some(v => norm(v).includes(q))
      );
    }
    return rows;
  }

  function filteredZones() {
    let rows = state.zones || [];
    if (state.zoneSearch) {
      const q = norm(state.zoneSearch);
      rows = rows.filter(z => norm(z.name).includes(q));
    }
    return rows;
  }

  /* شاردنەوە/پشاندانی توخمێک لای هەموو یوسەرەکان */
  const canToggleHidden = () => Perms.canAct(App.getUser(), 'admin_toggle_hidden');
  const hideBtnHtml = (kind, id, cls) => {
    if (!canToggleHidden()) return '';
    const h = Store.isHidden(kind, id);
    return `<button type="button" class="${cls} adm-hide-btn" data-kind="${kind}" data-id="${UI.esc(String(id))}" title="${h ? 'پشاندان لای هەموو' : 'شاردنەوە لای هەموو'}">${h ? '🙈' : '👁️'}</button>`;
  };
  const hiddenBadge = (kind, id) => Store.isHidden(kind, id) ? '<span class="chip hidden-badge">🙈 شاردراوە</span>' : '';
  function bindHideButtons(root, getItems) {
    root.querySelectorAll('.adm-hide-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const kind = btn.dataset.kind;
        const id = btn.dataset.id;
        const nowHidden = !Store.isHidden(kind, id);
        btn.disabled = true;
        try {
          await Store.setHidden(kind, id, nowHidden);
          UI.toast(nowHidden ? 'لای هەموو یوسەرەکان شاردرایەوە 🙈' : 'لای هەموو یوسەرەکان پیشان دەدرێت 👁️', 'success');
          renderContent();
        } catch (err) {
          btn.disabled = false;
          UI.toast('هەڵە لە پاشەکەوتکردن: ' + err.message, 'error', 4200);
        }
      });
    });
  }

  /* ژمارەی سەیارە — ناوی ستوونەکە بە دۆزینەوە لە ڕیزەکان (یان CONFIG.VEHICLE_COLUMN) */
  const VEH_KEYS = ['vehicle_number', 'plate_number', 'number', 'name', 'vehicle', 'plate'];
  const VEH_SKIP = ['id', 'created_at', 'updated_at', 'inserted_at'];
  function vehicleKeyOf(row) {
    if (!row) return null;
    const k = VEH_KEYS.find(x => row[x] !== undefined && row[x] !== null);
    if (k) return k;
    // ناوی ستوونەکە نەزانراو — یەکەم ستوونی نادیاری (نە id و نە بەروار)
    return Object.keys(row).find(x => !VEH_SKIP.includes(x) && row[x] !== null && row[x] !== undefined) || null;
  }
  function vehicleKey() {
    for (const r of (state.vehicles || [])) { const k = vehicleKeyOf(r); if (k) return k; }
    return CONFIG.VEHICLE_COLUMN || 'vehicle_number';
  }
  const vehicleLabel = r => {
    if (!r) return '';
    const k = vehicleKeyOf(r);
    return String((k && r[k]) ?? '').trim();
  };

  function filteredVehicles() {
    let rows = state.vehicles || [];
    if (state.vehicleSearch) {
      const q = norm(state.vehicleSearch);
      rows = rows.filter(r => norm(vehicleLabel(r)).includes(q));
    }
    return rows;
  }

  /* ---------------- ڕێندەری سەرەکی ---------------- */

  function render(el) {
    container = el;
    el.classList.add('page-admin');
    if (!state.from) state.from = UI.monthStartStr();
    if (!state.to) state.to = UI.todayStr();

    el.innerHTML = `
      <section class="card" style="padding:14px 18px 12px">
        <div class="admin-header-row">
          <div>
            <h2 class="hero-title"><span class="sec-icon">${UI.icon('shield', 20)}</span> پانێلی بەڕێوەبردن</h2>
            <p class="hero-sub">تەواوی داتاکانی هەر دوو پڕۆژەی Supabase و کۆنتڕۆڵی CRUD</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px">
            <button type="button" class="chip-btn ${state.outZoneOnly ? 'active' : ''}" id="admin-out-zone-only" title="تەنها ئەو گەشتانە پیشان بدە کە دەرێی زۆنیان تۆمارکردووە">🚏 دەرێی زۆن</button>
            <button type="button" class="chip-btn ${state.arrivalOnly ? 'active' : ''}" id="admin-arrival-only" title="تەنها ئەو گەشتانە پیشان بدە کە گەشتنەوەیان تۆمارکردووە">🏁 گەشتنەوە</button>
            <button class="btn btn-ghost btn-sm" id="admin-refresh-btn">⟳ نوێکردنەوە</button>
          </div>
        </div>

        <!-- بەشەکان (Subtabs) — بەپێی دەسەڵاتەکان -->
        <div class="admin-tabs" id="admin-subtabs">
          ${Perms.canView(App.getUser(), 'admin_records') ? `
          <button type="button" class="admin-tab-btn ${state.subtab === 'records' ? 'active' : ''}" data-sub="records">
            <span class="sec-icon">${UI.icon('truck', 15)}</span> تۆمارەکان <span class="badge-count" id="badge-records-count">${state.records.length}</span>
          </button>` : ''}
          ${Perms.canView(App.getUser(), 'admin_users') ? `
          <button type="button" class="admin-tab-btn ${state.subtab === 'users' ? 'active' : ''}" data-sub="users">
            <span class="sec-icon">${UI.icon('users', 15)}</span> بەکارهێنەران <span class="badge-count" id="badge-users-count">${state.users.length}</span>
          </button>` : ''}
          ${Perms.canView(App.getUser(), 'admin_zones') ? `
          <button type="button" class="admin-tab-btn ${state.subtab === 'zones' ? 'active' : ''}" data-sub="zones">
            <span class="sec-icon">${UI.icon('map', 15)}</span> زۆنەکان <span class="badge-count" id="badge-zones-count">${state.zones.length}</span>
          </button>` : ''}
          ${Perms.canView(App.getUser(), 'admin_vehicles') ? `
          <button type="button" class="admin-tab-btn ${state.subtab === 'vehicles' ? 'active' : ''}" data-sub="vehicles">
            <span class="sec-icon">${UI.icon('truck', 15)}</span> سەیارەکان <span class="badge-count" id="badge-vehicles-count">${state.vehicles.length}</span>
          </button>` : ''}
          ${Perms.canView(App.getUser(), 'admin_trash') ? `
          <button type="button" class="admin-tab-btn ${state.subtab === 'trash' ? 'active' : ''}" data-sub="trash">
            <span class="sec-icon">${UI.icon('trash', 15)}</span> ڕەشکراوەکان <span class="badge-count" id="badge-trash-count">${Trash.list().length}</span>
          </button>` : ''}
          <!-- فۆڕمی پیشە — تەنها لە مۆبایل لێرە دەردەکەوێت (لە دیسکتۆپ لە باڕی خوارەوەیە) -->
          <button type="button" class="admin-tab-btn admin-mobile-only" id="admin-professions-btn" title="فۆڕمی پیشە و دەسەڵاتەکان">
            <span class="sec-icon">${UI.icon('badge', 15)}</span> پیشەکان
          </button>
        </div>
      </section>

      <div id="admin-content"></div>`;

    // دووگمەی «پیشەکان» — لە مۆبایل فۆڕمی پیشە دەکاتەوە (لە دیسکتۆپ تابی باڕی خوارەوەیە)
    $('#admin-professions-btn', el)?.addEventListener('click', () => App.switchTab('professions'));

    // ئەگەر بەشی چالاک بەپێی دەسەڵاتەکان نەبینرێت، بگەڕێ بۆ یەکەم بەشی بینراو
    const visibleSubs = [...el.querySelectorAll('.admin-tab-btn[data-sub]')].map(b => b.dataset.sub);
    if (!visibleSubs.includes(state.subtab) && visibleSubs.length) {
      state.subtab = visibleSubs[0];
      el.querySelectorAll('.admin-tab-btn').forEach(x => x.classList.toggle('active', x.dataset.sub === state.subtab));
    }
    if (!visibleSubs.length) {
      $('#admin-content', el).innerHTML = `<div class="empty-state"><div class="empty-ico">🔒</div><p>هیچ بەشێک لە پانێلی بەڕێوەبردن بۆ پیشەکەت چالاک نەکراوە.</p></div>`;
      $('#admin-refresh-btn', el)?.addEventListener('click', () => loadData());
      return;
    }

    // گۆڕینی بەشەکان
    el.querySelectorAll('.admin-tab-btn[data-sub]').forEach(b => {
      b.addEventListener('click', () => {
        state.subtab = b.dataset.sub;
        el.querySelectorAll('.admin-tab-btn').forEach(x => x.classList.toggle('active', x.dataset.sub === state.subtab));
        renderContent();
      });
    });

    $('#admin-refresh-btn', el).addEventListener('click', () => loadData());

    // فلتەری دەرێی زۆن / گەشتنەوە — هەمان تایبەتی فۆڕمی ڕاپۆرت:
    // تەنها ئەو گەشتانە پیشان دەدات کە دەرێی زۆن یان گەشتنەوەیان تۆمارکراوە
    const tripFilterHandler = (key, otherKey) => () => {
      state[key] = !state[key];
      if (state[key]) state[otherKey] = false;
      $('#admin-out-zone-only', el)?.classList.toggle('active', state.outZoneOnly);
      $('#admin-arrival-only', el)?.classList.toggle('active', state.arrivalOnly);
      if (state.subtab !== 'records') {
        // ئەگەر لە بەشێکی تری پانێلەکە بێت، بگەڕێتەوە بۆ تۆمارەکان
        state.subtab = 'records';
        el.querySelectorAll('.admin-tab-btn').forEach(x => x.classList.toggle('active', x.dataset.sub === 'records'));
        renderContent();
      } else {
        renderRecordsResults($('#admin-content', container));
      }
    };
    $('#admin-out-zone-only', el).addEventListener('click', tripFilterHandler('outZoneOnly', 'arrivalOnly'));
    $('#admin-arrival-only', el).addEventListener('click', tripFilterHandler('arrivalOnly', 'outZoneOnly'));

    loadData();
    start();
  }

  function renderContent() {
    const wrap = $('#admin-content', container);
    if (!wrap) return;

    // نوێکردنەوەی ژمارەی باجەکان
    const br = $('#badge-records-count', container);
    if (br) br.textContent = state.records.length;
    const bu = $('#badge-users-count', container);
    if (bu) bu.textContent = state.users.length;
    const bz = $('#badge-zones-count', container);
    if (bz) bz.textContent = state.zones.length;
    const bv = $('#badge-vehicles-count', container);
    if (bv) bv.textContent = state.vehicles.length;
    const bt = $('#badge-trash-count', container);
    if (bt) bt.textContent = Trash.list().length;

    if (state.subtab === 'records') renderRecordsTab(wrap);
    else if (state.subtab === 'users') renderUsersTab(wrap);
    else if (state.subtab === 'zones') renderZonesTab(wrap);
    else if (state.subtab === 'vehicles') renderVehiclesTab(wrap);
    else if (state.subtab === 'trash') renderTrashTab(wrap);
  }

  function renderRecordsTab(wrap) {
    wrap.innerHTML = `
      <section class="card filter-card">
        <div class="admin-header-row" style="margin-bottom:8px">
          <div>
            <h3 style="font-size:1.02rem;font-weight:800"><span class="sec-icon">${UI.icon('truck')}</span> تۆمارەکانی گەیاندن</h3>
            <p class="muted" style="font-size:0.8rem">بینین، فلتەرکردن، ڕیزکردن، پرێنتکردن و هەناردەی فرە-شیتی ئێکسڵ</p>
          </div>
          <div class="admin-actions-bar">
            <button type="button" class="btn btn-ghost btn-sm" id="admin-print-btn" title="پرێنتکردنی داتای فلتەرکراو">
              🖨️ پرێنتکردن
            </button>
            <button type="button" class="btn btn-ghost btn-sm" id="admin-excel-btn" title="هەناردەکردنی بەکارهێنەران بۆ ئێکسڵ">
              📊 بەئێکسڵکردن
            </button>
            <button type="button" class="btn btn-ghost btn-sm" id="admin-fix-ids-btn" title="پڕکردنەوەی ئایدی تۆمارە کۆنەکان لە usersv2">
              🔗 ئایدیەکان ڕێکبخە
            </button>
          </div>
        </div>

        <div class="date-range-compact with-toggle">
          <div class="field compact-field"><label>لە بەروار</label><input type="date" id="adm-from" value="${state.from}"></div>
          <div class="field compact-field"><label>بۆ بەروار</label><input type="date" id="adm-to" value="${state.to}"></div>
          <button type="button" class="field-toggle-btn rep-view-btn ${(state.firstOnly || state.secondOnly) ? 'active' : ''}" id="adm-second-only" title="${cargoModeTitle()}">${cargoModeLabel()}</button>
        </div>

        <div class="field-row">
          <div class="field" style="flex:1.2">
            <label>فلتەری بەکارهێنەر (دانە بەدانەی یوسەرەکان)</label>
            <select id="adm-user-filter">
              <option value="">هەموو بەکارهێنەران</option>
              ${state.users.map(u => `
                <option value="${UI.esc(String(u.id))}" ${String(state.selectedUser) === String(u.id) ? 'selected' : ''}>
                  ${UI.esc(u.username)} (${UI.esc(u.profession || 'تر')})
                </option>`).join('')}
            </select>
          </div>
          <div class="field" style="flex:1">
            <label>ڕۆژەکانی حەفتە</label>
            <select id="adm-day-filter">
              <option value="">هەموو ڕۆژەکان</option>
              ${WEEKDAY_OPTIONS.map(d => `<option value="${UI.esc(d)}" ${state.dayFilter === d ? 'selected' : ''}>${UI.esc(d)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="flex:1.8">
            <label>گەڕان</label>
            <input type="search" id="adm-rec-search" placeholder="شۆفێر، دابەشکار، مەندوب، زۆن، سەیارە..." value="${UI.esc(state.recordSearch)}">
          </div>
          <div class="field" style="flex:0.8">
            <label>خانەی دەستپێک</label>
            <input type="time" id="adm-base-time" value="${UI.esc(Store.getBaseTime())}" title="کاتی دەستپێکی گشت تۆمارەکان — کاتی کارکردن = گەشتنەوە − ئەم کاتە. گۆڕانکاری پێویستی بە دڵنیایی هەیە و بۆ هەموو ئامێرەکان دەگات">
          </div>
        </div>
      </section>

      <div id="adm-rec-results"></div>`;

    // ئیڤێنتەکان
    $('#adm-from', wrap).addEventListener('change', e => { state.from = e.target.value; loadData(); });
    $('#adm-to', wrap).addEventListener('change', e => { state.to = e.target.value; loadData(); });
    $('#adm-user-filter', wrap).addEventListener('change', e => { state.selectedUser = e.target.value; renderRecordsResults(wrap); });
    $('#adm-day-filter', wrap).addEventListener('change', e => { state.dayFilter = e.target.value; renderRecordsResults(wrap); });
    $('#adm-rec-search', wrap).addEventListener('input', e => { state.recordSearch = e.target.value; renderRecordsResults(wrap); });
    $('#adm-second-only', wrap).addEventListener('click', e => {
      cycleCargoMode();
      syncCargoBtn(e.currentTarget);
      renderRecordsResults(wrap);
    });

    // خانەی دەستپێک — کاتی دەستپێکی کار بۆ تۆمارەکانی ئەمڕۆ بەدواوە؛ لە کۆنفیگی ناوەندیدا پاشەکەوت دەکرێت
    $('#adm-base-time', wrap).addEventListener('change', async e => {
      const newVal = e.target.value;
      const oldVal = Store.getBaseTime();
      if (newVal === oldVal) return;
      const ok = await UI.confirmDialog(
        `دڵنیایت لە گۆڕینی کاتی دەستپێک بۆ «${newVal || '—'}»؟ (کاتی ئێستا: ${oldVal || '—'})\nتەنها تۆمارەکانی ئەمڕۆ بەدواوە بەپێی کاتی نوێ حیساب دەکرێنەوە — داتاکانی ڕابردوو بێگوێرانەوە دەمێننەوە.`,
        { okLabel: 'بەڵێ، بیگۆڕە', cancelLabel: 'نەخێر' }
      );
      if (ok) {
        try {
          await Store.setBaseTime(newVal);
          // نوێکردنەوەی average_time بۆ تۆمارەکانی ئەمڕۆ بەدواوە (کاتی نوێ) — ڕابردوو دەست ناڵێدرێت
          UI.btnLoading(e.target, true, '...');
          let updated = 0;
          try {
            const today = UI.todayStr();
            const rows = (await API.Records.list({ 'record_date': `gte.${today}` })) || [];
            for (const r of rows) {
              if (!r.arrival_time) continue;
              const mins = UI.durationMinutes(newVal || r.record_time, r.arrival_time);
              const av = UI.durationToHMM(mins);
              if (av && av !== (r.average_time || null)) {
                await API.Records.update(r.id, { average_time: av });
                updated++;
              }
            }
          } catch (err) {
            console.warn('هەڵە لە نوێکردنەوەی average_time:', err);
          } finally {
            UI.btnLoading(e.target, false);
          }
          UI.toast(`کاتی دەستپێک نوێکرایەوە ✓ — ${UI.fmtNum(updated)} تۆماری ئەمڕۆ بە کاتی نوێ حیسابکرانەوە (ڕابردوو بێگوێرانەوە)`, 'success', 5000);
          renderRecordsResults(wrap);
        } catch (err) {
          UI.toast('هەڵە لە پاشەکەوتکردن: ' + err.message, 'error', 4200);
          e.target.value = oldVal;
        }
      } else {
        e.target.value = oldVal;
      }
    });
    $('#admin-print-btn', wrap).addEventListener('click', () => printRecords());
    $('#admin-excel-btn', wrap).addEventListener('click', () => openExcelExportModal({ from: state.from, to: state.to, records: state.records }));
    $('#admin-fix-ids-btn', wrap).addEventListener('click', () => runUserIdBackfill());

    renderRecordsResults(wrap);
  }

  // تەنها بەشە ئەنجامەکان (کۆیەکان + خشتە) نوێ دەکاتەوە، بێ دەستکاری خانەی گەڕان
  function renderRecordsResults(wrap) {
    const resultsEl = $('#adm-rec-results', wrap);
    if (!resultsEl) return;

    const rows = filteredRecords();

    // جیاکردنەوەی بارەکان بەپێی پاشگری ناوی شۆفێر («دوو»/«سێ» = باری دووەم/سێیەم)
    const dupMap = UI.dupWatchMap(state.records);
    const dupStyle = (r, f) => (dupMap.get(r.id) && dupMap.get(r.id).has(f)) ? 'color:#ef4444;font-weight:700' : '';
    const firstRows = rows.filter(r => cargoIdxOf(r) === 0);
    const secondRows = rows.filter(r => cargoIdxOf(r) >= 1);

    // کۆیەکان — بۆ لیستێکی دیاریکراوی تۆمارەکان
    const computeTotals = list => list.reduce((a, r) => {
      const d = UI.recordDurationMinutes(r);
      return {
        weight: a.weight + UI.cleanInt(r.cargo_weight),
        pieces: a.pieces + UI.cleanInt(r.pieces_count),
        receipts: a.receipts + UI.cleanInt(r.receipt_number),
        money: a.money + UI.cleanInt(r.collected_money),
        workMins: a.workMins + (d === null ? 0 : d),
        workCount: a.workCount + (d === null ? 0 : 1),
      };
    }, { weight: 0, pieces: 0, receipts: 0, money: 0, workMins: 0, workCount: 0 });

    const totalsCardsHtml = (list, totals) => {
      const totalCards = {
        trips: { val: UI.fmtNum(list.length), lbl: 'گەشت' },
        weight: { val: UI.fmtNum(totals.weight), lbl: 'کۆی کێش (کگم)' },
        pieces: { val: UI.fmtNum(totals.pieces), lbl: 'کۆی پارچە' },
        receipts: { val: UI.fmtNum(totals.receipts), lbl: 'کۆی وەسڵ' },
        workTime: { val: UI.fmtDuration(totals.workCount ? totals.workMins : null), lbl: `کۆی کاتی کارکردن (${totals.workCount} گەشت)`, style: 'font-size:0.98rem' },
        money: { val: UI.fmtNum(totals.money), lbl: 'کۆی پارە (د.ع)', accent: true },
      };
      return CONFIG.TOTAL_CARDS
        .filter(c => totalCards[c.key] && !Store.isTotalHidden(c.key))
        .map(c => {
          const d = totalCards[c.key];
          return `<div class="total-card${d.accent ? ' accent' : ''}"><span class="total-val"${d.style ? ` style="${d.style}"` : ''}>${d.val}</span><span class="total-lbl">${d.lbl}</span></div>`;
        }).join('');
    };

    // ستوونەکانی خشتە — هەر ستوونێک دانە دانە دەشاردرێتەوە
    const COLS = [
      { key: 'record_date', label: 'بەروار', cls: 'nowrap', render: r => UI.esc(r.record_date || '—') },
      { key: 'weekday', label: 'ڕۆژی حەفتە', render: r => r.record_date ? UI.weekdayKu(new Date(r.record_date + 'T00:00:00')) : '—' },
      { key: 'driver', label: 'شۆفێر', styleFn: r => dupStyle(r, 'driver'), render: r => `<b>${UI.esc(r.driver || '—')}</b>` },
      { key: 'distributor', label: 'دابەشکار', styleFn: r => dupStyle(r, 'distributor'), render: r => UI.esc(r.distributor || '—') },
      { key: 'delegate', label: 'مەندوب', render: r => UI.esc(r.delegate || '—') },
      { key: 'zone', label: 'زۆن', render: r => UI.esc(r.zone || '—') },
      { key: 'vehicle', label: 'سەیارە', styleFn: r => dupStyle(r, 'vehicle'), render: r => UI.esc(r.vehicle || '—') },
      { key: 'cargo_weight', label: 'کێش', render: r => UI.fmtNum(r.cargo_weight) },
      { key: 'pieces_count', label: 'پارچە', render: r => UI.fmtNum(r.pieces_count) },
      { key: 'receipt_number', label: 'وەسڵ', render: r => UI.fmtNum(r.receipt_number) },
      { key: 'record_time', label: 'دەرچوون', render: r => UI.esc(r.record_time || '—') },
      { key: 'in_zone_time', label: 'ناو زۆن', render: r => UI.esc(r.in_zone_time || '—') },
      { key: 'out_zone_time', label: 'دەرێی زۆن', render: r => UI.esc(r.out_zone_time || '—') },
      { key: 'arrival_time', label: 'گەشتنەوە', render: r => UI.esc(r.arrival_time || '—') },
      { key: 'work_time', label: 'کاتی کارکردن', cls: 'nowrap', styleFn: r => ((r.record_time && r.arrival_time) || r.work_time) ? 'color:var(--accent);font-weight:700' : '', render: r => UI.workTimeDisplay(r) },
      { key: 'collected_money', label: 'پارەی هێنراوە', cls: 'money-cell', render: r => UI.fmtNum(r.collected_money) },
    ];
    const visCols = COLS.filter(c => !Store.isColHidden(c.key));
    const colCount = visCols.length;

    const thHtml = visCols.map(c => {
      const active = state.recSort.key === c.key;
      const arrow = active ? (state.recSort.dir === 'asc' ? '▲' : '▼') : '↕';
      return `<th class="sortable ${active ? 'sorted' : ''}" data-sort="${c.key}" title="بۆ ڕیزکردن داگرتنی بکە">${c.label}<span class="sort-arrow">${arrow}</span></th>`;
    }).join('');

    const rowCells = r => visCols.map(c => {
      const st = c.styleFn ? c.styleFn(r) : '';
      return `<td data-label="${UI.esc(c.label)}"${c.cls ? ` class="${c.cls}"` : ''}${st ? ` style="${st}"` : ''}>${c.render(r)}</td>`;
    }).join('');

    // تۆتاڵەکان — بە ئاسایی تەنها باری یەکەم؛ کاتێک دوگمەی «تەنها باری دووەم» چالاکە تەنها باری دووەم پیشان دەدرێت
    const totalsHtml = state.secondOnly ? `
      <div class="totals-section">
        <div class="totals-section-head second">🚚 کۆیەکان — باری دووەم <span class="totals-count">${UI.fmtNum(secondRows.length)} گەشت</span></div>
        <div class="totals-grid">${totalsCardsHtml(secondRows, computeTotals(secondRows))}</div>
      </div>` : `
      <div class="totals-section">
        <div class="totals-section-head">🚚 کۆیەکان — باری یەکەم <span class="totals-count">${UI.fmtNum(firstRows.length)} گەشت</span></div>
        <div class="totals-grid">${totalsCardsHtml(firstRows, computeTotals(firstRows))}</div>
      </div>`;

    resultsEl.innerHTML = `
      ${totalsHtml}

      <div class="card table-card">
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>${thHtml}</tr>
            </thead>
            <tbody>
              ${!rows.length ? `<tr><td colspan="${colCount}" style="text-align:center;padding:30px;color:var(--muted)">هیچ تۆمارێک بەردەست نییە.</td></tr>` :
        rows.map(r => `<tr class="clickable-row" data-id="${r.id}">${rowCells(r)}</tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    // ڕیزکردن بە داگرتن لەسەر ناوی ستوونەکان
    resultsEl.querySelectorAll('th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.recSort.key === key) {
          state.recSort.dir = state.recSort.dir === 'asc' ? 'desc' : 'asc';
        } else {
          state.recSort = { key, dir: 'asc' };
        }
        renderRecordsResults(wrap);
      });
    });

    resultsEl.querySelectorAll('tbody tr.clickable-row').forEach(row => {
      row.addEventListener('click', e => {
        if (e.target.closest('button')) return;
        if (Store.getSettings().rowClickFullscreen !== false) {
          const id = Number(row.dataset.id);
          const r = state.records.find(x => x.id === id);
          if (r) UI.openRecordFullscreen(r, {
            onEdit: rec => DriverView.openEditDataModal(rec, {
              onSave: () => loadData({ silent: true })
            }),
            onDelete: rec => deleteRecord(rec)
          });
        }
      });
    });
  }

  /* ---------------- گرووپی ناو و خانە ژمارەییەکان (هاوشێوەی فۆڕمی دەرچوون) ---------------- */

  const createRecNameGroup = (opts = {}) => {
    const title = opts.title || '';
    const items = opts.items || (() => []);
    const max = opts.max || 4;
    const addTitle = opts.addTitle || 'زیادکردنی خانەی تر';

    const el = document.createElement('div');
    el.className = 'name-group';
    const rows = [];

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn-field-add ng-add';
    addBtn.textContent = '⊞';
    addBtn.title = addTitle;

    const refreshAdd = () => { addBtn.style.display = rows.length >= max ? 'none' : ''; };

    const makeRow = (value, isFirst) => {
      const row = document.createElement('div');
      row.className = 'ng-row' + (isFirst ? ' ng-first' : ' ng-extra');

      const field = document.createElement('div');
      field.className = 'ng-field';
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'ng-input';
      inp.placeholder = title;
      inp.value = value || '';
      field.appendChild(inp);
      row.appendChild(field);

      const btns = document.createElement('div');
      btns.className = 'ng-btns';
      row.appendChild(btns);

      const rowObj = { row, inp, btns, isFirst };
      rows.push(rowObj);
      el.appendChild(row);

      UI.autocomplete(inp, items);
      if (isFirst) {
        btns.appendChild(addBtn);
      } else {
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'btn-field-add ng-remove active';
        rm.textContent = '✕';
        rm.title = 'سڕینەوە';
        rm.addEventListener('click', () => {
          const idx = rows.indexOf(rowObj);
          if (idx >= 0) rows.splice(idx, 1);
          row.remove();
          refreshAdd();
        });
        btns.appendChild(rm);
      }
      refreshAdd();
      return rowObj;
    };

    const initial = Array.isArray(opts.initial) && opts.initial.length ? opts.initial : [''];
    makeRow(initial[0] || '', true);
    for (let i = 1; i < Math.min(initial.length, max); i++) makeRow(initial[i], false);

    addBtn.addEventListener('click', () => {
      if (rows.length >= max) return;
      const r = makeRow('', false);
      r.inp.focus();
    });

    return {
      el,
      getValues: () => rows.map(r => r.inp.value.trim()).filter(Boolean),
      joined: (sep = ' و ') => rows.map(r => r.inp.value.trim()).filter(Boolean).join(sep),
      clearInvalid: () => rows.forEach(r => r.inp.classList.remove('invalid')),
      markFirstInvalid: () => { if (rows[0]) rows[0].inp.classList.add('invalid'); },
    };
  };

  const wireRecExprField = (inp, opts = {}) => {
    if (!inp) return;
    UI.wireThousands(inp, { allowOperators: true });

    if (opts.maxDigits) {
      inp.addEventListener('input', () => {
        const raw = inp.value;
        if (!UI.hasOperator(raw)) {
          const latin = UI.toLatinDigits(raw).replace(/[^0-9]/g, '');
          if (latin.length > opts.maxDigits) {
            inp.value = latin.slice(0, opts.maxDigits);
          }
        }
      });
    }

    const wrap = document.createElement('div');
    wrap.className = 'expr-wrap';
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);
    inp.classList.add('expr-input');

    const plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'expr-plus-btn';
    plusBtn.tabIndex = -1;
    plusBtn.setAttribute('aria-label', 'کۆکردنەوە');
    plusBtn.textContent = '+';
    wrap.appendChild(plusBtn);

    const syncPlus = () => {
      const v = inp.value.trim();
      const show = !inp.readOnly && !inp.disabled && /[0-9٠-٩۰-۹]$/.test(v);
      plusBtn.classList.toggle('show', show);
    };
    plusBtn.addEventListener('mousedown', e => e.preventDefault());
    plusBtn.addEventListener('click', () => {
      if (inp.dataset.raw) { inp.value = inp.dataset.raw; delete inp.dataset.raw; }
      const v = inp.value.trim();
      if (!/[0-9٠-٩۰-۹]$/.test(v)) return;
      inp.value = v + '+';
      inp.focus();
      try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (_) { }
      syncPlus();
    });
    inp.addEventListener('input', syncPlus);
    inp.addEventListener('focus', () => setTimeout(syncPlus, 0));
    inp.addEventListener('blur', () => setTimeout(syncPlus, 0));
    syncPlus();

    inp.addEventListener('blur', () => {
      const raw = inp.value.trim();
      if (UI.hasOperator(raw)) {
        inp.dataset.raw = raw;
        const total = UI.cleanInt(raw);
        inp.value = UI.fmtNum(total);
        if (opts.maxVal && total > opts.maxVal) {
          inp.classList.add('invalid');
          UI.toast(`کۆی ئەم خانەیە نابێت لە ${opts.maxVal} زیاتر بێت`, 'warning', 3500);
        } else if (opts.minVal && total < opts.minVal) {
          inp.classList.add('invalid');
          UI.toast(`کۆی ئەم خانەیە نابێت لە ${opts.minVal} کەمتر بێت`, 'warning', 3500);
        } else {
          inp.classList.remove('invalid');
        }
      } else {
        delete inp.dataset.raw;
        if (opts.maxVal) {
          const num = UI.cleanInt(raw);
          if (raw !== '' && (num < (opts.minVal ?? 1) || num > opts.maxVal)) {
            inp.classList.add('invalid');
            UI.toast('ژمارەی وەسڵ نابێت لە ٢ ژمارە زیاتر بێت (دەبێت لە نێوان ١ بۆ ٩٩ بێت)', 'warning', 3500);
          } else {
            inp.classList.remove('invalid');
          }
        }
      }
    });
    inp.addEventListener('focus', () => {
      if (inp.dataset.raw) inp.value = inp.dataset.raw;
    });
  };

  const recExprValue = inp => {
    if (!inp) return '';
    const raw = (inp.dataset.raw || '').trim();
    return raw || inp.value.trim();
  };

  async function openRecordModal(rec = null, opts = {}) {
    const isEdit = !!rec;
    // ئەگەر یوسەر و زۆنەکان هێشتا بار نەکرابوون (بۆ نموونە لە فۆڕمی ڕاپۆرتەوە)، لێرە باریان دەکەین
    let listsSnap = null;
    if (!state.users.length || !state.zones.length) {
      try {
        listsSnap = await Store.loadLists();
        if (!state.users.length) state.users = listsSnap.users || [];
        if (!state.zones.length) state.zones = listsSnap.zones || [];
      } catch (_) {}
    }
    // ستوونی average_time — کۆگای کاتی کارکردن؛ خانەی دەستی تەنها کاتێک پیشان دەدرێت
    // کە ستوونەکە لە داتابەیسەکەدا بێت (ئەگینا پاشەکەوتکردن بە PGRST204 شکست دەهێنێت)
    const supportsWorkTime = await API.Records.hasColumn('average_time').catch(() => false);
    const distributors = Store.visible('users', state.users).filter(u => u.profession === CONFIG.PROFESSION_DISTRIBUTOR).map(u => ({ label: u.username }));
    const delegates = Store.visible('users', state.users).filter(u => u.profession === CONFIG.PROFESSION_DELEGATE).map(u => ({ label: u.username }));
    const drivers = Store.visible('users', state.users).filter(u => u.profession === CONFIG.PROFESSION_DRIVER || u.profession === CONFIG.PROFESSION_ASSISTANT).map(u => ({ label: u.username }));
    const zones = Store.visible('zones', state.zones).map(z => ({ label: z.name }));

    const splitList = value => String(value || '').split(/\s+و\s+/).map(s => s.trim()).filter(Boolean);

    const body = document.createElement('div');
    body.innerHTML = `
      <form id="adm-rec-form" novalidate>
        <div class="field"><label>بەروار *</label><input type="date" id="m-rec-date" value="${rec ? rec.record_date || UI.todayStr() : UI.todayStr()}"></div>

        <div id="m-grp-driver"></div>
        <div id="m-grp-distributor"></div>
        <div id="m-grp-delegate"></div>
        <div id="m-grp-zone"></div>

        <div class="field"><input id="m-rec-veh" type="text" inputmode="numeric" placeholder="ژمارەی سەیارە *" value="${rec ? UI.esc(rec.vehicle || '') : ''}"></div>
        <div class="field-row">
          <div class="field"><input id="m-rec-wt" type="text" inputmode="numeric" value="${rec && rec.cargo_weight ? (UI.hasOperator(rec.cargo_weight) ? rec.cargo_weight : UI.fmtNum(rec.cargo_weight)) : ''}" placeholder="کێشی بار (کگم) *"></div>
          <div class="field"><input id="m-rec-pcs" type="text" inputmode="numeric" value="${rec && rec.pieces_count ? (UI.hasOperator(rec.pieces_count) ? rec.pieces_count : UI.fmtNum(rec.pieces_count)) : ''}" placeholder="ژمارەی پارچەکان *"></div>
        </div>
        <div class="field"><input id="m-rec-rcp" type="text" inputmode="numeric" placeholder="ژمارەی وەسڵ *" maxlength="10" value="${rec && rec.receipt_number ? (UI.hasOperator(rec.receipt_number) ? rec.receipt_number : UI.fmtNum(rec.receipt_number)) : ''}"></div>
        <div class="field"><input id="m-rec-mny" type="text" inputmode="numeric" value="${rec && Number(rec.collected_money || 0) > 0 ? UI.fmtNum(rec.collected_money) : ''}" placeholder="💰 پارەی هێنراوە (د.ع)"></div>

        <div class="date-range-compact" style="margin-top:10px">
          <div class="field compact-field"><label>🚚 کاتی دەرچوون *</label><input type="time" id="m-rec-trec" value="${rec ? rec.record_time || '' : UI.nowTime()}"></div>
          <div class="field compact-field"><label>📍 کاتی ناو زۆن</label><input type="time" id="m-rec-tin" value="${rec ? rec.in_zone_time || '' : ''}"></div>
        </div>
        <div class="date-range-compact">
          <div class="field compact-field"><label>🚏 کاتی دەرێی زۆن</label><input type="time" id="m-rec-tout" value="${rec ? rec.out_zone_time || '' : ''}"></div>
          <div class="field compact-field"><label>🏁 کاتی گەشتنەوە</label><input type="time" id="m-rec-tarr" value="${rec ? rec.arrival_time || '' : ''}"></div>
        </div>
      </form>`;

    const driverGroup = createRecNameGroup({
      title: 'ناوی سایەق *',
      items: () => drivers,
      max: 4,
      initial: splitList(rec?.driver),
      addTitle: 'زیادکردنی سایەقی تر',
    });
    const distribGroup = createRecNameGroup({
      title: 'ناوی دابەشکار *',
      items: () => distributors,
      max: 4,
      initial: splitList(rec?.distributor),
      addTitle: 'زیادکردنی دابەشکاری تر',
    });
    const delegateGroup = createRecNameGroup({
      title: 'ناوی مەندوب *',
      items: () => delegates,
      max: 4,
      initial: splitList(rec?.delegate),
      addTitle: 'زیادکردنی مەندوبی تر',
    });
    const zoneGroup = createRecNameGroup({
      title: 'ناوچە / زۆن *',
      items: () => zones,
      max: 4,
      initial: splitList(rec?.zone),
      addTitle: 'زیادکردنی زۆنی تر',
    });

    $('#m-grp-driver', body).appendChild(driverGroup.el);
    $('#m-grp-distributor', body).appendChild(distribGroup.el);
    $('#m-grp-delegate', body).appendChild(delegateGroup.el);
    $('#m-grp-zone', body).appendChild(zoneGroup.el);

    if (listsSnap?.vehicles) {
      const vList = Store.visible('vehicles', listsSnap.vehicles).map(v => ({ label: Store.vehicleLabel(v) })).filter(v => v.label);
      UI.autocomplete($('#m-rec-veh', body), () => vList);
    } else {
      Store.loadLists().then(ls => {
        const vList = Store.visible('vehicles', ls?.vehicles).map(v => ({ label: Store.vehicleLabel(v) })).filter(v => v.label);
        UI.autocomplete($('#m-rec-veh', body), () => vList);
      }).catch(() => { });
    }

    wireRecExprField($('#m-rec-wt', body));
    wireRecExprField($('#m-rec-pcs', body));
    wireRecExprField($('#m-rec-rcp', body), { maxDigits: 2, minVal: 1, maxVal: 99 });
    wireRecExprField($('#m-rec-mny', body));

    const { close } = UI.openModal({
      title: isEdit ? '✏️ دەستکاریکردنی تۆماری گەیاندن' : '➕ باری نوێ',
      body,
      actions: [
        { label: 'پاشگەزبوونەوە', className: 'btn-ghost', onClick: () => close() },
        {
          label: isEdit ? 'پاشەکەوتکردن' : 'تۆمارکردن',
          className: 'btn-primary',
          onClick: async (backdrop) => {
            const subBtn = backdrop.querySelector('.modal-foot .btn-primary');
            const val = id => $(id, body)?.value.trim() || '';

            driverGroup.clearInvalid(); distribGroup.clearInvalid();
            delegateGroup.clearInvalid(); zoneGroup.clearInvalid();
            ['#m-rec-veh', '#m-rec-trec', '#m-rec-wt', '#m-rec-pcs', '#m-rec-rcp', '#m-rec-mny']
              .forEach(id => $(id, body)?.classList.remove('invalid'));

            const driverVals = driverGroup.getValues();
            const distribVals = distribGroup.getValues();
            const delegateVals = delegateGroup.getValues();
            const zoneVals = zoneGroup.getValues();

            const recDate = val('#m-rec-date') || UI.todayStr();
            const vehicle = val('#m-rec-veh');
            const recTime = val('#m-rec-trec');
            const weightRaw = recExprValue($('#m-rec-wt', body));
            const piecesRaw = recExprValue($('#m-rec-pcs', body));
            const receiptRaw = recExprValue($('#m-rec-rcp', body));
            const moneyRaw = recExprValue($('#m-rec-mny', body));

            let missing = false;
            if (!driverVals.length) { driverGroup.markFirstInvalid(); missing = true; }
            if (!distribVals.length) { distribGroup.markFirstInvalid(); missing = true; }
            if (!delegateVals.length) { delegateGroup.markFirstInvalid(); missing = true; }
            if (!zoneVals.length) { zoneGroup.markFirstInvalid(); missing = true; }
            if (!vehicle) { $('#m-rec-veh', body)?.classList.add('invalid'); missing = true; }
            if (!recTime) { $('#m-rec-trec', body)?.classList.add('invalid'); missing = true; }
            if (weightRaw === '' || UI.cleanInt(weightRaw) < 0) { $('#m-rec-wt', body)?.classList.add('invalid'); missing = true; }
            if (piecesRaw === '' || UI.cleanInt(piecesRaw) < 0) { $('#m-rec-pcs', body)?.classList.add('invalid'); missing = true; }
            const rcpVal = UI.cleanInt(receiptRaw);
            if (receiptRaw === '' || rcpVal < 1 || rcpVal > 99) { $('#m-rec-rcp', body)?.classList.add('invalid'); missing = true; }

            if (missing) {
              if (receiptRaw !== '' && (rcpVal < 1 || rcpVal > 99)) {
                UI.toast('ژمارەی وەسڵ نابێت لە ٢ ژمارە زیاتر بێت (دەبێت لە نێوان ١ بۆ ٩٩ بێت)', 'warning', 5000);
              } else {
                UI.toast('تکایە هەموو خانە سەرەکییەکان پڕ بکەرەوە', 'warning');
              }
              return;
            }

            const moneyVal = moneyRaw ? UI.cleanInt(moneyRaw) : 0;
            if (moneyVal > 99999999) {
              $('#m-rec-mny', body)?.classList.add('invalid');
              UI.toast('بڕی پارەی هێنراوە ناتوانێت لە ٩٩،٩٩٩،٩٩٩ زیاتر بێت', 'warning');
              return;
            }

            const numericColsAreText = (state.records || []).some(r => typeof r.cargo_weight === 'string');
            const sendNumeric = raw => (numericColsAreText && UI.hasOperator(raw)) ? raw : UI.cleanInt(raw);

            let finalDriver = driverVals.join(' و ');
            let finalDistrib = distribVals.join(' و ');
            const finalDelegate = delegateVals.join(' و ');
            const finalZone = zoneVals.join(' و ');

            // کاتی زیادکردنی باری نوێ، ئەگەر هەمان شۆفێر پێشتر لەم بەروارە دەرچوونی هەبووبێت، پاشگری «دوو» زیاد دەکرێت
            if (!isEdit && !/(?:^|\s)(دوو|سێ)$/.test(finalDriver)) {
              try {
                const driverBase = driverVals[0];
                const drvUser = (state.users || []).find(x => UI.norm(x.username) === UI.norm(driverBase));
                const sameDayRows = (await API.Records.list({ 'record_date': `eq.${recDate}` })) || [];
                const alreadyHasTrip = sameDayRows.some(r => drvUser
                  ? UI.recMatchesUser(r, 'driver', drvUser)
                  : UI.userMatches(r.driver, driverBase));
                if (alreadyHasTrip) {
                  finalDriver += ' دوو';
                  if (!/(?:^|\s)(دوو|سێ)$/.test(finalDistrib)) finalDistrib += ' دوو';
                }
              } catch (_) {}
            }

            const data = {
              record_date: recDate,
              driver: finalDriver,
              distributor: finalDistrib,
              delegate: finalDelegate,
              zone: finalZone,
              vehicle,
              cargo_weight: sendNumeric(weightRaw),
              pieces_count: sendNumeric(piecesRaw),
              receipt_number: sendNumeric(receiptRaw),
              record_time: recTime || null,
              in_zone_time: val('#m-rec-tin') || null,
              out_zone_time: val('#m-rec-tout') || null,
              arrival_time: val('#m-rec-tarr') || null,
              collected_money: moneyVal,
            };

            // کاتی کارکردن — کۆگا دەکرێت لە average_time
            if (supportsWorkTime && data.arrival_time) {
              // لە گەشتنەوەوە حیساب دەکرێت: گەشتنەوە − کاتی دەستپێک (یان کاتی دەرچوون)
              const start = Store.getBaseTime() || data.record_time;
              data.average_time = UI.durationToHMM(UI.durationMinutes(start, data.arrival_time));
            }

            UI.btnLoading(subBtn, true, isEdit ? 'پاشەکەوت دەکرێت...' : 'تۆمار دەکرێت...');
            try {
              if (isEdit) {
                await API.Records.update(rec.id, data);
                UI.toast('تۆمارەکە بە سەرکەوتوویی نوێ کرایەوە ✓', 'success');
              } else {
                await API.Records.insert(data);
                UI.toast('تۆمارەکە بە سەرکەوتوویی زیادکرا ✓', 'success');
              }
              close();
              if (typeof opts?.onSaved === 'function') await opts.onSaved();
              if (container && container.isConnected) await loadData({ silent: true });
            } catch (err) {
              UI.toast('هەڵە: ' + err.message, 'error', 4200);
            } finally {
              UI.btnLoading(subBtn, false);
            }
          }
        }
      ]
    });
  }

  /* ---------------- پرێنتکردنی داتای فلتەرکراو ---------------- */

  function printRecords() {
    const rows = filteredRecords();
    if (!rows.length) {
      UI.toast('هیچ تۆمارێک بەردەست نییە بۆ پرێنتکردن لەم فلتەرەدا!', 'warning');
      return;
    }

    const totals = rows.reduce((a, r) => {
      const d = UI.recordDurationMinutes(r);
      return {
        weight: a.weight + Number(r.cargo_weight || 0),
        pieces: a.pieces + Number(r.pieces_count || 0),
        receipts: a.receipts + Number(r.receipt_number || 0),
        money: a.money + Number(r.collected_money || 0),
        workMins: a.workMins + (d === null ? 0 : d),
      };
    }, { weight: 0, pieces: 0, receipts: 0, money: 0, workMins: 0 });

    const dateRangeText = (state.from && state.to)
      ? `لە ${state.from} بۆ ${state.to}`
      : (state.from ? `لە ${state.from} بەرەو سەرەوە` : (state.to ? `تا بەرواری ${state.to}` : 'تەواوی بەروارەکان'));

    const selUser = selectedUserObj();
    const userFilterText = selUser ? selUser.username : 'هەموو بەکارهێنەران';
    const searchText = state.recordSearch ? state.recordSearch : '—';
    const printTime = `${UI.todayStr()} • ${UI.nowTime()}`;

    const s = Store.getSettings();
    const scale = v => Math.min(1.5, Math.max(0.8, Number(v) || 1));
    const fontScale = scale(s.fontScale);
    const recScale = scale(s.recordsFontScale);
    const totScale = scale(s.totalsFontScale);
    const fam = ['Vazirmatn', 'Tahoma', 'Segoe UI', 'Arial', 'sans-serif'].includes(s.fontFamily) ? s.fontFamily : 'Vazirmatn';

    // دەقەکانی پرێنت — لە ڕێکخستنەکانەوە دەگۆڕدرێن/دەشاردرێنەوە (کارتی 🖨️ ناوەڕۆکی پرێنتکردن)
    const pd = Store.PRINT_DEFAULTS;
    const pTitle = String(s.printTitle ?? '').trim() || pd.printTitle;
    const pSub = String(s.printSub ?? '').trim() || pd.printSub;
    const pFootR = String(s.printFooterRight ?? '').trim() || pd.printFooterRight;
    const pFootL = String(s.printFooterLeft ?? '').trim() || pd.printFooterLeft;
    const showTitle = s.printShowTitle !== false;
    const showSub = s.printShowSub !== false;
    const showMeta = s.printShowMeta !== false;
    const showFooter = s.printShowFooter !== false;
    const showPrintNote = s.printShowPrintNote !== false;

    const html = `
      <!DOCTYPE html>
      <html lang="ckb" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <title>${UI.esc(pTitle)}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">
        <style>
          @page { size: landscape; margin: 10mm 12mm; }
          * { box-sizing: border-box; margin: 0; padding: 0; }
          :root {
            --font: '${fam}', 'Segoe UI', Tahoma, sans-serif;
            --sys-fs: ${fontScale};
            --rec-fs: ${recScale};
            --tot-fs: ${totScale};
          }
          body {
            font-family: var(--font);
            direction: rtl;
            color: #111;
            background: #fff;
            padding: 12px;
            font-size: calc(9.5pt * var(--sys-fs));
            line-height: 1.5;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #000;
            padding-bottom: 8px;
            margin-bottom: 12px;
          }
          .print-title { font-size: calc(16pt * var(--sys-fs)); font-weight: 800; }
          .print-sub { font-size: calc(9pt * var(--sys-fs)); color: #444; }
          .meta-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 8px;
            background: #f4f6f8;
            border: 1px solid #d0d7de;
            border-radius: 6px;
            padding: 8px 12px;
            margin-bottom: 12px;
            font-size: calc(8.5pt * var(--sys-fs));
          }
          .meta-item strong { color: #000; }
          .totals-bar {
            display: grid;
            grid-template-columns: repeat(6, 1fr);
            gap: 8px;
            margin-bottom: 12px;
          }
          .total-box {
            border: 1px solid #999;
            background: #fafafa;
            padding: 6px 10px;
            border-radius: 6px;
            text-align: right;
          }
          .total-box .val { font-size: calc(11.5pt * var(--tot-fs) * var(--sys-fs)); font-weight: 800; color: #000; direction: ltr; }
          .total-box .val.val-duration { font-size: calc(9.5pt * var(--tot-fs) * var(--sys-fs)); }
          .total-box .lbl { font-size: calc(7.5pt * var(--tot-fs) * var(--sys-fs)); color: #555; }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: calc(8.5pt * var(--rec-fs) * var(--sys-fs));
          }
          th, td {
            border: 1px solid #999;
            padding: calc(5px * var(--rec-fs)) calc(6px * var(--rec-fs));
            text-align: right;
            font-size: calc(8.5pt * var(--rec-fs) * var(--sys-fs));
          }
          th {
            background: #e9ecef;
            font-weight: 800;
            color: #000;
          }
          tr:nth-child(even) td { background: #fbfbfb; }
          .money { font-weight: 700; direction: ltr; text-align: right; white-space: nowrap; }
          .nowrap { white-space: nowrap; }
          tfoot tr td {
            font-size: calc(8.5pt * var(--tot-fs) * var(--sys-fs));
            font-weight: 800;
          }
          .print-footer {
            margin-top: 14px;
            padding-top: 6px;
            border-top: 1px solid #ddd;
            display: flex;
            justify-content: space-between;
            font-size: calc(8pt * var(--sys-fs));
            color: #666;
          }
        </style>
      </head>
      <body>
        <div class="print-header">
          <div>
            ${showTitle ? `<h1 class="print-title">${UI.esc(pTitle)}</h1>` : ''}
            ${showSub ? `<div class="print-sub">${UI.esc(pSub)}</div>` : ''}
          </div>
          <div style="text-align:left">
            <div style="font-weight:700">بەرواری چاپ: ${printTime}</div>
            ${showPrintNote ? `<div style="font-size:calc(8pt * var(--sys-fs));color:#555">چاپکراوە لە پانێلی بەڕێوبەر</div>` : ''}
          </div>
        </div>

        ${showMeta ? `<div class="meta-grid">
          <div class="meta-item"><span>مەودای بەروار:</span> <strong>${dateRangeText}</strong></div>
          <div class="meta-item"><span>بەکارهێنەر:</span> <strong>${userFilterText}</strong></div>
          <div class="meta-item"><span>گەڕان بەدوای:</span> <strong>${searchText}</strong></div>
          <div class="meta-item"><span>کۆی تۆمارەکان:</span> <strong>${rows.length} گەشت</strong></div>
        </div>` : ''}

        <div class="totals-bar">
          <div class="total-box"><div class="val">${UI.fmtNum(rows.length)}</div><div class="lbl">کۆی گەشتەکان</div></div>
          <div class="total-box"><div class="val">${UI.fmtNum(totals.weight)}</div><div class="lbl">کۆی کێش (کگم)</div></div>
          <div class="total-box"><div class="val">${UI.fmtNum(totals.pieces)}</div><div class="lbl">کۆی پارچە</div></div>
          <div class="total-box"><div class="val">${UI.fmtNum(totals.receipts)}</div><div class="lbl">کۆی وەسڵ</div></div>
          <div class="total-box"><div class="val">${UI.fmtMoney(totals.money)}</div><div class="lbl">کۆی پارەی هێنراوە</div></div>
          <div class="total-box"><div class="val val-duration">${UI.fmtDuration(totals.workMins || null)}</div><div class="lbl">کۆی کاتی کارکردن</div></div>
        </div>

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>بەروار</th>
              <th>شۆفێر</th>
              <th>دابەشکار</th>
              <th>مەندوب</th>
              <th>زۆن</th>
              <th>سەیارە</th>
              <th>کێش</th>
              <th>پارچە</th>
              <th>وەسڵ</th>
              <th>دەرچوون</th>
              <th>ناو زۆن</th>
              <th>دەرێی زۆن</th>
              <th>گەشتنەوە</th>
              <th>کاتی کارکردن</th>
              <th>پارەی هێنراوە</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r, i) => `
              <tr>
                <td style="text-align:center;font-weight:700">${i + 1}</td>
                <td class="nowrap">${UI.esc(r.record_date || '—')}</td>
                <td><b>${UI.esc(r.driver || '—')}</b></td>
                <td>${UI.esc(r.distributor || '—')}</td>
                <td>${UI.esc(r.delegate || '—')}</td>
                <td>${UI.esc(r.zone || '—')}</td>
                <td>${UI.esc(r.vehicle || '—')}</td>
                <td>${UI.fmtNum(r.cargo_weight)}</td>
                <td>${UI.fmtNum(r.pieces_count)}</td>
                <td>${UI.fmtNum(r.receipt_number)}</td>
                <td class="nowrap">${UI.esc(r.record_time || '—')}</td>
                <td class="nowrap">${UI.esc(r.in_zone_time || '—')}</td>
                <td class="nowrap">${UI.esc(r.out_zone_time || '—')}</td>
                <td class="nowrap">${UI.esc(r.arrival_time || '—')}</td>
                <td class="nowrap" style="white-space:nowrap">${UI.workTimeDisplay(r)}</td>
                <td class="money">${UI.fmtMoney(r.collected_money)}</td>
              </tr>`).join('')}
          </tbody>
          <tfoot>
            <tr style="background:#eaeaea;font-weight:800">
              <td colspan="7" style="text-align:center">کۆی گشتی</td>
              <td>${UI.fmtNum(totals.weight)}</td>
              <td>${UI.fmtNum(totals.pieces)}</td>
              <td>${UI.fmtNum(totals.receipts)}</td>
              <td colspan="5"></td>
              <td class="money">${UI.fmtMoney(totals.money)}</td>
            </tr>
          </tfoot>
        </table>

        ${showFooter ? `<div class="print-footer">
          <span>${UI.esc(pFootR)}</span>
          <span>${UI.esc(pFootL)}</span>
        </div>` : ''}
      </body>
      </html>
    `;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => iframe.remove(), 2500);
    }, 400);
  }

  /* ---------------- پڕکردنەوەی ئایدی تۆمارە کۆنەکان (backfill) ---------------- */

  async function runUserIdBackfill() {
    // پشکنینی ستوونەکان — ئەگەر نەبن، ڕێنمایی زیادکردنیان دەدرێت
    const hasIds = await API.Records.hasUserIds().catch(() => false);
    if (!hasIds) {
      UI.openModal({
        title: '⚠️ ستوونەکانی ئایدی نییە',
        body: `<p class="confirm-msg">ستوونەکانی <b>driver_id</b>، <b>distributor_id</b> و <b>delegate_id</b> لە خشتەی <b>delivery_records</b> دا زیاد نەکراون.<br><br>تکایە لە داتابەیسی Supabase ئەم ستوونانە وەک <b>text</b> زیاد بکە پاشان ئەم دوگمەیە دووبارە بەکاربهێنە:</p>
        <pre style="background:var(--bg-2,#f5f5f5);padding:10px;border-radius:8px;direction:ltr;text-align:left;font-size:0.78rem">alter table delivery_records
  add column driver_id text,
  add column distributor_id text,
  add column delegate_id text;</pre>`,
        actions: [{ label: 'باشە', className: 'btn-primary', onClick: b => b.classList.remove('open') || setTimeout(() => b.remove(), 220) }],
      });
      return;
    }

    const ok = await UI.confirmDialog('ئەم کردارە ئایدی بەکارهێنەرانی usersv2 بۆ هەموو تۆمارە کۆنەکان پڕ دەکاتەوە (تۆمارە نوێیەکان پێشتر ئایدییان لەگەڵدایە). بەردەوام دەبیت؟', {
      okLabel: 'بەڵێ، پڕی بکەرەوە', cancelLabel: 'پاشگەزبوونەوە'
    });
    if (!ok) return;

    let progressModal = null;
    const onProgress = (done, updated) => {
      const el = document.getElementById('backfill-progress-txt');
      if (el) el.textContent = `${done} تۆمار پشکنرا — ${updated} نوێکرانەوە...`;
    };

    try {
      progressModal = UI.openModal({
        title: '🔗 پڕکردنەوەی ئایدیەکان',
        body: `<p class="confirm-msg" id="backfill-progress-txt">دەستپێدەکات...</p>`,
        actions: [],
      });
      const res = await API.Records.backfillUserIds({ onProgress });
      progressModal.backdrop.classList.remove('open');
      setTimeout(() => progressModal.backdrop.remove(), 220);
      UI.toast(`تەواو بوو ✓ — ${res.updated} تۆمار ئایدییان پێدرا${res.failed ? ` (${res.failed} شکستی هێنا)` : ''}`, res.failed ? 'warning' : 'success', 5000);
      await loadData({ silent: true });
    } catch (err) {
      if (progressModal) {
        progressModal.backdrop.classList.remove('open');
        setTimeout(() => progressModal.backdrop.remove(), 220);
      }
      UI.toast('هەڵە لە پڕکردنەوەی ئایدیەکان: ' + err.message, 'error', 6000);
    }
  }

  /* ---------------- بەئێکسڵکردن بەپێی بەکارهێنەران (فرە-شیت) ---------------- */

  async function openExcelExportModal(initial = {}) {
    // کتێبخانەی ئێکسڵ خاوەنکار بار دەکرێت — تەنها کاتی هەناردە
    try { await UI.ensureXlsx(); } catch (err) { UI.toast(err.message, 'error'); return; }

    let allUsers = state.users;
    if (!allUsers || !allUsers.length) {
      const ls = await Store.loadLists();
      allUsers = ls.users || [];
      state.users = allUsers;
    }

    let exportFrom = (initial && initial.from) || state.from || UI.daysAgoStr(6);
    let exportTo = (initial && initial.to) || state.to || UI.todayStr();
    let passedRecords = (initial && initial.records) || null;
    let userSearch = '';

    let includeSummary = true;
    let includeUserSheets = true;
    let includeDayTrips = true;
    let includePerDay = true;
    let includeTripsCount = true;
    let includeWeight = true;
    let includePieces = true;
    let includeReceipts = true;
    let includeMoney = true;
    let includeSecond = true;
    let includeAlone = true;
    let includeWorkTime = true;
    let enableDelay = false;
    let delayHour = '16:00';

    // حیسابکردنی ڕۆژە کارییە فەرمییەکان لە مەودایەکدا (شەممە تا پێنجشەممە، هەینی پشوو)
    function getWorkingDaysInRange(fromStr, toStr) {
      if (!fromStr || !toStr) return [];
      const list = [];
      const [y1, m1, d1] = fromStr.split('-').map(Number);
      const [y2, m2, d2] = toStr.split('-').map(Number);
      if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return [];
      let cur = new Date(Date.UTC(y1, m1 - 1, d1));
      const end = new Date(Date.UTC(y2, m2 - 1, d2));
      if (cur > end) return [];
      while (cur <= end) {
        const y = cur.getUTCFullYear();
        const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
        const d = String(cur.getUTCDate()).padStart(2, '0');
        const dateStr = `${y}-${m}-${d}`;
        // 0 = Sun, 1 = Mon, 2 = Tue, 3 = Wed, 4 = Thu, 5 = Fri, 6 = Sat
        if (cur.getUTCDay() !== 5) { // هەینی پشووە و دەوام نییە
          list.push(dateStr);
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
      return list;
    }

    // کۆمەڵەی یوسەرە هەڵبژێردراوەکان — لە سەرەتادا هەموویان هەڵبژێردراون
    const selectedUsers = new Set(allUsers.map(u => u.username));

    const body = document.createElement('div');

    function renderModalContent() {
      // ژماردنی تۆمارەکانی هەر بەکارهێنەرێک لە داتای بەردەستدا
      const userCounts = {};
      const knownRecords = (passedRecords && passedRecords.length)
        ? passedRecords
        : ((state.records && state.records.length) ? state.records : []);
      allUsers.forEach(u => {
        userCounts[u.username] = knownRecords.filter(r => userMatchesRecord(u, r)).length;
      });

      const q = norm(userSearch);
      const filteredList = allUsers.filter(u => {
        if (!q) return true;
        return norm(u.username).includes(q) || norm(u.profession).includes(q);
      });

      body.innerHTML = `
        <div class="excel-modal-desc">
         
        </div>

        <div class="excel-date-box">
          <div class="excel-date-grid">
            <div class="field compact-field">
              <label>لە بەروار</label>
              <input type="date" id="ex-from" value="${exportFrom}">
            </div>
            <div class="field compact-field">
              <label>بۆ بەروار</label>
              <input type="date" id="ex-to" value="${exportTo}">
            </div>
          </div>
        </div>

        <div class="excel-filter-bar">
          <div class="field" style="margin-bottom:0;flex:1;min-width:180px">
            <input type="search" id="ex-user-search" placeholder="گەڕان بەدوای یوسەر..." value="${UI.esc(userSearch)}">
          </div>
          <div class="excel-quick-btns">
            <button type="button" class="btn btn-ghost btn-sm" id="ex-select-all" title="دیاریکردنی هەمووان">${UI.icon('check', 14)} هەمووان</button>
            <button type="button" class="btn btn-ghost btn-sm" id="ex-only-drivers" title=" سایەقەکان">${UI.icon('truck', 14)}  سایەق</button>
            <button type="button" class="btn btn-ghost btn-sm" id="ex-only-distributors" title=" دابەشکارەکان">${UI.icon('briefcase', 14)}  دابەشکار</button>
            <button type="button" class="btn btn-ghost btn-sm" id="ex-only-delegates" title=" مەندوبەکان">${UI.icon('badge', 14)}  مەندووب</button>
            <button type="button" class="btn btn-ghost btn-sm" id="ex-deselect-all" title="لابردنی دیاریکراوەکان">${UI.icon('x', 14)} هیچ</button>
            <button type="button" class="btn btn-ghost btn-sm" id="ex-only-active" title=" ئەوانەی تۆماریان هەیە">${UI.icon('zap', 14)} چالاکەکان</button>
          </div>
        </div>

        <div style="font-size:0.8rem;color:var(--muted);margin-bottom:6px;display:flex;justify-content:space-between">
          <span>لیستی بەکارهێنەران (${filteredList.length})</span>
          <span>دیاریکراو: <b id="ex-selected-count" style="color:var(--accent)">${selectedUsers.size}</b> لە ${allUsers.length}</span>
        </div>

        <div class="excel-users-grid" id="ex-users-container">
          ${!filteredList.length ? `<div style="grid-column:1/-1;text-align:center;padding:20px;color:var(--muted)">هیچ بەکارهێنەرێک نەدۆزرایەوە</div>` :
          filteredList.map(u => {
            const isChecked = selectedUsers.has(u.username);
            const count = userCounts[u.username] || 0;
            return `
                <label class="excel-user-card ${isChecked ? 'selected' : ''}" data-username="${UI.esc(u.username)}">
                  <input type="checkbox" class="ex-user-chk" value="${UI.esc(u.username)}" ${isChecked ? 'checked' : ''}>
                  ${UI.avatarHtml(u, 32)}
                  <div class="excel-user-info">
                    <span class="excel-user-name">${UI.esc(u.username)}</span>
                    <div class="excel-user-meta">
                      <span class="chip" style="font-size:0.68rem;padding:1px 6px">${UI.esc(u.profession || 'تر')}</span>
                      <span class="excel-user-badge ${count > 0 ? 'has-records' : ''}">${count} گەشت</span>
                    </div>
                  </div>
                </label>`;
          }).join('')}
        </div>

        <div class="excel-options-box">
          <div class="excel-options-header">
            <span class="excel-options-title">${UI.icon('sliders', 14)} تایبەتمەندی و ستوونەکان</span>
            <div class="excel-options-actions">
              <button type="button" class="btn btn-ghost" id="ex-opts-all" title="دیاریکردنی هەموو ئۆپشنەکان">هەمووی</button>
              <button type="button" class="btn btn-ghost" id="ex-opts-reset" title="گەڕاندنەوە بۆ بنەڕەتی">بنەڕەتی</button>
            </div>
          </div>
          <div class="excel-options-grid">
            <label class="excel-option-row">
              <input type="checkbox" id="ex-include-summary" ${includeSummary ? 'checked' : ''}>
              <span>پوختەی گشتی</span>
            </label>
            <label class="excel-option-row">
              <input type="checkbox" id="ex-include-usersheets" ${includeUserSheets ? 'checked' : ''}>
              <span>شیتی بەکارهێنەران</span>
            </label>
            <label class="excel-option-row" title="ژماردنی ئەو ڕۆژانەی دەرچوون هەبووە لەگەڵ دیاریکردنی ئیجازە">
              <input type="checkbox" id="ex-include-daytrips" ${includeDayTrips ? 'checked' : ''}>
              <span style="font-weight:600;color:var(--accent)">دەرچوونی ڕۆژ</span>
            </label>
            <label class="excel-option-row" title="دابەشکردنی کێش، پارچە، وەسڵ، و پارە بەسەر دەرچوونی ڕۆژ">
              <input type="checkbox" id="ex-include-perday" ${includePerDay ? 'checked' : ''}>
              <span style="font-weight:600;color:var(--accent)">بۆ هەر ڕۆژێک</span>
            </label>
            <label class="excel-option-row">
              <input type="checkbox" id="ex-include-trips" ${includeTripsCount ? 'checked' : ''}>
              <span>ژمارەی گەشت</span>
            </label>
            <label class="excel-option-row">
              <input type="checkbox" id="ex-include-weight" ${includeWeight ? 'checked' : ''}>
              <span>کێشی بار</span>
            </label>
            <label class="excel-option-row">
              <input type="checkbox" id="ex-include-pieces" ${includePieces ? 'checked' : ''}>
              <span>ژمارەی پارچە</span>
            </label>
            <label class="excel-option-row">
              <input type="checkbox" id="ex-include-receipts" ${includeReceipts ? 'checked' : ''}>
              <span>ژمارەی وەسڵ</span>
            </label>
            <label class="excel-option-row">
              <input type="checkbox" id="ex-include-money" ${includeMoney ? 'checked' : ''}>
              <span>پارەی هێنراوە</span>
            </label>
            <label class="excel-option-row">
              <input type="checkbox" id="ex-include-second" ${includeSecond ? 'checked' : ''}>
              <span>باری دووەم</span>
            </label>
            <label class="excel-option-row">
              <input type="checkbox" id="ex-include-alone" ${includeAlone ? 'checked' : ''}>
              <span>بەتەنها دەرچوون</span>
            </label>
            <label class="excel-option-row">
              <input type="checkbox" id="ex-include-worktime" ${includeWorkTime ? 'checked' : ''}>
              <span>کاتی کارکردن</span>
            </label>
            <label class="excel-option-row">
              <input type="checkbox" id="ex-enable-delay" ${enableDelay ? 'checked' : ''}>
              <span>کاتی تاخیربوون</span>
            </label>
          </div>
          <div id="ex-delay-time-wrap" style="display:${enableDelay ? 'flex' : 'none'};align-items:center;gap:10px;padding-right:4px;margin-top:2px;flex-wrap:wrap">
            <label for="ex-delay-hour" style="font-size:0.84rem;color:var(--text);font-weight:600">سەعاتی دیاریکراو (٢٤ سەعات):</label>
            <select id="ex-delay-hour" class="input input-sm" style="width:110px;font-weight:700;direction:ltr">
              ${Array.from({ length: 24 }, (_, h) => {
            const val = String(h).padStart(2, '0') + ':00';
            const sel = val === delayHour ? 'selected' : '';
            return `<option value="${val}" ${sel}>${val}</option>`;
          }).join('')}
            </select>
            <span class="muted" style="font-size:0.75rem">(تەنها ئەو ڕۆژانە وەردەگرێت کە دوای ئەم سەعاتە گەشتنەوەیان تۆمارکراوە)</span>
          </div>
        </div>
      `;

      // ئیڤێنتەکانی ناو مۆدال
      const searchInp = $('#ex-user-search', body);
      if (searchInp) {
        searchInp.addEventListener('input', e => {
          userSearch = e.target.value;
          renderModalContent();
          const newInp = $('#ex-user-search', body);
          if (newInp) {
            newInp.focus();
            newInp.selectionStart = newInp.selectionEnd = newInp.value.length;
          }
        });
      }

      $('#ex-from', body)?.addEventListener('change', e => { exportFrom = e.target.value; });
      $('#ex-to', body)?.addEventListener('change', e => { exportTo = e.target.value; });

      $('#ex-select-all', body)?.addEventListener('click', () => {
        allUsers.forEach(u => selectedUsers.add(u.username));
        renderModalContent();
      });

      $('#ex-only-drivers', body)?.addEventListener('click', () => {
        selectedUsers.clear();
        allUsers.forEach(u => {
          if (u.profession === CONFIG.PROFESSION_DRIVER) selectedUsers.add(u.username);
        });
        renderModalContent();
      });

      $('#ex-only-distributors', body)?.addEventListener('click', () => {
        selectedUsers.clear();
        allUsers.forEach(u => {
          if (u.profession === CONFIG.PROFESSION_DISTRIBUTOR) selectedUsers.add(u.username);
        });
        renderModalContent();
      });

      $('#ex-only-delegates', body)?.addEventListener('click', () => {
        selectedUsers.clear();
        allUsers.forEach(u => {
          if (u.profession === CONFIG.PROFESSION_DELEGATE || u.profession === 'مەندووب' || u.profession === 'مەندوب') {
            selectedUsers.add(u.username);
          }
        });
        renderModalContent();
      });

      $('#ex-deselect-all', body)?.addEventListener('click', () => {
        selectedUsers.clear();
        renderModalContent();
      });

      $('#ex-only-active', body)?.addEventListener('click', () => {
        selectedUsers.clear();
        allUsers.forEach(u => {
          if ((userCounts[u.username] || 0) > 0) selectedUsers.add(u.username);
        });
        renderModalContent();
      });

      $('#ex-opts-all', body)?.addEventListener('click', () => {
        includeSummary = true;
        includeUserSheets = true;
        includeDayTrips = true;
        includePerDay = true;
        includeTripsCount = true;
        includeWeight = true;
        includePieces = true;
        includeReceipts = true;
        includeMoney = true;
        includeSecond = true;
        includeAlone = true;
        includeWorkTime = true;
        enableDelay = true;
        renderModalContent();
      });

      $('#ex-opts-reset', body)?.addEventListener('click', () => {
        includeSummary = true;
        includeUserSheets = true;
        includeDayTrips = true;
        includePerDay = true;
        includeTripsCount = true;
        includeWeight = true;
        includePieces = true;
        includeReceipts = true;
        includeMoney = true;
        includeSecond = true;
        includeAlone = true;
        includeWorkTime = true;
        enableDelay = false;
        renderModalContent();
      });

      $('#ex-include-summary', body)?.addEventListener('change', e => { includeSummary = e.target.checked; });
      $('#ex-include-usersheets', body)?.addEventListener('change', e => { includeUserSheets = e.target.checked; });
      $('#ex-include-daytrips', body)?.addEventListener('change', e => { includeDayTrips = e.target.checked; });
      $('#ex-include-perday', body)?.addEventListener('change', e => { includePerDay = e.target.checked; });
      $('#ex-include-trips', body)?.addEventListener('change', e => { includeTripsCount = e.target.checked; });
      $('#ex-include-weight', body)?.addEventListener('change', e => { includeWeight = e.target.checked; });
      $('#ex-include-pieces', body)?.addEventListener('change', e => { includePieces = e.target.checked; });
      $('#ex-include-receipts', body)?.addEventListener('change', e => { includeReceipts = e.target.checked; });
      $('#ex-include-money', body)?.addEventListener('change', e => { includeMoney = e.target.checked; });
      $('#ex-include-second', body)?.addEventListener('change', e => { includeSecond = e.target.checked; });
      $('#ex-include-alone', body)?.addEventListener('change', e => { includeAlone = e.target.checked; });
      $('#ex-include-worktime', body)?.addEventListener('change', e => { includeWorkTime = e.target.checked; });
      $('#ex-enable-delay', body)?.addEventListener('change', e => {
        enableDelay = e.target.checked;
        const w = $('#ex-delay-time-wrap', body);
        if (w) w.style.display = enableDelay ? 'flex' : 'none';
      });
      $('#ex-delay-hour', body)?.addEventListener('change', e => { delayHour = e.target.value; });

      body.querySelectorAll('.ex-user-chk').forEach(chk => {
        chk.addEventListener('change', () => {
          const uName = chk.value;
          if (chk.checked) selectedUsers.add(uName);
          else selectedUsers.delete(uName);
          const card = chk.closest('.excel-user-card');
          if (card) card.classList.toggle('selected', chk.checked);
          const sc = $('#ex-selected-count', body);
          if (sc) sc.textContent = selectedUsers.size;
        });
      });
    }

    renderModalContent();

    const { close } = UI.openModal({
      title: '📊 بە ئێکسڵکردن',
      size: 'lg',
      body,
      actions: [
        { label: 'پاشگەزبوونەوە', className: 'btn-ghost', onClick: () => close() },
        {
          label: '📥 دروستکردنی فایلی ئێکسڵ',
          className: 'btn-primary',
          onClick: async (backdrop) => {
            if (!selectedUsers.size) {
              UI.toast('تکایە بەلایەنی کەم یەک بەکارهێنەر هەڵبژێرە!', 'warning');
              return;
            }
            if (!includeSummary && !includeUserSheets) {
              UI.toast('تکایە بەلایەنی کەم یەک شیت (پوختەی گشتی یان شیتی بەکارهێنەران) دیاری بکە!', 'warning');
              return;
            }

            const subBtn = backdrop.querySelector('.modal-foot .btn-primary');
            UI.btnLoading(subBtn, true, 'فایلی ئێکسڵ دروست دەکرێت...');

            try {
              // هێنانی تۆمارەکانی مەودای بەروار
              let exportRecords = [];
              if (passedRecords && passedRecords.length && exportFrom === initial.from && exportTo === initial.to) {
                exportRecords = passedRecords;
              } else if (exportFrom === state.from && exportTo === state.to && state.records && state.records.length) {
                exportRecords = state.records;
              } else {
                const params = { select: '*', order: 'record_date.desc,id.desc' };
                const range = [];
                if (exportFrom) range.push(`gte.${exportFrom}`);
                if (exportTo) range.push(`lte.${exportTo}`);
                if (range.length) params.record_date = range;
                exportRecords = await API.Records.list(params);
              }

              const wb = XLSX.utils.book_new();
              wb.Workbook = { Views: [{ RTL: true }] };
              const dateRangeStr = (exportFrom && exportTo)
                ? `لە ${exportFrom} بۆ ${exportTo}`
                : (exportFrom ? `لە ${exportFrom} بەرەو سەرەوە` : (exportTo ? `تا ${exportTo}` : 'هەموو بەروارەکان'));

              const effFrom = exportFrom || UI.daysAgoStr(6);
              const effTo = exportTo || UI.todayStr();
              const officialWorkingDays = getWorkingDaysInRange(effFrom, effTo);

              const delayMinutes = enableDelay ? UI.timeToMinutes(delayHour) : null;
              let sheetsCreated = 0;

              // ١. شیتی پوختەی گشتی
              if (includeSummary) {
                const summaryHeaders = ['#', 'ناوی بەکارهێنەر', 'پیشە'];
                const summaryCols = [{ wch: 6 }, { wch: 22 }, { wch: 18 }];

                if (includeDayTrips) {
                  summaryHeaders.push('دەرچوونی ڕۆژ');
                  summaryCols.push({ wch: 14 });
                }
                if (includeTripsCount) {
                  summaryHeaders.push('ژمارەی گەشت');
                  summaryCols.push({ wch: 14 });
                }
                if (includeWeight) {
                  summaryHeaders.push('کۆی کێش (کگم)');
                  summaryCols.push({ wch: 16 });
                  if (includePerDay) {
                    summaryHeaders.push('کێش / ڕۆژ (کگم)');
                    summaryCols.push({ wch: 16 });
                  }
                }
                if (includePieces) {
                  summaryHeaders.push('کۆی پارچە');
                  summaryCols.push({ wch: 14 });
                  if (includePerDay) {
                    summaryHeaders.push('پارچە / ڕۆژ');
                    summaryCols.push({ wch: 14 });
                  }
                }
                if (includeReceipts) {
                  summaryHeaders.push('کۆی وەسڵ');
                  summaryCols.push({ wch: 14 });
                  if (includePerDay) {
                    summaryHeaders.push('وەسڵ / ڕۆژ');
                    summaryCols.push({ wch: 14 });
                  }
                }
                if (includeMoney) {
                  summaryHeaders.push('کۆی پارەی هێنراوە (د.ع)');
                  summaryCols.push({ wch: 24 });
                  if (includePerDay) {
                    summaryHeaders.push('پارە / ڕۆژ (د.ع)');
                    summaryCols.push({ wch: 20 });
                  }
                }
                if (includeAlone) {
                  summaryHeaders.push('بەتەنیا دەرچوون');
                  summaryCols.push({ wch: 16 });
                }
                if (includeSecond) {
                  summaryHeaders.push('باری دووەم');
                  summaryCols.push({ wch: 14 });
                }
                if (enableDelay) {
                  summaryHeaders.push(`کاتی تاخیربوون (دوای ${delayHour})`);
                  summaryCols.push({ wch: 22 });
                }

                const summaryRows = [
                  ['سیستەمی گەیاندن — پوختەی گشتی بەکارهێنەران'],
                  ['مەودای بەروار:', dateRangeStr, '', 'بەرواری دەرهێنان:', `${UI.todayStr()} ${UI.nowTime()}`],
                  [],
                  summaryHeaders
                ];

                let grandTrips = 0, grandWeight = 0, grandPieces = 0, grandReceipts = 0, grandMoney = 0;
                let grandAlone = 0, grandSecond = 0, grandLateMins = 0;
                let grandDays = 0;

                const sortedSelectedUsers = allUsers.filter(u => selectedUsers.has(u.username));
                sortedSelectedUsers.forEach((u, idx) => {
                  let uRecs = exportRecords.filter(r => userMatchesRecord(u, r));
                  if (!includeSecond) {
                    uRecs = uRecs.filter(r => cargoIdxOf(r) === 0);
                  }

                  // دەرچوونی ڕۆژ: تەنها ژمارەی ڕۆژە ناوازەکانی دەرچوون (بەبێ وشەی ڕۆژ یان ئیجازە)
                  const userTripDates = new Set(uRecs.map(r => r.record_date).filter(Boolean));
                  const userDaysWorked = userTripDates.size;

                  const uWeight = uRecs.reduce((s, r) => s + UI.cleanInt(r.cargo_weight), 0);
                  const uPieces = uRecs.reduce((s, r) => s + UI.cleanInt(r.pieces_count), 0);
                  const uReceipts = uRecs.reduce((s, r) => s + UI.cleanInt(r.receipt_number), 0);
                  const uMoney = uRecs.reduce((s, r) => s + UI.cleanInt(r.collected_money), 0);

                  const weightPerDay = userDaysWorked > 0 ? Math.round(uWeight / userDaysWorked) : 0;
                  const piecesPerDay = userDaysWorked > 0 ? Math.round(uPieces / userDaysWorked) : 0;
                  const receiptsPerDay = userDaysWorked > 0 ? Math.round(uReceipts / userDaysWorked) : 0;
                  const moneyPerDay = userDaysWorked > 0 ? Math.round(uMoney / userDaysWorked) : 0;

                  // بەتەنیا دەرچوون: خانەی دابەشکار «بەتەنها» بێت، و خانەی سایەق تەنها ناوی ئەم یوسەرە بێت
                  const uAlone = uRecs.filter(r => isAloneTrip(r) && UI.recMatchesUser(r, 'driver', u)).length;
                  // باری دووەم: تۆمارێک کە یوسەر (شۆفێر، دابەشکار، مەندوب) باری دووەم (یان سێیەم) بووە
                  const uSecond = uRecs.filter(r => cargoIdxOf(r) >= 1).length;

                  let uLateMins = 0;
                  if (enableDelay && delayMinutes !== null) {
                    uRecs.forEach(r => {
                      const arr = UI.timeToMinutes(r.arrival_time);
                      if (arr !== null && arr > delayMinutes) {
                        uLateMins += (arr - delayMinutes);
                      }
                    });
                  }

                  grandTrips += uRecs.length;
                  grandWeight += uWeight;
                  grandPieces += uPieces;
                  grandReceipts += uReceipts;
                  grandMoney += uMoney;
                  grandAlone += uAlone;
                  grandSecond += uSecond;
                  grandLateMins += uLateMins;
                  grandDays += userDaysWorked;

                  const sRow = [
                    idx + 1,
                    u.username,
                    u.profession || '—'
                  ];
                  if (includeDayTrips) sRow.push(userDaysWorked);
                  if (includeTripsCount) sRow.push(uRecs.length);
                  if (includeWeight) {
                    sRow.push(uWeight);
                    if (includePerDay) sRow.push(weightPerDay);
                  }
                  if (includePieces) {
                    sRow.push(uPieces);
                    if (includePerDay) sRow.push(piecesPerDay);
                  }
                  if (includeReceipts) {
                    sRow.push(uReceipts);
                    if (includePerDay) sRow.push(receiptsPerDay);
                  }
                  if (includeMoney) {
                    sRow.push(uMoney);
                    if (includePerDay) sRow.push(moneyPerDay);
                  }
                  if (includeAlone) sRow.push(uAlone);
                  if (includeSecond) sRow.push(uSecond);
                  if (enableDelay) sRow.push(uLateMins > 0 ? UI.durationToHMM(uLateMins) : '-');

                  summaryRows.push(sRow);
                });

                const sTotal = [
                  'کۆی گشتی',
                  '',
                  ''
                ];
                if (includeDayTrips) sTotal.push(grandDays);
                if (includeTripsCount) sTotal.push(grandTrips);
                if (includeWeight) {
                  sTotal.push(grandWeight);
                  if (includePerDay) sTotal.push(grandDays > 0 ? Math.round(grandWeight / grandDays) : 0);
                }
                if (includePieces) {
                  sTotal.push(grandPieces);
                  if (includePerDay) sTotal.push(grandDays > 0 ? Math.round(grandPieces / grandDays) : 0);
                }
                if (includeReceipts) {
                  sTotal.push(grandReceipts);
                  if (includePerDay) sTotal.push(grandDays > 0 ? Math.round(grandReceipts / grandDays) : 0);
                }
                if (includeMoney) {
                  sTotal.push(grandMoney);
                  if (includePerDay) sTotal.push(grandDays > 0 ? Math.round(grandMoney / grandDays) : 0);
                }
                if (includeAlone) sTotal.push(grandAlone);
                if (includeSecond) sTotal.push(grandSecond);
                if (enableDelay) sTotal.push(grandLateMins > 0 ? UI.durationToHMM(grandLateMins) : '-');

                summaryRows.push(sTotal);

                const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
                wsSummary['!views'] = [{ RTL: true }];
                wsSummary['!cols'] = summaryCols;
                wsSummary['!merges'] = [
                  { s: { r: 0, c: 0 }, e: { r: 0, c: summaryCols.length - 1 } },
                  { s: { r: 1, c: 1 }, e: { r: 1, c: 2 } }
                ];

                XLSX.utils.book_append_sheet(wb, wsSummary, 'پوختەی گشتی');
                sheetsCreated++;
              }

              // ٢. شیتێکی سەربەخۆ بۆ هەر بەکارهێنەرێکی هەڵبژێردراو
              if (includeUserSheets) {
                const selectedUsersList = allUsers.filter(u => selectedUsers.has(u.username));

                for (const u of selectedUsersList) {
                  let uRecs = exportRecords.filter(r => userMatchesRecord(u, r));
                  if (!includeSecond) {
                    uRecs = uRecs.filter(r => cargoIdxOf(r) === 0);
                  }
                  const totalWeight = uRecs.reduce((s, r) => s + UI.cleanInt(r.cargo_weight), 0);
                  const totalPieces = uRecs.reduce((s, r) => s + UI.cleanInt(r.pieces_count), 0);
                  const totalReceipts = uRecs.reduce((s, r) => s + UI.cleanInt(r.receipt_number), 0);
                  const totalMoney = uRecs.reduce((s, r) => s + UI.cleanInt(r.collected_money), 0);
                  const uAlone = uRecs.filter(r => isAloneTrip(r) && UI.recMatchesUser(r, 'driver', u)).length;
                  const uSecond = uRecs.filter(r => cargoIdxOf(r) >= 1).length;

                  // دەرچوونی ڕۆژ و ئیجازەکان بۆ ئەم بەکارهێنەرە
                  const userTripDates = new Set(uRecs.map(r => r.record_date).filter(Boolean));
                  const userDaysWorked = userTripDates.size;
                  const missedWorkingDays = officialWorkingDays.filter(dStr => !userTripDates.has(dStr));
                  const leaveDaysCount = missedWorkingDays.length;

                  const weightPerDay = userDaysWorked > 0 ? Math.round(totalWeight / userDaysWorked) : 0;
                  const piecesPerDay = userDaysWorked > 0 ? Math.round(totalPieces / userDaysWorked) : 0;
                  const receiptsPerDay = userDaysWorked > 0 ? Math.round(totalReceipts / userDaysWorked) : 0;
                  const moneyPerDay = userDaysWorked > 0 ? Math.round(totalMoney / userDaysWorked) : 0;

                  let userTotalLateMins = 0;
                  if (enableDelay && delayMinutes !== null) {
                    uRecs.forEach(r => {
                      const arr = UI.timeToMinutes(r.arrival_time);
                      if (arr !== null && arr > delayMinutes) {
                        userTotalLateMins += (arr - delayMinutes);
                      }
                    });
                  }

                  let summaryParts = [];
                  if (includeTripsCount) summaryParts.push(`کۆی گەشت: ${uRecs.length}`);
                  if (includeDayTrips) {
                    summaryParts.push(`دەرچوونی ڕۆژ: ${userDaysWorked}`);
                    if (leaveDaysCount > 0) summaryParts.push(`ئیجازە: ${leaveDaysCount} ڕۆژ`);
                  }
                  if (includeWeight) {
                    summaryParts.push(`کۆی کێش: ${totalWeight} کگم`);
                    if (includePerDay && userDaysWorked > 0) {
                      summaryParts.push(`تێکڕای کێش/ڕۆژ: ${weightPerDay} کگم`);
                    }
                  }
                  if (includePieces) {
                    summaryParts.push(`کۆی پارچە: ${totalPieces}`);
                    if (includePerDay && userDaysWorked > 0) {
                      summaryParts.push(`تێکڕای پارچە/ڕۆژ: ${piecesPerDay}`);
                    }
                  }
                  if (includeReceipts) {
                    summaryParts.push(`کۆی وەسڵ: ${totalReceipts}`);
                    if (includePerDay && userDaysWorked > 0) {
                      summaryParts.push(`تێکڕای وەسڵ/ڕۆژ: ${receiptsPerDay}`);
                    }
                  }
                  if (includeMoney) {
                    summaryParts.push(`کۆی پارە: ${totalMoney.toLocaleString('en-US')} د.ع`);
                    if (includePerDay && userDaysWorked > 0) {
                      summaryParts.push(`تێکڕای پارە/ڕۆژ: ${moneyPerDay.toLocaleString('en-US')} د.ع`);
                    }
                  }
                  if (includeSecond) summaryParts.push(`باری دووەم: ${uSecond}`);
                  if (includeAlone) summaryParts.push(`بەتەنیا: ${uAlone}`);
                  if (enableDelay) summaryParts.push(`کۆی تاخیربوون: ${userTotalLateMins > 0 ? UI.durationToHMM(userTotalLateMins) : '0:00'}`);

                  const summaryLine = summaryParts.length ? summaryParts.join(' | ') : '—';

                  const sheetHeaders = [
                    '#',
                    'بەروار',
                    'شۆفێر',
                    'دابەشکار',
                    'مەندوب',
                    'زۆن',
                    'سەیارە'
                  ];
                  const cols = [
                    { wch: 6 },
                    { wch: 14 },
                    { wch: 18 },
                    { wch: 18 },
                    { wch: 18 },
                    { wch: 20 },
                    { wch: 14 }
                  ];

                  if (includeWeight) {
                    sheetHeaders.push('کێشی بار (کگم)');
                    cols.push({ wch: 15 });
                  }
                  if (includePieces) {
                    sheetHeaders.push('پارچەکان');
                    cols.push({ wch: 12 });
                  }
                  if (includeReceipts) {
                    sheetHeaders.push('وەسڵ');
                    cols.push({ wch: 12 });
                  }
                  if (includeWorkTime) {
                    sheetHeaders.push('کاتی دەرچوون', 'کاتی ناو زۆن', 'کاتی دەرێی زۆن', 'کاتی گەشتنەوە', 'کاتی کارکردن');
                    cols.push({ wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 });
                  }
                  if (enableDelay) {
                    sheetHeaders.push(`کاتی تاخیربوون (دوای ${delayHour})`);
                    cols.push({ wch: 22 });
                  }
                  if (includeSecond) {
                    sheetHeaders.push('باری دووەم');
                    cols.push({ wch: 14 });
                  }
                  if (includeAlone) {
                    sheetHeaders.push('بەتەنها دەرچوون');
                    cols.push({ wch: 16 });
                  }
                  if (includeMoney) {
                    sheetHeaders.push('پارەی هێنراوە (د.ع)');
                    cols.push({ wch: 20 });
                  }

                  const sheetRows = [
                    ['سیستەمی بەڕێوەبردنی گەیاندن — ڕاپۆرتی تۆمارەکانی گەیاندن'],
                    ['ناوی بەکارهێنەر:', u.username, '', '', 'پیشە:', u.profession || '—'],
                    ['مەودای بەروار:', dateRangeStr, '', '', 'بەرواری دەرکردن:', `${UI.todayStr()} ${UI.nowTime()}`],
                    [summaryLine],
                    [],
                    sheetHeaders
                  ];

                  let allSheetItems = uRecs.map(r => ({ type: 'record', date: r.record_date || '', record: r }));
                  if (includeDayTrips && missedWorkingDays.length) {
                    missedWorkingDays.forEach(dStr => {
                      allSheetItems.push({ type: 'leave', date: dStr });
                    });
                  }
                  allSheetItems.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

                  if (!allSheetItems.length) {
                    sheetRows.push(['هیچ تۆمارێک نەدۆزرایەوە بۆ ئەم بەکارهێنەرە لەم بەروارەدا.']);
                  } else {
                    allSheetItems.forEach((item, idx) => {
                      if (item.type === 'record') {
                        const r = item.record;
                        const isAlone = isAloneTrip(r);
                        const cIdx = cargoIdxOf(r);

                        let rowLateStr = '-';
                        if (enableDelay && delayMinutes !== null) {
                          const arr = UI.timeToMinutes(r.arrival_time);
                          if (arr !== null && arr > delayMinutes) {
                            rowLateStr = UI.durationToHMM(arr - delayMinutes);
                          }
                        }

                        const rRow = [
                          idx + 1,
                          r.record_date || '',
                          r.driver || '',
                          r.distributor || '',
                          r.delegate || '',
                          r.zone || '',
                          r.vehicle || ''
                        ];
                        if (includeWeight) rRow.push(UI.cleanInt(r.cargo_weight));
                        if (includePieces) rRow.push(UI.cleanInt(r.pieces_count));
                        if (includeReceipts) rRow.push(UI.cleanInt(r.receipt_number));
                        if (includeWorkTime) {
                          rRow.push(
                            r.record_time || '',
                            r.in_zone_time || '',
                            r.out_zone_time || '',
                            r.arrival_time || '',
                            UI.workTimeDisplay(r)
                          );
                        }
                        if (enableDelay) rRow.push(rowLateStr);
                        if (includeSecond) rRow.push(cIdx >= 1 ? (CONFIG.CARGO_LABELS[cIdx] || 'باری دووەم') : '-');
                        if (includeAlone) rRow.push(isAlone ? 'بەتەنها' : '-');
                        if (includeMoney) rRow.push(UI.cleanInt(r.collected_money));

                        sheetRows.push(rRow);
                      } else {
                        // ڕۆژی دەرنەچوون (ئیجازە)
                        const rRow = [
                          idx + 1,
                          item.date,
                          '—',
                          '—',
                          '—',
                          '—',
                          '—'
                        ];
                        if (includeWeight) rRow.push(0);
                        if (includePieces) rRow.push(0);
                        if (includeReceipts) rRow.push(0);
                        if (includeWorkTime) {
                          rRow.push('—', '—', '—', '—', 'ئیجازە');
                        }
                        if (enableDelay) rRow.push('-');
                        if (includeSecond) rRow.push('-');
                        if (includeAlone) rRow.push('-');
                        if (includeMoney) rRow.push(0);

                        sheetRows.push(rRow);
                      }
                    });

                    const totalWorkDuration = UI.fmtDuration(uRecs.reduce((s, r) => {
                      const d = UI.recordDurationMinutes(r);
                      return s + (d === null ? 0 : d);
                    }, 0) || null);

                    const rTotal = [
                      'کۆی گشتی',
                      '',
                      '',
                      '',
                      '',
                      '',
                      ''
                    ];
                    if (includeWeight) rTotal.push(totalWeight);
                    if (includePieces) rTotal.push(totalPieces);
                    if (includeReceipts) rTotal.push(totalReceipts);
                    if (includeWorkTime) {
                      rTotal.push('', '', '', '', totalWorkDuration);
                    }
                    if (enableDelay) rTotal.push(userTotalLateMins > 0 ? UI.durationToHMM(userTotalLateMins) : '-');
                    if (includeSecond) rTotal.push(uSecond);
                    if (includeAlone) rTotal.push(uAlone);
                    if (includeMoney) rTotal.push(totalMoney);

                    sheetRows.push(rTotal);
                  }

                  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
                  ws['!views'] = [{ RTL: true }];
                  ws['!cols'] = cols;
                  ws['!merges'] = [
                    { s: { r: 0, c: 0 }, e: { r: 0, c: cols.length - 1 } },
                    { s: { r: 1, c: 1 }, e: { r: 1, c: 3 } },
                    { s: { r: 2, c: 1 }, e: { r: 2, c: 3 } },
                    { s: { r: 3, c: 0 }, e: { r: 3, c: cols.length - 1 } }
                  ];

                  // ناوی شیتەکە دەبێت تا ٣١ پیت بێت و هێما نایاساییەکانی تێدا نەبێت
                  let cleanName = String(u.username || 'یوسەر')
                    .replace(/[\\/?*:[\]]/g, '')
                    .trim()
                    .slice(0, 27);
                  if (!cleanName) cleanName = 'یوسەر';

                  let finalSheetName = cleanName;
                  let c = 2;
                  while (wb.SheetNames.includes(finalSheetName)) {
                    finalSheetName = `${cleanName.slice(0, 24)} (${c++})`;
                  }

                  XLSX.utils.book_append_sheet(wb, ws, finalSheetName);
                  sheetsCreated++;
                }
              }

              const cleanDate = (exportFrom || UI.todayStr()).replace(/[^0-9-]/g, '');
              const fileName = `ڕاپۆرتی_گەیاندن_${cleanDate}.xlsx`;
              try {
                XLSX.writeFile(wb, fileName);
              } catch (e) {
                const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
                const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
                const blobUrl = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = blobUrl;
                a.download = fileName;
                document.body.appendChild(a);
                a.click();
                setTimeout(() => { a.remove(); URL.revokeObjectURL(blobUrl); }, 300);
              }

              UI.toast(`فایلی ئێکسڵ بە سەرکەوتوویی دروستکرا (${sheetsCreated} شیت) ✓`, 'success', 4000);
              close();
            } catch (err) {
              UI.toast('هەڵە لە دروستکردنی فایلی ئێکسڵ: ' + err.message, 'error', 5000);
            } finally {
              UI.btnLoading(subBtn, false);
            }
          }
        }
      ]
    });
  }

  async function deleteRecord(rec) {
    const ok = await UI.confirmDialog(`دڵنیاییت لە سڕینەوەی ئەم تۆمارە؟\nشۆفێر: ${rec.driver} — زۆن: ${rec.zone} — بەروار: ${rec.record_date}`, {
      danger: true, okLabel: 'بەڵێ، بسڕەوە', cancelLabel: 'پاشگەزبوونەوە'
    });
    if (!ok) return;

    try {
      const done = await Trash.guardDelete('record', rec, `${rec.driver || '—'} — ${rec.zone || '—'} — ${rec.record_date || '—'}`, () => API.Records.remove(rec.id));
      if (!done) return;
      UI.toast('تۆمارەکە سڕدرایەوە و چووە ڕەشکراوەکان ✓', 'success');
      await loadData({ silent: true });
    } catch (err) {
      UI.toast('هەڵە لە سڕینەوە: ' + err.message, 'error', 4200);
    }
  }

  /* =========================================================
   *  ٢. بەشی بەکارهێنەران (usersv2)
   * ========================================================= */

  function renderUsersTab(wrap) {
    // هەموو پیشەکان — بنەڕەتی + ئەوانەی لە فۆڕمی پیشە زیادکراون
    const professions = [
      ...new Set([
        CONFIG.PROFESSION_DRIVER,
        CONFIG.PROFESSION_DISTRIBUTOR,
        CONFIG.PROFESSION_DELEGATE,
        CONFIG.PROFESSION_SUPERVISOR,
        CONFIG.PROFESSION_ASSISTANT,
        'بەڕێوبەر',
        ...Perms.allProfessions(state.users || []),
      ]),
    ];

    wrap.innerHTML = `
      <section class="card filter-card">
        <div class="admin-header-row" style="margin-bottom:6px">
          <h3 style="font-size:0.96rem"><span class="sec-icon">${UI.icon('users')}</span> بەڕێوەبردنی بەکارهێنەران (خشتەی usersv2)</h3>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-ghost btn-sm" id="adm-migrate-avatars-btn" title="پاشەکەوتکردنی ڕاستەوخۆی وێنەی بەکارهێنەران لە داتابەیس (Base64)">💾 پاشەکەوتکردنی وێنەکان لە داتابەیس</button>
            <button type="button" class="btn btn-ghost btn-sm" id="adm-toggle-pass">👁️ پشاندانی هەموو پاسۆڕدەکان</button>
            <button type="button" class="btn btn-primary btn-sm" id="admin-add-user-btn">➕ بەکارهێنەری نوێ</button>
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label>پیشە</label>
            <select id="adm-user-prof">
              <option value="">هەموو پیشەکان</option>
              ${[...new Set(professions)].map(p => `
                <option value="${UI.esc(p)}" ${state.userProfFilter === p ? 'selected' : ''}>${UI.esc(p)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>گەڕان لە بەکارهێنەران</label>
            <input type="search" id="adm-user-search" placeholder="ناو، پیشە، تێپەڕەوشە..." value="${UI.esc(state.userSearch)}">
          </div>
        </div>
      </section>

      <div class="user-cards-grid" id="adm-user-cards-grid"></div>`;

    function updateUserCardsGrid() {
      const grid = $('#adm-user-cards-grid', wrap);
      if (!grid) return;
      grid.classList.toggle('show-all-pass', state.showAllPass);
      const rows = filteredUsers();
      grid.innerHTML = !rows.length ? `<div class="empty-state" style="grid-column:1/-1"><p>هیچ بەکارهێنەرێک نەدۆزرایەوە.</p></div>` :
        rows.map(u => `
          <div class="user-card${Store.isHidden('users', u.id) ? ' is-hidden' : ''}">
            <div class="user-card-top">
              ${UI.avatarHtml(u, 46)}
              <div class="user-card-info">
                <strong>${UI.esc(u.username)}</strong>
                <span class="chip">${UI.esc(u.profession || '—')}</span>
                ${hiddenBadge('users', u.id)}
              </div>
            </div>
            <div class="user-card-meta">
              <span>تێپەڕەوشە (PIN):</span>
              <span class="pin-code" title="بۆ پشاندان ماوس بهێنە سەر کارتەکە"><span class="pin-masked">••••</span><span class="pin-real">${UI.esc(u.password || '—')}</span></span>
            </div>
            ${(String(u.phone_number_1 || '').trim() || String(u.phone_number_2 || '').trim()) ? `
            <div class="user-card-meta">
              <span>تەلەفۆن:</span>
              <span dir="ltr">${UI.esc([u.phone_number_1, u.phone_number_2].map(p => String(p || '').trim()).filter(Boolean).join(' • '))}</span>
            </div>` : ''}
            ${String(u.location || '').trim() ? `
            <div class="user-card-meta">
              <span>شوێن:</span>
              <span>${UI.esc(u.location)}</span>
            </div>` : ''}
            <div class="user-card-actions">
              <button type="button" class="btn btn-ghost btn-sm adm-usr-view" data-user-id="${UI.esc(String(u.id))}" title="بینینی کارەکان">📋 کارەکانی</button>
              ${hideBtnHtml('users', u.id, 'btn btn-ghost btn-sm')}
              <button type="button" class="btn btn-ghost btn-sm adm-usr-edit" data-id="${u.id}">✏️ دەستکاری</button>
              <button type="button" class="btn btn-danger btn-sm adm-usr-del" data-id="${u.id}">🗑️</button>
            </div>
          </div>`).join('');

      bindHideButtons(grid);

      // بینینی کارەکانی بەکارهێنەر ڕاستەوخۆ — بە ئایدی یوسەر
      grid.querySelectorAll('.adm-usr-view').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.userId;
          state.subtab = 'records';
          state.selectedUser = id;
          state.from = '';
          state.to = '';
          container.querySelectorAll('.admin-tab-btn').forEach(x => x.classList.toggle('active', x.dataset.sub === 'records'));
          loadData();
        });
      });

      grid.querySelectorAll('.adm-usr-edit').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.id);
          const u = state.users.find(x => x.id === id);
          if (u) openUserModal(u, updateUserCardsGrid);
        });
      });

      grid.querySelectorAll('.adm-usr-del').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.id);
          const u = state.users.find(x => x.id === id);
          if (u) deleteUser(u, updateUserCardsGrid);
        });
      });
    }

    // پشاندان/شاردنەوەی هەموو تێپەڕەوشەکان
    $('#adm-toggle-pass', wrap).addEventListener('click', () => {
      state.showAllPass = !state.showAllPass;
      const btn = $('#adm-toggle-pass', wrap);
      btn.textContent = state.showAllPass ? '🙈 شاردنەوەی هەموو پاسۆڕدەکان' : '👁️ پشاندانی هەموو پاسۆڕدەکان';
      const grid = $('#adm-user-cards-grid', wrap);
      if (grid) grid.classList.toggle('show-all-pass', state.showAllPass);
    });

    $('#adm-user-prof', wrap).addEventListener('change', e => {
      state.userProfFilter = e.target.value;
      updateUserCardsGrid();
    });
    $('#adm-user-search', wrap).addEventListener('input', e => {
      state.userSearch = e.target.value;
      updateUserCardsGrid();
    });
    $('#admin-add-user-btn', wrap).addEventListener('click', () => openUserModal(null, updateUserCardsGrid));

    // پاشەکەوتکردنی هەموو وێنەکانی AVATAR_MAP لەناو داتابەیس بە Base64
    const migBtn = $('#adm-migrate-avatars-btn', wrap);
    if (migBtn) migBtn.addEventListener('click', async () => {
      const ok = await UI.confirmDialog(
        'ئایا دەتەوێت وێنەی بەکارهێنەران بە شێوەی Base64 لە داتابەیسدا پاشەکەوت بکەیت تا لە هەموو ئامێرێکدا بە ڕاستەوخۆ دەربکەون؟',
        { okLabel: 'بەڵێ، پاشەکەوت بکە', cancelLabel: 'پاشگەزبوونەوە' }
      );
      if (!ok) return;
      UI.btnLoading(migBtn, true, '...');
      try {
        let updated = 0;
        if (typeof AVATAR_MAP !== 'undefined') {
          for (const u of (state.users || [])) {
            const av = AVATAR_MAP[String(u.id)];
            if (av && (!u.avatar_url || !u.avatar_url.startsWith('data:image/'))) {
              try {
                await API.Lists.updateUser(u.id, { avatar_url: av });
                u.avatar_url = av;
                updated++;
              } catch (e) {
                console.warn('Update user avatar failed:', u.username, e);
              }
            }
          }
        }
        Store.invalidateLists();
        UI.toast(`وێنەی ${UI.fmtNum(updated)} بەکارهێنەر لە داتابەیس نوێ کرایەوە ✓`, 'success', 6000);
        updateUserCardsGrid();
      } catch (err) {
        UI.toast('هەڵە لە پاشەکەوتکردنی وێنەکان: ' + err.message, 'error', 8000);
      } finally {
        UI.btnLoading(migBtn, false);
      }
    });

    updateUserCardsGrid();
  }

  function openUserModal(user = null, onSaved = null) {
    const isEdit = !!user;
    let newAvatar; // undefined = نەگۆڕاو، null = سڕدراوە، string = وێنەی نوێ (dataURL)
    const body = document.createElement('div');
    body.innerHTML = `
      <form id="adm-user-form" autocomplete="off" novalidate>
        <div class="field">
          <label>ناوی بەکارهێنەر *</label>
          <input type="text" id="mu-username" value="${user ? UI.esc(user.username) : ''}">
        </div>
        <div class="field">
          <label>پیشە *</label>
          <select id="mu-prof">
            <option value="${CONFIG.PROFESSION_DRIVER}" ${user?.profession === CONFIG.PROFESSION_DRIVER ? 'selected' : ''}>${CONFIG.PROFESSION_DRIVER}</option>
            <option value="${CONFIG.PROFESSION_DISTRIBUTOR}" ${user?.profession === CONFIG.PROFESSION_DISTRIBUTOR ? 'selected' : ''}>${CONFIG.PROFESSION_DISTRIBUTOR}</option>
            <option value="${CONFIG.PROFESSION_DELEGATE}" ${user?.profession === CONFIG.PROFESSION_DELEGATE ? 'selected' : ''}>${CONFIG.PROFESSION_DELEGATE}</option>
            <option value="${CONFIG.PROFESSION_ASSISTANT}" ${user?.profession === CONFIG.PROFESSION_ASSISTANT ? 'selected' : ''}>${CONFIG.PROFESSION_ASSISTANT}</option>
            <option value="${CONFIG.PROFESSION_SUPERVISOR}" ${user?.profession === CONFIG.PROFESSION_SUPERVISOR || user?.profession === 'بەڕێوبەر' ? 'selected' : ''}>بەڕێوبەر</option>
            ${Perms.allProfessions(state.users || []).filter(p => ![CONFIG.PROFESSION_DRIVER, CONFIG.PROFESSION_DISTRIBUTOR, CONFIG.PROFESSION_DELEGATE, CONFIG.PROFESSION_SUPERVISOR, CONFIG.PROFESSION_ASSISTANT, 'بەڕێوبەر', 'بەریوبەر'].includes(p)).map(p => `
              <option value="${UI.esc(p)}" ${user?.profession === p ? 'selected' : ''}>${UI.esc(p)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>تێپەڕەوشە (٤ ژمارە) *</label>
          <input type="text" id="mu-pass" inputmode="numeric" maxlength="4" value="${user ? UI.esc(user.password || '') : ''}" placeholder="1234" class="pin-input">
        </div>
        <div class="field-row">
          <div class="field"><label>📞 ژمارەی تەلەفۆن ١</label><input type="tel" id="mu-phone1" dir="ltr" placeholder="07XX XXX XXXX" value="${user ? UI.esc(user.phone_number_1 || '') : ''}"></div>
          <div class="field"><label>📞 ژمارەی تەلەفۆن ٢</label><input type="tel" id="mu-phone2" dir="ltr" placeholder="07XX XXX XXXX" value="${user ? UI.esc(user.phone_number_2 || '') : ''}"></div>
        </div>
        <div class="field"><label>📍 شوێن (لۆکەیشن)</label><input type="text" id="mu-location" placeholder="شوێنی بەکارهێنەر" value="${user ? UI.esc(user.location || '') : ''}"></div>
        <div class="field">
          <label>📷 وێنەی پڕۆفایل</label>
          <div class="mu-avatar-row">
            <div id="mu-avatar-preview"></div>
            <div class="mu-avatar-actions">
              <button type="button" class="btn btn-ghost btn-sm" id="mu-avatar-btn">🖼 هەڵبژاردنی وێنە</button>
              <button type="button" class="btn btn-ghost btn-sm" id="mu-avatar-clear">🗑 لابردنی وێنە</button>
            </div>
          </div>
          <input type="file" id="mu-avatar-file" accept="image/*" hidden>
        </div>
      </form>`;

    const renderPreview = () => {
      const box = $('#mu-avatar-preview', body);
      if (!box) return;
      const userAv = (typeof resolveAvatar === 'function' ? resolveAvatar(user) : user?.avatar_url) || user?.avatar_url;
      const cur = newAvatar !== undefined
        ? (newAvatar ? { username: user?.username || '', avatar_url: newAvatar } : null)
        : (userAv ? { username: user?.username || '', avatar_url: userAv } : null);
      box.innerHTML = cur
        ? `<img class="avatar" src="${UI.esc(cur.avatar_url)}" alt="" style="width:64px;height:64px">`
        : `<div class="avatar avatar-fallback" style="width:64px;height:64px;font-size:26px">${UI.esc((user?.username || '؟').trim().charAt(0))}</div>`;
    };
    renderPreview();

    $('#mu-pass', body).addEventListener('input', e => {
      e.target.value = UI.toLatinDigits(e.target.value).replace(/\D/g, '').slice(0, 4);
    });

    $('#mu-avatar-btn', body).addEventListener('click', () => $('#mu-avatar-file', body).click());
    $('#mu-avatar-file', body).addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      UI.avatarEditor(file, {
        onSave: async dataUrl => {
          newAvatar = dataUrl;
          renderPreview();
          UI.toast('وێنەکە ئامادەیە — بۆ پاشەکەوتکردن «پاشەکەوتکردن» دابگرە', 'info', 4000);
        },
      });
    });
    $('#mu-avatar-clear', body).addEventListener('click', () => {
      newAvatar = null;
      renderPreview();
    });

    const { close } = UI.openModal({
      title: isEdit ? '✏️ دەستکاریکردنی بەکارهێنەر' : '➕ زیادکردنی بەکارهێنەری نوێ',
      size: 'wide',
      body,
      actions: [
        { label: 'پاشگەزبوونەوە', className: 'btn-ghost', onClick: () => close() },
        {
          label: isEdit ? 'پاشەکەوتکردن' : 'تۆمارکردن',
          className: 'btn-primary',
          onClick: async (backdrop) => {
            const subBtn = backdrop.querySelector('.modal-foot .btn-primary');
            const username = $('#mu-username', body).value.trim();
            const profession = $('#mu-prof', body).value;
            const password = UI.toLatinDigits($('#mu-pass', body).value.trim());
            const phone1 = $('#mu-phone1', body).value.trim();
            const phone2 = $('#mu-phone2', body).value.trim();
            const location = $('#mu-location', body).value.trim();

            if (!username) { UI.toast('تکایە ناوی بەکارهێنەر بنووسە', 'warning'); return; }
            if (!/^\d{4}$/.test(password)) { UI.toast('تێپەڕەوشە دەبێت ٤ ژمارە بێت', 'warning'); return; }
            const phoneOk = p => !p || /^[+\d][\d\s\-()]{5,19}$/.test(UI.toLatinDigits(p));
            if (!phoneOk(phone1) || !phoneOk(phone2)) { UI.toast('ژمارەی تەلەفۆن دروست نییە — تەنها ژمارە و (+) و بۆشایی ڕێپێدراوە', 'warning', 4500); return; }

            // پشکنینی ناوی دووبارە لە لیستی بەکارهێنەران
            const exists = state.users.some(u => UI.norm(u.username) === UI.norm(username) && (!isEdit || u.id !== user.id));
            if (exists) {
              UI.toast('ئەم ناوی بەکارهێنەرە پێشتر تۆمارکراوە! تکایە ناوێکی جیاواز بنووسە.', 'warning', 4500);
              return;
            }

            UI.btnLoading(subBtn, true, 'پاشەکەوت دەکرێت...');
            try {
              if (isEdit) {
                const patch = {
                  username, profession, password,
                  phone_number_1: phone1 || null,
                  phone_number_2: phone2 || null,
                  location: location || null,
                };
                if (newAvatar !== undefined) {
                  patch.avatar_url = newAvatar || null;
                  if (typeof AVATAR_MAP !== 'undefined') {
                    AVATAR_MAP[String(user.id)] = newAvatar || null;
                  }
                }
                await API.Lists.updateUser(user.id, patch);
                const idx = state.users.findIndex(x => x.id === user.id);
                if (idx !== -1) state.users[idx] = { ...state.users[idx], ...patch };
                UI.toast('بەکارهێنەر نوێ کرایەوە ✓', 'success');
              } else {
                const row = {
                  username, profession, password,
                  phone_number_1: phone1 || null,
                  phone_number_2: phone2 || null,
                  location: location || null,
                };
                if (newAvatar) {
                  row.avatar_url = newAvatar;
                }
                const inserted = await API.Lists.insertUser(row);
                if (inserted?.id && newAvatar && typeof AVATAR_MAP !== 'undefined') {
                  AVATAR_MAP[String(inserted.id)] = newAvatar;
                }
                state.users.unshift(inserted || { id: Date.now(), ...row });
                UI.toast('بەکارهێنەری نوێ زیادکرا ✓', 'success');
              }
              close();
              if (onSaved) onSaved();
              await loadData({ silent: true });
            } catch (err) {
              UI.toast('هەڵە لە پاشەکەوتکردن: ' + err.message, 'error', 4500);
            } finally {
              UI.btnLoading(subBtn, false);
            }
          }
        }
      ]
    });
  }

  async function deleteUser(user, onDeleted = null) {
    if (user.id === App.getUser().id) {
      UI.toast('ناتوانیت هەژماری خۆت بسڕیتەوە!', 'error');
      return;
    }

    const ok = await UI.confirmDialog(`دڵنیاییت لە سڕینەوەی بەکارهێنەر «${user.username}»؟\nپیشە: ${user.profession}`, {
      danger: true, okLabel: 'بەڵێ، بسڕەوە', cancelLabel: 'پاشگەزبوونەوە'
    });
    if (!ok) return;

    try {
      const done = await Trash.guardDelete('user', user, `${user.username || '—'} (${user.profession || '—'})`, () => API.Lists.deleteUser(user.id));
      if (!done) return;
      state.users = state.users.filter(x => x.id !== user.id);
      if (onDeleted) onDeleted();
      UI.toast('بەکارهێنەر سڕدرایەوە و چووە ڕەشکراوەکان ✓', 'success');
      await loadData({ silent: true });
    } catch (err) {
      UI.toast('هەڵە لە سڕینەوە: ' + err.message, 'error', 4200);
    }
  }

  /* =========================================================
   *  ٣. بەشی زۆنەکان (zonesv2)
   * ========================================================= */

  function renderZonesTab(wrap) {
    wrap.innerHTML = `
      <section class="card filter-card">
        <div class="admin-header-row" style="margin-bottom:6px">
          <h3 style="font-size:0.96rem"><span class="sec-icon">${UI.icon('map')}</span> بەڕێوەبردنی زۆنەکان (خشتەی zonesv2)</h3>
          <button type="button" class="btn btn-primary btn-sm" id="admin-add-zone-btn">➕ زۆنی نوێ</button>
        </div>

        <div class="field">
          <label>گەڕان لە زۆنەکان</label>
          <input type="search" id="adm-zone-search" placeholder="ناوی زۆن بنووسە..." value="${UI.esc(state.zoneSearch)}">
        </div>
      </section>

      <div class="zone-cards-grid" id="adm-zone-cards-grid"></div>`;

    function updateZoneCardsGrid() {
      const grid = $('#adm-zone-cards-grid', wrap);
      if (!grid) return;
      const rows = filteredZones();
      grid.innerHTML = !rows.length ? `<div class="empty-state" style="grid-column:1/-1"><p>هیچ زۆنێک نەدۆزرایەوە.</p></div>` :
        rows.map(z => `
          <div class="zone-card${Store.isHidden('zones', z.id) ? ' is-hidden' : ''}">
            <span class="zone-name">🗺️ ${UI.esc(z.name)} ${hiddenBadge('zones', z.id)}</span>
            <div class="zone-actions">
              ${hideBtnHtml('zones', z.id, 'btn-action-sm')}
              <button type="button" class="btn-action-sm btn-edit adm-zn-edit" data-id="${z.id}">✏️</button>
              <button type="button" class="btn-action-sm btn-del adm-zn-del" data-id="${z.id}">🗑️</button>
            </div>
          </div>`).join('');

      bindHideButtons(grid);

      grid.querySelectorAll('.adm-zn-edit').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.id);
          const z = state.zones.find(x => x.id === id);
          if (z) openZoneModal(z, updateZoneCardsGrid);
        });
      });

      grid.querySelectorAll('.adm-zn-del').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.id);
          const z = state.zones.find(x => x.id === id);
          if (z) deleteZone(z, updateZoneCardsGrid);
        });
      });
    }

    $('#adm-zone-search', wrap).addEventListener('input', e => {
      state.zoneSearch = e.target.value;
      updateZoneCardsGrid();
    });
    $('#admin-add-zone-btn', wrap).addEventListener('click', () => openZoneModal(null, updateZoneCardsGrid));

    updateZoneCardsGrid();
  }

  function openZoneModal(zone = null) {
    const isEdit = !!zone;
    const body = document.createElement('div');
    body.innerHTML = `
      <form id="adm-zone-form" novalidate>
        <div class="field">
          <label>ناوی زۆن / ناوچە *</label>
          <input type="text" id="mz-name" value="${zone ? UI.esc(zone.name) : ''}" placeholder="بۆ نموونە: هەولێر - بەختیاری" autocomplete="off">
          <div id="mz-dup" style="margin-top:8px;font-size:0.85rem;line-height:1.7"></div>
        </div>
      </form>`;

    /* — پشکنینی دووبارەبوون — بێ جیاوازی لە space، هێڵ (-)، ژمارەی عەرەبی/لاتینی و پیتە هاوشێوەکان — */
    const key = v => UI.norm(v).replace(/[\s\-–—_.،,]+/g, '');
    const otherZones = list => (list || []).filter(z => !isEdit || String(z.id) !== String(zone.id));
    const findDup = (name, list) => {
      const k = key(name);
      if (!k) return { exact: null, similar: [] };
      const zs = otherZones(list);
      const exact = zs.find(z => key(z.name) === k) || null;
      const similar = exact ? [] : zs.filter(z => {
        const zk = key(z.name);
        return zk && (zk.includes(k) || k.includes(zk));
      }).slice(0, 5);
      return { exact, similar };
    };
    const dupBox = () => $('#mz-dup', body);
    const showDup = () => {
      const box = dupBox();
      if (!box) return;
      const { exact, similar } = findDup($('#mz-name', body).value, state.zones);
      if (exact) {
        box.innerHTML = `<span style="color:var(--danger,#ef4444)">⛔ ئەم زۆنە پێشتر تۆمار کراوە: «${UI.esc(exact.name)}»</span>`;
      } else if (similar.length) {
        box.innerHTML = `<span style="color:var(--warning,#f59e0b)">⚠️ زۆنی هاوشێوە هەیە:</span> ` +
          similar.map(z => `<span class="chip">${UI.esc(z.name)}</span>`).join(' ');
      } else {
        box.innerHTML = '';
      }
    };
    setTimeout(() => { $('#mz-name', body)?.addEventListener('input', showDup); }, 0);

    const { close } = UI.openModal({
      title: isEdit ? '✏️ دەستکاریکردنی زۆن' : '➕ زیادکردنی زۆنی نوێ',
      size: 'wide',
      body,
      actions: [
        { label: 'پاشگەزبوونەوە', className: 'btn-ghost', onClick: () => close() },
        {
          label: isEdit ? 'پاشەکەوتکردن' : 'تۆمارکردن',
          className: 'btn-primary',
          onClick: async (backdrop) => {
            const subBtn = backdrop.querySelector('.modal-foot .btn-primary');
            const name = $('#mz-name', body).value.trim();
            if (!name) { UI.toast('تکایە ناوی زۆن بنووسە', 'warning'); return; }

            UI.btnLoading(subBtn, true, 'پاشەکەوت دەکرێت...');
            try {
              // نوێترین لیست لە سێرڤەر — بۆ ئەوەی ئەو زۆنانەی لە ئامێرێکی تر زیاد کراون بپشکنرێن
              const fresh = await Store.loadLists(true);
              const dup = findDup(name, fresh.zones || state.zones);
              if (dup.exact) {
                state.zones = fresh.zones || state.zones;
                showDup();
                UI.toast(`ئەم زۆنە پێشتر تۆمار کراوە: «${dup.exact.name}»`, 'warning', 4200);
                return;
              }
              if (isEdit) {
                await API.Lists.updateZone(zone.id, { name });
                UI.toast('ناوی زۆن نوێ کرایەوە ✓', 'success');
              } else {
                await API.Lists.insertZone({ name });
                UI.toast('زۆنی نوێ زیادکرا ✓', 'success');
              }
              close();
              await loadData({ silent: true });
            } catch (err) {
              UI.toast('هەڵە لە پاشەکەوتکردن: ' + err.message, 'error', 4200);
            } finally {
              UI.btnLoading(subBtn, false);
            }
          }
        }
      ]
    });
  }

  async function deleteZone(zone) {
    const ok = await UI.confirmDialog(`دڵنیاییت لە سڕینەوەی زۆنی «${zone.name}»؟`, {
      danger: true, okLabel: 'بەڵێ، بسڕەوە', cancelLabel: 'پاشگەزبوونەوە'
    });
    if (!ok) return;

    try {
      const done = await Trash.guardDelete('zone', zone, zone.name || '—', () => API.Lists.deleteZone(zone.id));
      if (!done) return;
      UI.toast('زۆن سڕدرایەوە و چووە ڕەشکراوەکان ✓', 'success');
      await loadData({ silent: true });
    } catch (err) {
      UI.toast('هەڵە لە سڕینەوە: ' + err.message, 'error', 4200);
    }
  }


  /* =========================================================
   *  ٤. بەشی سەیارەکان (vehiclesv2)
   * ========================================================= */
  function renderVehiclesTab(wrap) {
    wrap.innerHTML = `
      <section class="card filter-card">
        <div class="admin-header-row" style="margin-bottom:6px">
          <h3 style="font-size:0.96rem"><span class="sec-icon">${UI.icon('truck')}</span> بەڕێوەبردنی ژمارەی سەیارەکان (خشتەی vehiclesv2)</h3>
          <button type="button" class="btn btn-primary btn-sm" id="admin-add-veh-btn">➕ سەیارەی نوێ</button>
        </div>
        <div class="field">
          <label>گەڕان لە سەیارەکان</label>
          <input type="search" id="adm-veh-search" placeholder="ژمارەی سەیارە بنووسە..." value="${UI.esc(state.vehicleSearch)}">
        </div>
      </section>
      <div class="zone-cards-grid" id="adm-veh-cards-grid"></div>`;

    function updateGrid() {
      const grid = $('#adm-veh-cards-grid', wrap);
      if (!grid) return;
      const rows = filteredVehicles();
      grid.innerHTML = state.vehiclesError && !state.vehicles.length
        ? `<div class="empty-state" style="grid-column:1/-1"><div class="empty-ico">⚠️</div><p>نەتوانرا ژمارەی سەیارەکان لە Supabase بهێنرێت: ${UI.esc(state.vehiclesError)}</p></div>`
        : !rows.length ? `<div class="empty-state" style="grid-column:1/-1"><p>هیچ سەیارەیەک نەدۆزرایەوە.</p></div>` :
          rows.map(r => `
          <div class="zone-card${Store.isHidden('vehicles', r.id) ? ' is-hidden' : ''}">
            <span class="zone-name">🚐 ${UI.esc(vehicleLabel(r))} ${hiddenBadge('vehicles', r.id)}</span>
            <div class="zone-actions">
              ${hideBtnHtml('vehicles', r.id, 'btn-action-sm')}
              <button type="button" class="btn-action-sm btn-edit adm-veh-edit" data-id="${UI.esc(String(r.id))}">✏️</button>
              <button type="button" class="btn-action-sm btn-del adm-veh-del" data-id="${UI.esc(String(r.id))}">🗑️</button>
            </div>
          </div>`).join('');

      bindHideButtons(grid);
      const find = btn => state.vehicles.find(x => String(x.id) === btn.dataset.id);
      grid.querySelectorAll('.adm-veh-edit').forEach(btn => btn.addEventListener('click', () => {
        const r = find(btn); if (r) openVehicleModal(r);
      }));
      grid.querySelectorAll('.adm-veh-del').forEach(btn => btn.addEventListener('click', () => {
        const r = find(btn); if (r) deleteVehicle(r);
      }));
    }

    $('#adm-veh-search', wrap).addEventListener('input', e => {
      state.vehicleSearch = e.target.value;
      updateGrid();
    });
    $('#admin-add-veh-btn', wrap).addEventListener('click', () => openVehicleModal(null));
    updateGrid();
  }

  function openVehicleModal(veh = null) {
    const isEdit = !!veh;
    const body = document.createElement('div');
    body.innerHTML = `
      <form id="adm-veh-form" novalidate>
        <div class="field">
          <label>ژمارەی سەیارە *</label>
          <input type="text" id="mv-number" value="${veh ? UI.esc(vehicleLabel(veh)) : ''}" placeholder="بۆ نموونە: 12345 هەولێر" autocomplete="off">
          <div id="mv-dup" style="margin-top:8px;font-size:0.85rem;line-height:1.7"></div>
        </div>
      </form>`;

    // پشکنینی دووبارەبوون — بێ جیاوازی لە space و هێڵ و ژمارەی عەرەبی/لاتینی
    const key = x => UI.norm(x).replace(/[\s\-–—_.،,]+/g, '');
    const others = list => (list || []).filter(r => !isEdit || String(r.id) !== String(veh.id));
    const findDup = (name, list) => {
      const k = key(name);
      if (!k) return { exact: null, similar: [] };
      const rs = others(list);
      const exact = rs.find(r => key(vehicleLabel(r)) === k) || null;
      const similar = exact ? [] : rs.filter(r => {
        const rk = key(vehicleLabel(r));
        return rk && (rk.includes(k) || k.includes(rk));
      }).slice(0, 5);
      return { exact, similar };
    };
    const showDup = () => {
      const box = $('#mv-dup', body);
      if (!box) return;
      const { exact, similar } = findDup($('#mv-number', body).value, state.vehicles);
      if (exact) box.innerHTML = `<span style="color:var(--danger,#ef4444)">⛔ ئەم ژمارەیە پێشتر تۆمار کراوە: «${UI.esc(vehicleLabel(exact))}»</span>`;
      else if (similar.length) box.innerHTML = `<span style="color:var(--warning,#f59e0b)">⚠️ ژمارەی هاوشێوە هەیە:</span> ` + similar.map(r => `<span class="chip">${UI.esc(vehicleLabel(r))}</span>`).join(' ');
      else box.innerHTML = '';
    };
    setTimeout(() => { $('#mv-number', body)?.addEventListener('input', showDup); }, 0);

    const { close } = UI.openModal({
      title: isEdit ? '✏️ دەستکاریکردنی سەیارە' : '➕ زیادکردنی سەیارەی نوێ',
      size: 'wide',
      body,
      actions: [
        { label: 'پاشگەزبوونەوە', className: 'btn-ghost', onClick: () => close() },
        {
          label: isEdit ? 'پاشەکەوتکردن' : 'تۆمارکردن',
          className: 'btn-primary',
          onClick: async (backdrop) => {
            const subBtn = backdrop.querySelector('.modal-foot .btn-primary');
            const number = $('#mv-number', body).value.trim();
            if (!number) { UI.toast('تکایە ژمارەی سەیارە بنووسە', 'warning'); return; }

            UI.btnLoading(subBtn, true, 'پاشەکەوت دەکرێت...');
            try {
              const fresh = await Store.loadLists(true);
              const dup = findDup(number, fresh.vehicles || state.vehicles);
              if (dup.exact) {
                state.vehicles = fresh.vehicles || state.vehicles;
                showDup();
                UI.toast(`ئەم ژمارەیە پێشتر تۆمار کراوە: «${vehicleLabel(dup.exact)}»`, 'warning', 4200);
                return;
              }
              const col = (isEdit && vehicleKeyOf(veh)) ? vehicleKeyOf(veh) : vehicleKey();
              if (isEdit) {
                await API.Lists.updateVehicle(veh.id, { [col]: number });
                UI.toast('ژمارەی سەیارە نوێ کرایەوە ✓', 'success');
              } else {
                await API.Lists.insertVehicle({ [col]: number });
                UI.toast('سەیارەی نوێ زیادکرا ✓', 'success');
              }
              close();
              await loadData({ silent: true });
            } catch (err) {
              UI.toast('هەڵە لە پاشەکەوتکردن: ' + err.message, 'error', 4200);
            } finally {
              UI.btnLoading(subBtn, false);
            }
          }
        }
      ]
    });
  }

  async function deleteVehicle(veh) {
    const ok = await UI.confirmDialog(`دڵنیاییت لە سڕینەوەی سەیارەی «${vehicleLabel(veh)}»؟`, {
      danger: true, okLabel: 'بەڵێ، بسڕەوە', cancelLabel: 'پاشگەزبوونەوە'
    });
    if (!ok) return;
    try {
      const done = await Trash.guardDelete('vehicle', veh, vehicleLabel(veh) || '—', () => API.Lists.deleteVehicle(veh.id));
      if (!done) return;
      UI.toast('سەیارە سڕدرایەوە و چووە ڕەشکراوەکان ✓', 'success');
      await loadData({ silent: true });
    } catch (err) {
      UI.toast('هەڵە لە سڕینەوە: ' + err.message, 'error', 4200);
    }
  }

  /* =========================================================
   *  ٥. بەشی ڕەشکراوەکان — باک ئەپی هەموو داتایەکی سڕاوە (٣٠ ڕۆژ)
   * ========================================================= */

  const trashFmtDate = ts => {
    const d = new Date(ts);
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} • ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  function trashSummary(item) {
    const d = item.data || {};
    if (item.kind === 'record') {
      return [
        d.driver && `شۆفێر: ${d.driver}`,
        d.distributor && `دابەشکار: ${d.distributor}`,
        d.zone && `زۆن: ${d.zone}`,
        d.vehicle && `سەیارە: ${d.vehicle}`,
        d.record_date && `بەروار: ${d.record_date}`,
      ].filter(Boolean).join(' — ') || item.label;
    }
    if (item.kind === 'user') return [d.username, d.profession && `(${d.profession})`, d.phone_number_1].filter(Boolean).join(' ') || item.label;
    return item.label || '—';
  }

  function renderTrashTab(wrap) {
    wrap.innerHTML = `
      <section class="card filter-card">
        <div class="admin-header-row" style="margin-bottom:6px">
          <h3 style="font-size:0.96rem"><span class="sec-icon">${UI.icon('trash')}</span> ڕەشکراوەکان</h3>
          <button type="button" class="btn btn-danger btn-sm" id="trash-empty-btn">🗑 بەتاڵکردنی هەموو</button>
        </div>
        <p class="hint" style="margin:0 0 8px">هەر داتایەک بسڕدرێتەوە لێرە باک ئەپ دەکرێت و دوای ${Trash.RETENTION_DAYS} ڕۆژ بە خۆکاری بە یەکجاری دەسڕدرێتەوە. دەتوانیت بیگەڕێنیتەوە یان پێش کاتەکە بە یەکجاری بیسڕیتەوە.</p>
        <div class="field-row">
          <div class="field" style="margin-bottom:0"><input type="search" id="trash-search" placeholder="گەڕان لە ڕەشکراوەکان..." autocomplete="off" value="${UI.esc(state.trashSearch)}"></div>
          <div class="field" style="margin-bottom:0">
            <select id="trash-kind">
              <option value="">هەموو جۆرەکان</option>
              ${Object.entries(Trash.KINDS).map(([k, v]) => `<option value="${k}" ${state.trashKind === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
          </div>
        </div>
      </section>
      <div id="trash-list"></div>`;

    $('#trash-search', wrap).addEventListener('input', e => { state.trashSearch = e.target.value; renderTrashList(wrap); });
    $('#trash-kind', wrap).addEventListener('change', e => { state.trashKind = e.target.value; renderTrashList(wrap); });
    $('#trash-empty-btn', wrap).addEventListener('click', async () => {
      const n = Trash.list().length;
      if (!n) { UI.toast('ڕەشکراوەکان بەتاڵە', 'info'); return; }
      const ok = await UI.confirmDialog(`دڵنیاییت لە سڕینەوەی یەکجاریی هەموو ${UI.fmtNum(n)} داتای ڕەشکراوەکان؟\nئەم کردارە ناگەڕێتەوە و هیچ شتێک نامێنێتەوە!`, {
        danger: true, okLabel: 'بەڵێ، بە یەکجاری بیسڕەوە', cancelLabel: 'پاشگەزبوونەوە'
      });
      if (!ok) return;
      Trash.clear();
      UI.toast('هەموو ڕەشکراوەکان بە یەکجاری سڕدرانەوە ✓', 'success');
      renderContent();
    });

    renderTrashList(wrap);
  }

  function renderTrashList(wrap) {
    const box = $('#trash-list', wrap);
    if (!box) return;
    const q = norm(state.trashSearch);
    let items = Trash.list();
    if (state.trashKind) items = items.filter(x => x.kind === state.trashKind);
    if (q) items = items.filter(x => norm(trashSummary(x) + ' ' + (Trash.KINDS[x.kind]?.label || '')).includes(q));

    if (!items.length) {
      box.innerHTML = `
        <div class="empty-state">
          <div class="empty-ico">🗑</div>
          <p>${(q || state.trashKind) ? 'هیچ داتایەک نەدۆزرایەوە بۆ ئەم گەڕانە.' : 'ڕەشکراوەکان بەتاڵە.'}</p>
        </div>`;
      return;
    }

    box.innerHTML = `
      <div class="card table-card">
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>جۆر</th><th>زانیاری</th><th>کاتی سڕینەوە</th><th>ماوە</th><th>کردار</th></tr></thead>
            <tbody>
              ${items.map(x => {
      const k = Trash.KINDS[x.kind] || { label: x.kind, icon: '📄' };
      const left = Trash.daysLeft(x);
      return `<tr data-tid="${UI.esc(x.tid)}">
                  <td data-label="جۆر" class="nowrap">${k.icon} ${UI.esc(k.label)}</td>
                  <td data-label="زانیاری">${UI.esc(trashSummary(x))}</td>
                  <td data-label="کاتی سڕینەوە" class="nowrap">${UI.esc(trashFmtDate(x.deletedAt))}</td>
                  <td data-label="ماوە" class="nowrap" style="${left <= 3 ? 'color:#ef4444;font-weight:700' : ''}">${UI.fmtNum(left)} ڕۆژ</td>
                  <td data-label="کردار" class="nowrap">
                    <button type="button" class="btn btn-ghost btn-sm" data-trash-restore="${UI.esc(x.tid)}">↩ گەڕاندنەوە</button>
                    <button type="button" class="btn btn-danger btn-sm" data-trash-purge="${UI.esc(x.tid)}">✖ سڕینەوەی یەکجاری</button>
                  </td>
                </tr>`;
    }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    box.querySelectorAll('[data-trash-restore]').forEach(b => b.addEventListener('click', () => restoreTrashItem(b.dataset.trashRestore, b)));
    box.querySelectorAll('[data-trash-purge]').forEach(b => b.addEventListener('click', () => purgeTrashItem(b.dataset.trashPurge)));
  }

  async function purgeTrashItem(tid) {
    const item = Trash.list().find(x => x.tid === tid);
    if (!item) return;
    const ok = await UI.confirmDialog(`دڵنیاییت لە سڕینەوەی یەکجاریی «${trashSummary(item)}»؟\nئەم کردارە ناگەڕێتەوە و هیچ شتێک نامێنێتەوە!`, {
      danger: true, okLabel: 'بەڵێ، بە یەکجاری بیسڕەوە', cancelLabel: 'پاشگەزبوونەوە'
    });
    if (!ok) return;
    Trash.remove(tid);
    UI.toast('بە یەکجاری سڕدرایەوە ✓', 'success');
    renderContent();
  }

  async function restoreTrashItem(tid, btn) {
    const item = Trash.list().find(x => x.tid === tid);
    if (!item) return;
    const d = item.data || {};

    // ڕێگری لە دووبارەبوونەوە: ئەگەر هەمان ناو/ژمارە ئێستا هەیە
    const dupMsg = (() => {
      if (item.kind === 'user' && state.users.some(u => norm(u.username) === norm(d.username))) return `بەکارهێنەرێک بە ناوی «${d.username}» ئێستا هەیە`;
      if (item.kind === 'zone' && state.zones.some(z => norm(z.name) === norm(d.name))) return `زۆنێک بە ناوی «${d.name}» ئێستا هەیە`;
      if (item.kind === 'vehicle' && state.vehicles.some(v => norm(vehicleLabel(v)) === norm(vehicleLabel(d)))) return `سەیارەیەک بە ژمارەی «${vehicleLabel(d)}» ئێستا هەیە`;
      return '';
    })();
    if (dupMsg) { UI.toast(dupMsg + ' — ناتوانرێت بگەڕێندرێتەوە', 'warning', 4500); return; }

    const insertFn = {
      record: x => API.Records.insert(x),
      user: x => API.Lists.insertUser(x),
      zone: x => API.Lists.insertZone(x),
      vehicle: x => API.Lists.insertVehicle(x),
    }[item.kind];
    if (!insertFn) return;

    if (btn) UI.btnLoading(btn, true, '...');
    try {
      try {
        await insertFn({ ...d });          // سەرەتا بە هەمان ئایدی (بۆ ئەوەی پەیوەندییەکان نەپچڕێن)
      } catch (err) {
        if (d.id === undefined) throw err;
        const { id, ...rest } = d;          // ئەگەر ئایدییەکە وەرنەگیرا، بە ئایدی نوێ
        await insertFn(rest);
      }
      Trash.remove(tid);
      if (item.kind !== 'record' && Store.invalidateLists) Store.invalidateLists();
      UI.toast('بە سەرکەوتوویی گەڕێندرایەوە ✓', 'success');
      await loadData({ silent: true });
    } catch (err) {
      UI.toast('هەڵە لە گەڕاندنەوە: ' + err.message, 'error', 4500);
    } finally {
      if (btn) UI.btnLoading(btn, false);
    }
  }

  /* ---------------- نوێبوونەوەی خۆکار ---------------- */

  function start() {
    stop();
    refreshTimer = setInterval(() => {
      if (!document.hidden && container && container.isConnected) loadData({ silent: true });
    }, CONFIG.REPORTS_REFRESH_SEC * 1000);
  }

  function stop() {
    if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
  }

  return { render, stop, openExcelExportModal, openVehicleModal, openRecordModal };
})();

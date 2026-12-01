// RecDash - fitur "Kosong / Masuk Barang" (input langsung di tabel, tanpa pop up)
// Pasang: tambahkan  <script src="etalase.js"></script>  tepat sebelum </body> di public/index.html
(function () {
  'use strict';
  if (typeof sb === 'undefined' || typeof TABS === 'undefined' || typeof tab !== 'function' || typeof reload !== 'function') {
    console.warn('etalase.js: script utama belum dimuat, fitur Kosong/Masuk Barang tidak aktif.'); return;
  }

  // ---------- konfigurasi ----------
  const E_TIPE = ['Restock Etalase', 'Kosong Etalase'];
  const E_GUDANG = ['Tangerang', 'Balikpapan', 'Surabaya', 'Batam'];
  // Toko yang harus dicek per gudang. Ubah / tambah di sini kalau ada toko baru.
  const TOKO_GUDANG = {
    Tangerang: ['Tianzhy', 'Serbajkt', 'Sudut', 'Semuaada', 'Gly', 'Pojok', 'Tiktok Serba', 'Tiktok Homewpp', 'Tiktok Newserba', 'Tiktok Homeglowup'],
    Surabaya: ['Sbyapaajaada', 'Sbytianzhy'],
    Balikpapan: ['Serbabpp'],
    Batam: ['Serbabatam'],
  };
  const TIPE_COLOR = { 'Restock Etalase': 'green', 'Kosong Etalase': 'red' };

  // ---------- helper ----------
  const $e = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = m => { if (typeof toast === 'function') toast(m); else alert(m); };
  const last = k => { try { return localStorage.getItem('last_' + k) || ''; } catch (_) { return ''; } };
  const setLast = (k, v) => { try { localStorage.setItem('last_' + k, v); } catch (_) {} };
  const fdt = v => new Date(v).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const ymdNow = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const PAL = ['blue', 'purple', 'teal', 'pink', 'orange', 'green'];
  const hashColor = v => { let h = 0; for (const ch of String(v).toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PAL[h % PAL.length]; };
  const tokoList = g => TOKO_GUDANG[g] || [];
  const cekMap = r => new Map((r.etalase_cek || []).map(x => [x.toko, x.created_at]));
  const isDone = r => { const l = tokoList(r.gudang), m = cekMap(r); return l.length > 0 && l.every(t => m.has(t)); };
  const optHtml = (opts, cur) => opts.map(o => `<option ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('');
  const prevChips = g => `<div class="tkwrap">${tokoList(g).map(t => `<span class="tk prev">${esc(t)}</span>`).join('')}</div>`;

  const st = { rows: [], ready: false, keep: new Set() };
  let seq = 0;

  // ---------- CSS + HTML ----------
  const style = document.createElement('style');
  style.textContent = `
  #etalaseView { display:none; }
  main.custom > #etalaseView { display:block; }
  main.custom > :not(#joke):not(#etalaseView) { display:none !important; }
  .cellin { width:100%; min-width:200px; background:transparent; border:1px solid transparent; padding:6px 8px; border-radius:8px; }
  .cellin:hover, .cellin:focus { border-color:var(--line); background:var(--card); }
  tr.addrow td { background:color-mix(in srgb, var(--primary) 7%, var(--card)); }
  .muted { color:var(--muted); }
  .tkwrap { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
  .tk { display:inline-flex; align-items:center; gap:6px; padding:3px 10px 3px 8px; border:1px solid var(--line); border-radius:999px; font-size:12.5px; cursor:pointer; user-select:none; background:var(--card); }
  .tk input { accent-color:var(--green); }
  .tk.on { background:color-mix(in srgb, var(--green) 16%, var(--card)); border-color:color-mix(in srgb, var(--green) 45%, var(--line)); color:var(--green); font-weight:600; }
  .tk.prev { opacity:.55; cursor:default; }
  .prog { font-size:12px; font-weight:700; color:var(--muted); margin-left:4px; white-space:nowrap; }
  .prog.ok { color:var(--green); }
  tr.done > td { opacity:.6; }
  @media (max-width:700px) { .cellin { min-width:0; } }`;
  document.head.appendChild(style);

  const section = document.createElement('section');
  section.id = 'etalaseView';
  section.innerHTML = `
    <div class="toolbar">
      <input id="eSearch" class="grow" placeholder="Cari nama produk / varian…">
      <select id="eTipe"><option value="">Semua tipe</option>${E_TIPE.map(t => `<option>${t}</option>`).join('')}</select>
      <select id="eGudang"><option value="">Semua gudang</option>${E_GUDANG.map(g => `<option>${g}</option>`).join('')}</select>
      <select id="eStatus"><option value="belum">Belum selesai</option><option value="selesai">Selesai</option><option value="">Semua</option></select>
      <button id="eRefresh" class="btn" title="Muat ulang">↻</button>
      <button id="eExport" class="btn">⬇ CSV</button>
    </div>
    <div class="wrap">
      <table>
        <thead><tr><th>Tanggal</th><th>Nama produk / varian</th><th>Tipe</th><th>Gudang</th><th>Toko (centang kalau sudah)</th><th></th></tr></thead>
        <tbody id="eAdd"></tbody>
        <tbody id="eBody"></tbody>
      </table>
      <div id="eEmpty" class="empty hidden"></div>
    </div>
    <div class="pager" id="eInfo" style="justify-content:flex-start"></div>`;
  document.querySelector('main').appendChild(section);

  // ---------- init (sekali, saat tab pertama kali dibuka) ----------
  function init() {
    if (st.ready) return;
    st.ready = true;
    const tp = last('etipe') || E_TIPE[0], gd = last('egudang') || E_GUDANG[0];
    $e('eAdd').innerHTML = `<tr class="addrow">
      <td data-label="Tanggal"><span class="muted">baru</span></td>
      <td data-label="Nama produk / varian"><input id="eaNama" class="cellin" style="border-color:var(--line);background:var(--card)" placeholder="Ketik nama produk / varian, lalu Enter" autocomplete="off"></td>
      <td data-label="Tipe"><select id="eaTipe" class="sel b-gray" style="color:var(--text)">${optHtml(E_TIPE, tp)}</select></td>
      <td data-label="Gudang"><select id="eaGudang" class="sel b-gray" style="color:var(--text)">${optHtml(E_GUDANG, gd)}</select></td>
      <td data-label="Toko" id="eaToko">${prevChips(gd)}</td>
      <td class="act"><button id="eaBtn" class="btn primary sm">+ Tambah</button></td></tr>`;
    $e('eAdd').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'eaNama') { e.preventDefault(); add(); } });
    $e('eAdd').addEventListener('change', e => { if (e.target.id === 'eaGudang') $e('eaToko').innerHTML = prevChips(e.target.value); });
    $e('eAdd').addEventListener('click', e => { if (e.target.id === 'eaBtn') add(); });

    $e('eBody').addEventListener('change', e => {
      const f = e.target.closest('[data-e]'); if (f) { saveField(f.dataset.id, f.dataset.e, f.value, f); return; }
      const c = e.target.closest('[data-cek]'); if (c) toggleCek(c.dataset.cek, c.dataset.toko, c.checked);
    });
    $e('eBody').addEventListener('click', e => { const d = e.target.closest('[data-edel]'); if (d) del(d.dataset.edel); });

    let t; $e('eSearch').addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 150); });
    ['eTipe', 'eGudang', 'eStatus'].forEach(id => $e(id).addEventListener('change', () => { st.keep.clear(); render(); }));
    $e('eRefresh').onclick = () => { st.keep.clear(); load(); };
    $e('eExport').onclick = exportCsv;
    setInterval(() => {   // segarkan otomatis tiap 1 menit supaya centang rekan kerja ikut terlihat
      const busy = document.activeElement && document.activeElement.closest && document.activeElement.closest('#eBody');
      if (S.tab === 'etalase' && !document.hidden && !$e('app').classList.contains('hidden') && !busy) load();
    }, 60000);
  }

  // ---------- data ----------
  async function add() {
    const nama = $e('eaNama').value.trim();
    if (!nama) { say('Isi nama produk / varian dulu'); $e('eaNama').focus(); return; }
    const tipe = $e('eaTipe').value, gudang = $e('eaGudang').value;
    $e('eaBtn').disabled = true;
    const { error } = await sb.from('etalase').insert({ nama_produk: nama, tipe, gudang });
    $e('eaBtn').disabled = false;
    if (error) { say('Gagal: ' + error.message); return; }
    setLast('etipe', tipe); setLast('egudang', gudang);
    $e('eaNama').value = ''; $e('eaNama').focus();
    say('Ditambahkan'); load();
  }

  async function load() {
    const id = ++seq;
    $e('eBody').classList.add('dim');
    const { data, error } = await sb.from('etalase').select('id,nama_produk,tipe,gudang,created_at,etalase_cek(toko,created_at)')
      .order('created_at', { ascending: false }).limit(500);
    if (id !== seq) return;
    $e('eBody').classList.remove('dim');
    if (error) { say('Gagal memuat: ' + error.message); return; }
    st.rows = data; render();
  }

  function filtered() {
    const q = $e('eSearch').value.trim().toLowerCase(), tp = $e('eTipe').value, gd = $e('eGudang').value, sts = $e('eStatus').value;
    return st.rows.filter(r => {
      if (q && !r.nama_produk.toLowerCase().includes(q)) return false;
      if (tp && r.tipe !== tp) return false;
      if (gd && r.gudang !== gd) return false;
      const done = isDone(r);
      // baris yang baru dicentang tetap tampil sampai disegarkan / filter diganti
      return st.keep.has(r.id) || (sts === 'belum' ? !done : sts === 'selesai' ? done : true);
    });
  }

  function render() {
    const list = filtered();
    $e('eBody').innerHTML = list.map(r => {
      const l = tokoList(r.gudang), m = cekMap(r), n = l.filter(t => m.has(t)).length, done = isDone(r);
      const chips = l.map(t => `<label class="tk ${m.has(t) ? 'on' : ''}" title="${m.has(t) ? 'Dicentang ' + fdt(m.get(t)) : 'Belum'}"><input type="checkbox" data-cek="${r.id}" data-toko="${esc(t)}" ${m.has(t) ? 'checked' : ''}>${esc(t)}</label>`).join('');
      return `<tr class="${done ? 'done' : ''}">
        <td data-label="Tanggal">${fdt(r.created_at)}</td>
        <td data-label="Nama produk / varian"><input class="cellin" data-e="nama_produk" data-id="${r.id}" value="${esc(r.nama_produk)}"></td>
        <td data-label="Tipe"><select class="sel b-${TIPE_COLOR[r.tipe] || 'gray'}" data-e="tipe" data-id="${r.id}">${optHtml(E_TIPE, r.tipe)}</select></td>
        <td data-label="Gudang"><select class="sel b-${hashColor(r.gudang)}" data-e="gudang" data-id="${r.id}">${optHtml(E_GUDANG, r.gudang)}</select></td>
        <td data-label="Toko"><div class="tkwrap">${chips}<span class="prog ${done ? 'ok' : ''}">${n}/${l.length}${done ? ' ✓' : ''}</span></div></td>
        <td class="act"><button class="btn sm danger" data-edel="${r.id}">Hapus</button></td></tr>`;
    }).join('');
    $e('eEmpty').classList.toggle('hidden', list.length > 0);
    $e('eEmpty').textContent = 'Tidak ada data pada filter ini. Tambahkan lewat baris input di atas.';
    const belum = list.filter(r => !isDone(r)).length;
    $e('eInfo').textContent = `${list.length} tampil · ${belum} belum selesai · dari ${st.rows.length} data terbaru (maks 500)`;
  }

  async function saveField(id, field, value, el) {
    const r = st.rows.find(x => x.id === id); if (!r) return;
    if (field === 'nama_produk') {
      value = value.trim();
      if (!value) { el.value = r.nama_produk; say('Nama produk tidak boleh kosong'); return; }
    }
    if (field === 'gudang' && r.gudang !== value && (r.etalase_cek || []).length) {
      if (!confirm('Ganti gudang akan menghapus centang toko di baris ini. Lanjut?')) { el.value = r.gudang; return; }
      const d = await sb.from('etalase_cek').delete().eq('etalase_id', id);
      if (d.error) { say('Gagal: ' + d.error.message); el.value = r.gudang; return; }
      r.etalase_cek = [];
    }
    const { error } = await sb.from('etalase').update({ [field]: value }).eq('id', id);
    if (error) { say('Gagal: ' + error.message); load(); return; }
    r[field] = value; render(); say('Tersimpan');
  }

  async function toggleCek(id, toko, checked) {
    const r = st.rows.find(x => x.id === id); if (!r) return;
    const q = checked ? sb.from('etalase_cek').upsert({ etalase_id: id, toko }, { onConflict: 'etalase_id,toko', ignoreDuplicates: true })
                      : sb.from('etalase_cek').delete().eq('etalase_id', id).eq('toko', toko);
    const { error } = await q;
    if (error) { say('Gagal: ' + error.message); load(); return; }
    r.etalase_cek = (r.etalase_cek || []).filter(x => x.toko !== toko);
    if (checked) r.etalase_cek.push({ toko, created_at: new Date().toISOString() });
    st.keep.add(id); render();
  }

  async function del(id) {
    const r = st.rows.find(x => x.id === id);
    if (!confirm(`Hapus "${r ? r.nama_produk : 'baris ini'}"?`)) return;
    const { error } = await sb.from('etalase').delete().eq('id', id);   // centang toko ikut terhapus (cascade)
    if (error) { say('Gagal: ' + error.message); return; }
    say('Terhapus'); load();
  }

  function exportCsv() {
    const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filtered().map(r => {
      const l = tokoList(r.gudang), m = cekMap(r);
      return [fdt(r.created_at), r.nama_produk, r.tipe, r.gudang, l.filter(t => m.has(t)).join('; '), l.filter(t => !m.has(t)).join('; ')];
    });
    const head = ['Tanggal', 'Nama Produk / Varian', 'Tipe', 'Gudang', 'Toko Selesai', 'Toko Belum'];
    const csv = [head, ...rows].map(r => r.map(cell).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `kosong-masuk-barang-${ymdNow()}.csv`; a.click();
  }

  // ---------- pasang ke aplikasi ----------
  TABS.etalase = { label: 'Kosong/Masuk Barang', custom: true };
  const origReload = window.reload;
  window.reload = function () {
    const t = tab();
    document.querySelector('main').classList.toggle('custom', !!t.custom);
    if (t.custom) { init(); load(); return; }
    return origReload.apply(this, arguments);
  };
  if (!$e('app').classList.contains('hidden')) renderTabs();
})();

'use strict';

/* =========================
   1) IndexedDB 래퍼
   ========================= */
const DB_NAME = 'cart-db';
const DB_VERSION = 1;
const STORE = 'items';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
        store.createIndex('barcode', 'barcode');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let dbPromise = openDB();

async function tx(mode, fn) {
  const db = await dbPromise;
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const result = fn(store);
    t.oncomplete = () => resolve(result?.result ?? result);
    t.onerror = () => reject(t.error);
  });
}

const db = {
  getAll: () => tx('readonly', s => s.getAll()),
  put: item => tx('readwrite', s => s.put(item)),
  putAll: list => tx('readwrite', s => { list.forEach(i => s.put(i)); }), // 🆕 한 번에 저장
  remove: id => tx('readwrite', s => s.delete(id)),
  clear: () => tx('readwrite', s => s.clear()),
};

/* =========================
   2) 상태와 DOM 요소
   ========================= */
let items = [];

const $ = sel => document.querySelector(sel);
const form = $('#itemForm');
const editIdEl = $('#editId');
const nameEl = $('#name');
const priceEl = $('#price');
const qtyEl = $('#qty');
const submitBtn = $('#submitBtn');
const cancelEditBtn = $('#cancelEditBtn');
const listEl = $('#itemList');
const emptyMsg = $('#emptyMsg');

// 🆕 나누기 관련 요소
const keepTogetherEl = $('#keepTogether');
const splitMsg = $('#splitMsg');
const splitResult = $('#splitResult');

const won = n => n.toLocaleString('ko-KR');

function makeId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function escapeHTML(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// 🆕 cartA: 카트 A에 담긴 개수 (null이면 아직 나누지 않음)
//     카트 B 개수 = qty - cartA
const isAssigned = item => item.cartA !== null && item.cartA !== undefined;

// 🆕 수량이 바뀌었을 때 cartA가 수량을 넘지 않도록 보정
function clampCart(item) {
  if (isAssigned(item)) item.cartA = Math.min(Math.max(0, item.cartA), item.qty);
}

/* =========================
   3) 화면 그리기
   ========================= */
function render() {
  items.sort((a, b) => a.createdAt - b.createdAt);

  listEl.innerHTML = items.map(item => `
    <li class="item" data-id="${item.id}">
      <div class="item-info">
        <div class="item-name">${escapeHTML(item.name)}</div>
        <div class="item-sub">${won(item.price)}원 × ${item.qty}</div>
      </div>
      <div class="qty-ctrl">
        <button type="button" data-action="dec" aria-label="수량 감소">−</button>
        <span>${item.qty}</span>
        <button type="button" data-action="inc" aria-label="수량 증가">+</button>
      </div>
      <div class="item-sum">${won(item.price * item.qty)}원</div>
      <button type="button" class="icon-btn" data-action="edit" aria-label="수정">✏️</button>
      <button type="button" class="icon-btn" data-action="delete" aria-label="삭제">🗑️</button>
    </li>
  `).join('');

  const totalQty = items.reduce((s, i) => s + i.qty, 0);
  const totalPrice = items.reduce((s, i) => s + i.price * i.qty, 0);

  $('#itemCount').textContent = `(${items.length})`;
  $('#totalQty').textContent = won(totalQty);
  $('#totalPrice').textContent = won(totalPrice);
  emptyMsg.hidden = items.length > 0;

  renderSplit(); // 🆕
}

/* 🆕 두 카트 화면 그리기 */
function renderSplit() {
  const assigned = items.filter(isAssigned);
  if (!assigned.length) {
    splitResult.hidden = true;
    return;
  }
  splitResult.hidden = false;

  let sumA = 0, sumB = 0, cntA = 0, cntB = 0;
  const rowsA = [], rowsB = [];

  for (const item of assigned) {
    const a = item.cartA;
    const b = item.qty - a;
    const name = escapeHTML(item.name);

    if (a > 0) {
      sumA += item.price * a; cntA += a;
      rowsA.push(`
        <li data-id="${item.id}">
          <div class="c-info">
            <div class="c-name">${name}</div>
            <div class="c-sub">${a}개 · ${won(item.price * a)}원</div>
          </div>
          <button type="button" class="move-btn" data-action="toB" aria-label="카트 B로 1개 이동">▶</button>
        </li>`);
    }
    if (b > 0) {
      sumB += item.price * b; cntB += b;
      rowsB.push(`
        <li data-id="${item.id}">
          <button type="button" class="move-btn" data-action="toA" aria-label="카트 A로 1개 이동">◀</button>
          <div class="c-info">
            <div class="c-name">${name}</div>
            <div class="c-sub">${b}개 · ${won(item.price * b)}원</div>
          </div>
        </li>`);
    }
  }

  $('#listA').innerHTML = rowsA.join('') || '<li class="c-sub">비어 있음</li>';
  $('#listB').innerHTML = rowsB.join('') || '<li class="c-sub">비어 있음</li>';
  $('#sumA').textContent = won(sumA);
  $('#sumB').textContent = won(sumB);
  $('#cntA').textContent = cntA;
  $('#cntB').textContent = cntB;

  const diff = Math.abs(sumA - sumB);
  $('#diffMsg').textContent = diff === 0
    ? '✅ 두 카트의 금액이 같습니다'
    : `차액 ${won(diff)}원 (${sumA > sumB ? 'A' : 'B'}가 더 많음)`;

  // 나눈 뒤에 새로 추가된 상품 안내
  const unassigned = items.filter(i => !isAssigned(i));
  const warn = $('#unassignedMsg');
  warn.hidden = unassigned.length === 0;
  warn.textContent = `⚠️ 나누기 이후 추가된 상품 ${unassigned.length}종이 있습니다. "자동으로 나누기"를 다시 눌러 주세요.`;
}

/* =========================
   4) 추가 / 수정
   ========================= */
form.addEventListener('submit', async e => {
  e.preventDefault();

  const name = nameEl.value.trim();
  const price = Math.max(0, Math.round(Number(priceEl.value)));
  const qty = Math.max(1, Math.round(Number(qtyEl.value)));
  if (!name) return;

  const editId = editIdEl.value;
  let item;

  if (editId) {
    item = items.find(i => i.id === editId);
    Object.assign(item, { name, price, qty, updatedAt: Date.now() });
    clampCart(item); // 🆕
  } else {
    item = {
      id: makeId(),
      barcode: null,
      name, price, qty,
      cartA: null,             // 🆕 아직 나누지 않음
      checkedOnReceipt: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    items.push(item);
  }

  await db.put(item);
  resetForm();
  render();
  nameEl.focus();
});

function resetForm() {
  form.reset();
  editIdEl.value = '';
  qtyEl.value = 1;
  submitBtn.textContent = '추가';
  cancelEditBtn.hidden = true;
}

cancelEditBtn.addEventListener('click', resetForm);

/* =========================
   5) 목록 버튼 처리
   ========================= */
listEl.addEventListener('click', async e => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;

  const id = btn.closest('.item').dataset.id;
  const item = items.find(i => i.id === id);
  if (!item) return;

  switch (btn.dataset.action) {
    case 'inc':
      item.qty++;          // 늘어난 1개는 자동으로 카트 B에 들어감
      await db.put(item);
      break;

    case 'dec':
      if (item.qty > 1) {
        item.qty--;
        clampCart(item);   // 🆕
        await db.put(item);
      } else if (confirm(`'${item.name}'을(를) 삭제할까요?`)) {
        await db.remove(id);
        items = items.filter(i => i.id !== id);
      }
      break;

    case 'edit':
      editIdEl.value = item.id;
      nameEl.value = item.name;
      priceEl.value = item.price;
      qtyEl.value = item.qty;
      submitBtn.textContent = '수정 완료';
      cancelEditBtn.hidden = false;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      nameEl.focus();
      return;

    case 'delete':
      if (!confirm(`'${item.name}'을(를) 삭제할까요?`)) return;
      await db.remove(id);
      items = items.filter(i => i.id !== id);
      break;
  }
  render();
});

$('#clearBtn').addEventListener('click', async () => {
  if (!items.length) return;
  if (!confirm('목록을 모두 삭제할까요?')) return;
  await db.clear();
  items = [];
  splitMsg.textContent = '';
  resetForm();
  render();
});

/* =========================
   🆕 6) 카트 나누기
   ========================= */

// 옵션 기억
keepTogetherEl.checked = localStorage.getItem('keepTogether') === '1';
keepTogetherEl.addEventListener('change', () => {
  localStorage.setItem('keepTogether', keepTogetherEl.checked ? '1' : '0');
});

$('#splitBtn').addEventListener('click', () => {
  if (!items.length) {
    splitMsg.textContent = '먼저 상품을 추가해 주세요.';
    return;
  }

  const keep = keepTogetherEl.checked;
  splitMsg.textContent = '계산 중…';

  // 화면에 "계산 중…"이 먼저 표시되도록 잠깐 양보
  setTimeout(async () => {
    const t0 = performance.now();

    // 분배 단위 만들기
    const units = [];
    items.forEach((item, idx) => {
      if (keep) {
        units.push({ idx, w: item.price * item.qty });
      } else {
        for (let k = 0; k < item.qty; k++) units.push({ idx, w: item.price });
      }
    });

    const { inA, exact } = partitionItems(units.map(u => u.w));

    // 결과 반영
    items.forEach(item => { item.cartA = 0; });
    units.forEach((u, k) => {
      if (inA[k]) items[u.idx].cartA += keep ? items[u.idx].qty : 1;
    });

    await db.putAll(items);

    const ms = Math.round(performance.now() - t0);
    splitMsg.textContent = exact
      ? `✅ 최적 분배 완료 (${ms}ms)`
      : `✅ 근사 분배 완료 — 상품이 매우 많아 빠른 방식을 사용했습니다 (${ms}ms)`;
    render();
  }, 30);
});

$('#resetSplitBtn').addEventListener('click', async () => {
  if (!items.some(isAssigned)) return;
  items.forEach(item => { item.cartA = null; });
  await db.putAll(items);
  splitMsg.textContent = '나누기를 해제했습니다.';
  render();
});

// 수동 이동 (1개씩)
splitResult.addEventListener('click', async e => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;

  const id = btn.closest('li').dataset.id;
  const item = items.find(i => i.id === id);
  if (!item || !isAssigned(item)) return;

  const keep = keepTogetherEl.checked;
  const step = keep ? item.qty : 1; // 묶음 모드에서는 상품 전체를 이동

  if (btn.dataset.action === 'toB') item.cartA -= step;
  if (btn.dataset.action === 'toA') item.cartA += step;
  clampCart(item);

  await db.put(item);
  render();
});

/* =========================
   7) 온라인/오프라인 표시
   ========================= */
function updateNetStatus() {
  const el = $('#netStatus');
  const online = navigator.onLine;
  el.textContent = online ? '온라인' : '오프라인';
  el.classList.toggle('offline', !online);
}
window.addEventListener('online', updateNetStatus);
window.addEventListener('offline', updateNetStatus);

/* =========================
   8) Service Worker 등록
   ========================= */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .catch(err => console.error('SW 등록 실패:', err));
  });
}

navigator.storage?.persist?.();

/* =========================
   9) 시작
   ========================= */
(async function init() {
  updateNetStatus();
  try {
    items = await db.getAll();
    // 🆕 이전 버전 데이터에는 cartA 필드가 없으므로 기본값 지정
    items.forEach(i => { if (i.cartA === undefined) i.cartA = null; });
  } catch (err) {
    alert('데이터를 불러오지 못했습니다: ' + err.message);
  }
  render();
})();
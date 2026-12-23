/*
 * app.js — 무료 견적서 생성기 & 부가세·3.3% 원천징수 계산기 (DOM 바인딩)
 * 계산 로직은 calc-core.js(InvoiceCalc)에 있고, 이 파일은 화면·저장·인쇄만 담당한다.
 * 모든 동작은 브라우저 로컬에서만 이뤄진다 (네트워크 요청 없음).
 */
(function () {
  'use strict';

  var C = window.InvoiceCalc;
  if (!C) return;

  var STORAGE_KEY = 'invoice-vat-calc:draft:v1';
  var $ = function (id) { return document.getElementById(id); };

  /* ============================================================
   * 공통 유틸
   * ============================================================ */

  function digitsOnly(str, maxLen) {
    var d = String(str === null || str === undefined ? '' : str).replace(/[^0-9]/g, '');
    d = d.replace(/^0+(?=\d)/, '');
    if (maxLen && d.length > maxLen) d = d.slice(0, maxLen);
    return d;
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var toastTimer = null;
  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function copyText(text) {
    function legacyCopy(t) {
      try {
        var ta = document.createElement('textarea');
        ta.value = t;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, t.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch (e) {
        return false;
      }
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  /* ============================================================
   * 탭 전환
   * ============================================================ */

  var tabButtons = Array.prototype.slice.call(document.querySelectorAll('.tab[data-tab]'));
  var panelCalc = $('panel-calc');
  var panelQuote = $('panel-quote');

  function activateTab(name, skipScroll) {
    var target = name === 'quote' ? 'quote' : 'calc';
    tabButtons.forEach(function (btn) {
      var on = btn.getAttribute('data-tab') === target;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    });
    panelCalc.hidden = target !== 'calc';
    panelQuote.hidden = target !== 'quote';
    if (!skipScroll) {
      var anchor = $('calc');
      if (anchor && anchor.scrollIntoView) anchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  tabButtons.forEach(function (btn) {
    btn.addEventListener('click', function () { activateTab(btn.getAttribute('data-tab')); });
    btn.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      var i = tabButtons.indexOf(btn);
      var next = tabButtons[(i + (e.key === 'ArrowRight' ? 1 : tabButtons.length - 1)) % tabButtons.length];
      activateTab(next.getAttribute('data-tab'), true);
      next.focus();
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-goto]'), function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      activateTab(link.getAttribute('data-goto'));
    });
  });

  /* ============================================================
   * 탭 1 — 부가세 · 3.3% 계산기
   * ============================================================ */

  var calc = { mode: 'supply', dir: 'gross', raw: '' };

  var CALC_META = {
    supply: { label: '공급가액 (부가세 별도)', placeholder: '예: 1,000,000', hint: '공급가액의 10%를 부가세로 더해 합계를 계산합니다.' },
    inverse: { label: '합계 금액 (부가세 포함)', placeholder: '예: 1,100,000', hint: '합계 ÷ 1.1로 공급가액을 구하고, 나머지를 부가세로 표시합니다.' },
    gross: { label: '세전 금액 (지급액)', placeholder: '예: 3,000,000', hint: '세전 금액에서 소득세 3%와 지방소득세 0.3%를 뺀 실수령액을 계산합니다.' },
    net: { label: '받고 싶은 실수령액', placeholder: '예: 2,901,000', hint: '실수령액을 기준으로 세전 금액을 역산합니다(원 단위 반올림).' }
  };

  var calcInput = $('calc-input');
  var calcInputArea = $('calc-input-area');
  var calcInputLabel = $('calc-input-label');
  var calcInputHint = $('calc-input-hint');
  var calcResult = $('calc-result');
  var calcMemo = $('calc-memo');
  var calcActions = $('calc-actions');
  var calcDirBox = $('calc-withholding-dir');
  var copyBtn = $('copy-btn');
  var copyStatus = $('copy-status');
  var modeButtons = Array.prototype.slice.call(document.querySelectorAll('#calc-mode .seg-btn'));
  var dirButtons = Array.prototype.slice.call(document.querySelectorAll('#calc-withholding-dir .subseg-btn'));

  var lastCopyText = '';
  var copyTimer = null;

  function calcKey() {
    return calc.mode === 'withholding' ? calc.dir : calc.mode;
  }

  function applyCalcMeta() {
    var memoOn = calc.mode === 'memo';
    calcInputArea.hidden = memoOn;
    calcActions.hidden = memoOn;
    calcMemo.hidden = !memoOn;
    if (!memoOn) {
      var meta = CALC_META[calcKey()];
      calcInputLabel.textContent = meta.label;
      calcInput.placeholder = meta.placeholder;
      calcInputHint.textContent = meta.hint;
    }
    calcDirBox.hidden = calc.mode !== 'withholding';
    var formatted = calc.raw === '' ? '' : C.formatNumber(Number(calc.raw));
    if (calcInput.value !== formatted) calcInput.value = formatted;
  }

  function resultHero(label, bigNumber) {
    return '<div class="result-hero">' +
      '<span class="result-label">' + label + '</span>' +
      '<strong class="result-big">' + C.formatNumber(bigNumber) + '<small>원</small></strong>' +
      '</div>';
  }

  function resultRow(label, value, strong) {
    return '<div class="rrow' + (strong ? ' rrow-strong' : '') + '">' +
      '<span>' + label + '</span><span>' + C.formatWon(value) + '</span></div>';
  }

  function updateCalcResult() {
    var amount = calc.raw === '' ? 0 : Number(calc.raw);
    if (calc.mode === 'memo') {
      calcResult.innerHTML = '';
      lastCopyText = '';
      return;
    }
    var html = '';
    var kind = calcKey();
    var r;
    if (kind === 'supply') {
      r = C.vatFromSupply(amount);
      html = resultHero('합계 (부가세 포함)', r.total) +
        '<div class="result-rows">' +
        resultRow('공급가액', r.supply) +
        resultRow('부가세 (10%)', r.vat) +
        resultRow('합계', r.total, true) +
        '</div>';
      lastCopyText = C.buildCopyText('supply', r);
    } else if (kind === 'inverse') {
      r = C.vatFromTotal(amount);
      html = resultHero('공급가액 (부가세 별도)', r.supply) +
        '<div class="result-rows">' +
        resultRow('합계 (입력)', r.total) +
        resultRow('부가세 (10%)', r.vat) +
        resultRow('공급가액', r.supply, true) +
        '</div>';
      lastCopyText = C.buildCopyText('inverse', r);
    } else if (kind === 'gross') {
      r = C.withholdingFromGross(amount);
      html = resultHero('실수령액', r.net) +
        '<div class="result-rows">' +
        resultRow('세전 금액', r.gross) +
        resultRow('소득세 (3%)', r.incomeTax) +
        resultRow('지방소득세 (0.3%)', r.localTax) +
        resultRow('원천징수 합계', r.withholding, true) +
        '</div>' +
        '<p class="result-note">세전 <b>' + C.formatWon(r.gross) + '</b>에서 원천징수 <b>' + C.formatWon(r.withholding) + '</b>을 뺀 금액입니다.</p>';
      lastCopyText = C.buildCopyText('gross', r);
    } else {
      r = C.grossFromNet(amount);
      html = resultHero('세전 금액 (지급액)', r.gross) +
        '<div class="result-rows">' +
        resultRow('소득세 (3%)', r.incomeTax) +
        resultRow('지방소득세 (0.3%)', r.localTax) +
        resultRow('원천징수 합계', r.withholding) +
        resultRow('실수령액 (계산)', r.net, true) +
        '</div>' +
        (r.exact
          ? '<p class="result-note">실수령 <b>' + C.formatWon(r.target) + '</b>을 받으려면 세전 금액 <b>' + C.formatWon(r.gross) + '</b>이 필요합니다.</p>'
          : '<p class="result-note">반올림 때문에 목표 실수령액과 <b>' + C.formatWon(Math.abs(r.net - r.target)) + '</b> 차이가 날 수 있습니다.</p>');
      lastCopyText = C.buildCopyText('net', r);
    }
    calcResult.innerHTML = html;
  }

  calcInput.addEventListener('input', function () {
    var d = digitsOnly(calcInput.value, 13);
    calc.raw = d;
    var formatted = d === '' ? '' : C.formatNumber(Number(d));
    if (calcInput.value !== formatted) calcInput.value = formatted;
    updateCalcResult();
  });

  Array.prototype.forEach.call(document.querySelectorAll('#quick-row .chip'), function (chip) {
    chip.addEventListener('click', function () {
      var v = chip.getAttribute('data-amount');
      calc.raw = v === '0' ? '' : digitsOnly(v, 13);
      calcInput.value = calc.raw === '' ? '' : C.formatNumber(Number(calc.raw));
      updateCalcResult();
      calcInput.focus();
    });
  });

  modeButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      calc.mode = btn.getAttribute('data-mode');
      modeButtons.forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      applyCalcMeta();
      updateCalcResult();
      copyStatus.textContent = '';
    });
  });

  dirButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      calc.dir = btn.getAttribute('data-dir');
      dirButtons.forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      applyCalcMeta();
      updateCalcResult();
      copyStatus.textContent = '';
    });
  });

  copyBtn.addEventListener('click', function () {
    if (!lastCopyText) return;
    copyText(lastCopyText).then(function (ok) {
      copyStatus.textContent = ok ? '복사했어요 ✓' : '복사 실패 — 결과를 길게 눌러 직접 복사해 주세요';
      if (ok) showToast('계산 결과를 복사했어요');
      clearTimeout(copyTimer);
      copyTimer = setTimeout(function () { copyStatus.textContent = ''; }, 2400);
    });
  });

  $('calc-reset-btn').addEventListener('click', function () {
    calc.raw = '';
    calcInput.value = '';
    updateCalcResult();
    copyStatus.textContent = '';
    calcInput.focus();
  });

  /* ============================================================
   * 탭 2 — 견적서 생성기
   * ============================================================ */

  var state = null;
  var loadedFromStorage = false;

  function defaultQuote() {
    var today = C.todayIso(new Date());
    return {
      number: C.makeQuoteNumber(today),
      date: today,
      validDays: 14,
      vatMode: 'exclusive',
      supplier: { name: '', biz: '', ceo: '', contact: '', addr: '' },
      client: { name: '', manager: '', contact: '', addr: '' },
      items: [{ name: '', qty: '1', unitPrice: '' }],
      notes: ''
    };
  }

  function str(v, max) {
    return (typeof v === 'string' ? v : (typeof v === 'number' ? String(v) : '')).slice(0, max);
  }

  function sanitizeQuote(obj) {
    var out = defaultQuote();
    if (!obj || typeof obj !== 'object') return out;
    if (typeof obj.number === 'string' && obj.number.trim()) out.number = obj.number.slice(0, 30);
    if (C.isValidIsoDate(obj.date)) out.date = obj.date;
    var vd = parseInt(obj.validDays, 10);
    if (vd >= 1 && vd <= 365) out.validDays = vd;
    out.vatMode = C.normalizeVatMode(obj.vatMode);
    if (obj.supplier && typeof obj.supplier === 'object') {
      out.supplier = {
        name: str(obj.supplier.name, 60),
        biz: str(obj.supplier.biz, 20),
        ceo: str(obj.supplier.ceo, 40),
        contact: str(obj.supplier.contact, 80),
        addr: str(obj.supplier.addr, 120)
      };
    }
    if (obj.client && typeof obj.client === 'object') {
      out.client = {
        name: str(obj.client.name, 60),
        manager: str(obj.client.manager, 40),
        contact: str(obj.client.contact, 80),
        addr: str(obj.client.addr, 120)
      };
    }
    if (Array.isArray(obj.items) && obj.items.length > 0) {
      out.items = obj.items.slice(0, 100).map(function (it) {
        it = it && typeof it === 'object' ? it : {};
        var qty = typeof it.qty === 'string' || typeof it.qty === 'number' ? String(it.qty) : '1';
        qty = qty.replace(/[^0-9.]/g, '').slice(0, 10);
        return {
          name: str(it.name, 80),
          qty: qty === '' ? '1' : qty,
          unitPrice: digitsOnly(it.unitPrice, 13)
        };
      });
      if (out.items.length === 0) out.items = [{ name: '', qty: '1', unitPrice: '' }];
    }
    out.notes = str(obj.notes, 500);
    return out;
  }

  function loadQuote() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) { /* 저장소 접근 불가 */ }
    return null;
  }

  var saveTimer = null;
  var autosaveEl = $('autosave-status');

  function saveDraft() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      var d = new Date();
      var hh = ('0' + d.getHours()).slice(-2);
      var mm = ('0' + d.getMinutes()).slice(-2);
      autosaveEl.textContent = '임시저장됨 · ' + hh + ':' + mm;
    } catch (e) {
      autosaveEl.textContent = '저장 불가 (브라우저 저장소 꺼짐)';
    }
  }

  function scheduleSave() {
    autosaveEl.textContent = '저장 중…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDraft, 180);
  }

  function onQuoteEdited() {
    updatePreview();
    scheduleSave();
  }

  /* ---------- 폼 → 상태 바인딩 ---------- */

  var TEXT_BINDINGS = [
    ['q-number', function () { return state.number; }, function (v) { state.number = v.slice(0, 30); }],
    ['q-s-name', function () { return state.supplier.name; }, function (v) { state.supplier.name = v.slice(0, 60); }],
    ['q-s-biz', function () { return state.supplier.biz; }, function (v) { state.supplier.biz = v.slice(0, 20); }],
    ['q-s-ceo', function () { return state.supplier.ceo; }, function (v) { state.supplier.ceo = v.slice(0, 40); }],
    ['q-s-contact', function () { return state.supplier.contact; }, function (v) { state.supplier.contact = v.slice(0, 80); }],
    ['q-s-addr', function () { return state.supplier.addr; }, function (v) { state.supplier.addr = v.slice(0, 120); }],
    ['q-c-name', function () { return state.client.name; }, function (v) { state.client.name = v.slice(0, 60); }],
    ['q-c-manager', function () { return state.client.manager; }, function (v) { state.client.manager = v.slice(0, 40); }],
    ['q-c-contact', function () { return state.client.contact; }, function (v) { state.client.contact = v.slice(0, 80); }],
    ['q-c-addr', function () { return state.client.addr; }, function (v) { state.client.addr = v.slice(0, 120); }],
    ['q-notes', function () { return state.notes; }, function (v) { state.notes = v.slice(0, 500); }]
  ];

  TEXT_BINDINGS.forEach(function (b) {
    var el = $(b[0]);
    el.addEventListener('input', function () {
      b[2](el.value);
      onQuoteEdited();
    });
  });

  $('q-date').addEventListener('input', function (e) {
    var v = e.target.value;
    state.date = C.isValidIsoDate(v) ? v : '';
    onQuoteEdited();
  });

  var qValid = $('q-valid');
  qValid.addEventListener('input', function () {
    var d = digitsOnly(qValid.value, 3);
    if (qValid.value !== d) qValid.value = d;
    state.validDays = d === '' ? '' : Math.min(365, Math.max(1, parseInt(d, 10)));
    onQuoteEdited();
  });
  qValid.addEventListener('blur', function () {
    if (!state.validDays) state.validDays = 14;
    qValid.value = String(state.validDays);
    onQuoteEdited();
  });

  var vatButtons = Array.prototype.slice.call(document.querySelectorAll('#q-vat-mode .seg-btn'));
  vatButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.vatMode = C.normalizeVatMode(btn.getAttribute('data-vat'));
      syncVatButtons();
      onQuoteEdited();
    });
  });

  function syncVatButtons() {
    vatButtons.forEach(function (b) {
      var on = b.getAttribute('data-vat') === state.vatMode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* ---------- 품목 행 ---------- */

  function renderItems() {
    var html = '';
    state.items.forEach(function (it, i) {
      var amount = C.lineAmount(it.qty, it.unitPrice);
      var priceDisplay = it.unitPrice === '' ? '' : C.formatNumber(Number(it.unitPrice));
      html += '<div class="item-row" data-index="' + i + '">' +
        '<input class="it-name" type="text" maxlength="80" autocomplete="off" spellcheck="false" placeholder="품목명 (예: 홈페이지 제작)" aria-label="품목 ' + (i + 1) + ' 품목명" value="' + escapeHtml(it.name) + '">' +
        '<input class="it-qty" type="text" inputmode="decimal" maxlength="10" autocomplete="off" placeholder="수량" aria-label="품목 ' + (i + 1) + ' 수량" value="' + escapeHtml(it.qty) + '">' +
        '<input class="it-price" type="text" inputmode="numeric" maxlength="17" autocomplete="off" placeholder="단가(원)" aria-label="품목 ' + (i + 1) + ' 단가" value="' + escapeHtml(priceDisplay) + '">' +
        '<span class="it-amt" aria-label="품목 ' + (i + 1) + ' 금액">' + C.formatWon(amount) + '</span>' +
        '<button type="button" class="it-del" aria-label="품목 ' + (i + 1) + ' 삭제"' + (state.items.length <= 1 ? ' disabled' : '') + '>✕</button>' +
        '</div>';
    });
    $('q-items').innerHTML = html;
  }

  function refreshRowAmount(row) {
    var i = Number(row.getAttribute('data-index'));
    var it = state.items[i];
    if (!it) return;
    var amtEl = row.querySelector('.it-amt');
    if (amtEl) amtEl.textContent = C.formatWon(C.lineAmount(it.qty, it.unitPrice));
  }

  $('q-items').addEventListener('input', function (e) {
    var target = e.target;
    var row = target.closest ? target.closest('.item-row') : null;
    if (!row) return;
    var i = Number(row.getAttribute('data-index'));
    var it = state.items[i];
    if (!it) return;
    if (target.classList.contains('it-name')) {
      it.name = target.value.slice(0, 80);
    } else if (target.classList.contains('it-qty')) {
      var q = target.value.replace(/[^0-9.]/g, '');
      // 소수점은 하나만 허용
      var firstDot = q.indexOf('.');
      if (firstDot !== -1) q = q.slice(0, firstDot + 1) + q.slice(firstDot + 1).replace(/\./g, '');
      q = q.slice(0, 10);
      if (target.value !== q) target.value = q;
      it.qty = q;
    } else if (target.classList.contains('it-price')) {
      var d = digitsOnly(target.value, 13);
      it.unitPrice = d;
      var formatted = d === '' ? '' : C.formatNumber(Number(d));
      if (target.value !== formatted) target.value = formatted;
    } else {
      return;
    }
    refreshRowAmount(row);
    onQuoteEdited();
  });

  $('q-items').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.it-del') : null;
    if (!btn) return;
    var row = btn.closest('.item-row');
    var i = Number(row.getAttribute('data-index'));
    if (state.items.length <= 1) return;
    state.items.splice(i, 1);
    renderItems();
    onQuoteEdited();
  });

  $('q-add-item').addEventListener('click', function () {
    if (state.items.length >= 100) {
      showToast('품목은 최대 100개까지 추가할 수 있어요');
      return;
    }
    state.items.push({ name: '', qty: '1', unitPrice: '' });
    renderItems();
    var rows = $('q-items').querySelectorAll('.item-row');
    var last = rows[rows.length - 1];
    if (last) {
      var input = last.querySelector('.it-name');
      if (input) input.focus();
      if (last.scrollIntoView) last.scrollIntoView({ block: 'nearest' });
    }
    onQuoteEdited();
  });

  /* ---------- 미리보기(견적서) 렌더링 ---------- */

  function setLine(el, text) {
    if (text) {
      el.textContent = text;
      el.classList.remove('is-empty');
      el.hidden = false;
    } else {
      el.textContent = '';
      el.hidden = true;
    }
  }

  function setName(el, text, placeholder) {
    if (text) {
      el.textContent = text;
      el.classList.remove('is-empty');
    } else {
      el.textContent = placeholder;
      el.classList.add('is-empty');
    }
    el.hidden = false;
  }

  function updatePreview() {
    var s = state;
    var dateOk = C.isValidIsoDate(s.date);
    var days = parseInt(s.validDays, 10);
    if (!(days >= 1)) days = 0;

    setName($('qs-number'), s.number.trim(), '견적번호');
    setName($('qs-date'), dateOk ? C.formatDateKo(s.date) : '', '견적일');
    var validText = '';
    if (dateOk && days > 0) validText = C.formatDateKo(C.addDays(s.date, days)) + '까지 (' + days + '일)';
    else if (days > 0) validText = days + '일';
    setName($('qs-valid'), validText, '유효기간');

    setName($('qs-supplier-name'), s.supplier.name.trim(), '상호 · 이름');
    setLine($('qs-supplier-biz'), s.supplier.biz.trim() ? '사업자등록번호 ' + s.supplier.biz.trim() : '');
    setLine($('qs-supplier-ceo'), s.supplier.ceo.trim() ? '대표자 ' + s.supplier.ceo.trim() : '');
    setLine($('qs-supplier-contact'), s.supplier.contact.trim());
    setLine($('qs-supplier-addr'), s.supplier.addr.trim());

    setName($('qs-client-name'), s.client.name.trim(), '상호 · 이름');
    setLine($('qs-client-manager'), s.client.manager.trim() ? '담당 ' + s.client.manager.trim() : '');
    setLine($('qs-client-contact'), s.client.contact.trim());
    setLine($('qs-client-addr'), s.client.addr.trim());

    var q = C.calcQuote(s.items, s.vatMode);
    var rowsHtml = '';
    var n = 0;
    q.lines.forEach(function (line) {
      var blank = !line.name.trim() && line.amount === 0;
      if (!blank) n += 1;
      rowsHtml += '<tr' + (blank ? ' class="is-blank"' : '') + '>' +
        '<td class="col-no">' + (blank ? '–' : n) + '</td>' +
        '<td class="col-name' + (line.name.trim() ? '' : ' is-empty') + '">' + escapeHtml(line.name.trim() || '품목명') + '</td>' +
        '<td class="col-qty">' + C.formatQty(line.qty) + '</td>' +
        '<td class="col-price">' + C.formatNumber(line.unitPrice) + '</td>' +
        '<td class="col-amt">' + C.formatWon(line.amount) + '</td>' +
        '</tr>';
    });
    $('qs-items').innerHTML = rowsHtml;

    $('qs-supply').textContent = C.formatWon(q.supply);
    $('qs-vat').textContent = C.formatWon(q.vat);
    $('qs-total').textContent = C.formatWon(q.total);
    $('qs-vat-row').hidden = q.vatMode === 'none';

    var notesEl = $('qs-notes');
    if (s.notes.trim()) {
      notesEl.textContent = s.notes.trim();
      notesEl.classList.remove('is-empty');
    } else {
      notesEl.textContent = '입금 계좌·납기 등을 입력하면 여기에 표시됩니다.';
      notesEl.classList.add('is-empty');
    }

    var foot = '';
    if (days > 0) {
      foot = dateOk
        ? '본 견적서의 유효기간은 견적일로부터 ' + days + '일(' + C.formatDateKo(C.addDays(s.date, days)) + '까지)입니다.'
        : '본 견적서의 유효기간은 견적일로부터 ' + days + '일입니다.';
    }
    $('qs-footnote').textContent = foot;
    $('qs-footnote').hidden = !foot;
  }

  /* ---------- 폼 전체 렌더(초기화·불러오기) ---------- */

  function renderForm() {
    TEXT_BINDINGS.forEach(function (b) {
      $(b[0]).value = b[1]();
    });
    $('q-date').value = state.date || '';
    qValid.value = state.validDays === '' ? '' : String(state.validDays);
    syncVatButtons();
    renderItems();
    var sup = state.supplier;
    $('q-s-more').open = !!(sup.biz || sup.ceo || sup.contact || sup.addr);
  }

  $('q-print-btn').addEventListener('click', function () {
    updatePreview();
    window.print();
  });

  $('q-reset-btn').addEventListener('click', function () {
    if (!window.confirm('작성 중인 견적서와 브라우저에 임시저장된 내용을 모두 지우고 처음 상태로 되돌릴까요?')) return;
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    state = defaultQuote();
    renderForm();
    updatePreview();
    autosaveEl.textContent = '초기화됨';
    showToast('견적서를 초기화했어요');
  });

  /* ============================================================
   * 초기화
   * ============================================================ */

  var saved = loadQuote();
  loadedFromStorage = !!saved;
  state = sanitizeQuote(saved);
  renderForm();
  updatePreview();
  autosaveEl.textContent = loadedFromStorage ? '임시저장 불러옴' : '자동 저장 준비됨';
  applyCalcMeta();
  updateCalcResult();

  if (location.hash === '#quote') activateTab('quote', true);
  else activateTab('calc', true);

  window.addEventListener('hashchange', function () {
    if (location.hash === '#quote') activateTab('quote', true);
    else if (location.hash === '#calc') activateTab('calc', true);
  });
})();

/*
 * calc-core.js — 무료 견적서 생성기 & 부가세·3.3% 원천징수 계산기
 * 순수 계산 로직만 담은 파일. 브라우저(window.InvoiceCalc)와 Node/QuickJS(module.exports) 겸용.
 * 100% 클라이언트 사이드 · 네트워크 요청 없음.
 *
 * 계산 규칙(모두 원 단위 사사오입 반올림):
 *  - 부가세 10%: 부가세 = round(공급가액 / 10), 합계 = 공급가액 + 부가세
 *  - 부가세 역산: 공급가액 = round(합계 × 10 / 11), 부가세 = 합계 - 공급가액
 *  - 3.3% 원천징수: 소득세 = round(세전 × 3 / 100), 지방소득세 = round(소득세 / 10),
 *                원천징수 합계 = 소득세 + 지방소득세, 실수령 = 세전 - 원천징수 합계
 *  - 실수령 → 세전 역산: 세전 = round(실수령 × 1000 / 967) 후 오차 보정(정확히 일치하는 최소 세전 금액)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.InvoiceCalc = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_AMOUNT = 9999999999999; // 13자리 (약 10조 원) 상한
  var MAX_QTY = 1000000000;

  var RATES = {
    vat: 0.1,          // 부가세 10%
    incomeTax: 0.03,   // 사업소득 소득세 3%
    localTax: 0.003    // 지방소득세 0.3% (소득세의 10%)
  };

  /* ---------------- 숫자 파싱 · 포맷 ---------------- */

  function clampWon(n) {
    if (!isFinite(n) || n < 0) return 0;
    if (n > MAX_AMOUNT) return MAX_AMOUNT;
    return n;
  }

  // 금액(원) 파싱: "1,000,000원" 같은 문자열도 숫자로. 정수 원 단위로 반올림.
  function parseAmount(input) {
    if (typeof input === 'number') {
      return Math.round(clampWon(input));
    }
    if (input === null || input === undefined) return 0;
    var raw = String(input);
    if (raw.indexOf('-') !== -1) return 0;
    var s = raw.replace(/[^0-9.]/g, '');
    if (!s) return 0;
    var n = Number(s);
    if (!isFinite(n) || n < 0) return 0;
    return Math.round(clampWon(n));
  }

  // 수량 파싱: 소수 허용 (예: 1.5시간)
  function parseQty(input) {
    var n;
    if (typeof input === 'number') {
      n = input;
    } else {
      var raw = String(input === null || input === undefined ? '' : input);
      if (raw.indexOf('-') !== -1) return 0;
      var s = raw.replace(/[^0-9.]/g, '');
      if (!s) return 0;
      n = Number(s);
    }
    if (!isFinite(n) || n < 0) return 0;
    if (n > MAX_QTY) n = MAX_QTY;
    return n;
  }

  // 천 단위 콤마 포맷 (정수)
  function formatNumber(n) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    var neg = v < 0;
    var s = String(Math.round(Math.abs(v)));
    s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s;
  }

  function formatWon(n) {
    return formatNumber(n) + '원';
  }

  // 수량 표시: 정수면 그대로, 소수는 소수 둘째 자리까지(뒤 0 제거)
  function formatQty(q) {
    var v = parseQty(q);
    if (v === Math.floor(v)) return formatNumber(v);
    var s = (Math.round(v * 100) / 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  /* ---------------- 날짜 유틸 (YYYY-MM-DD, 시간대 영향 없음) ---------------- */

  function parseIsoDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    var y = Number(m[1]);
    var mo = Number(m[2]);
    var d = Number(m[3]);
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }

  function isValidIsoDate(iso) {
    return parseIsoDate(iso) !== null;
  }

  function addDays(iso, days) {
    var dt = parseIsoDate(iso);
    if (!dt) return '';
    var n = Math.round(Number(days));
    if (!isFinite(n)) n = 0;
    var r = new Date(dt.getTime() + n * 86400000);
    return r.toISOString().slice(0, 10);
  }

  function formatDateKo(iso) {
    var dt = parseIsoDate(iso);
    if (!dt) return '';
    return dt.getUTCFullYear() + '년 ' + (dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일';
  }

  // 오늘 날짜를 사용자 시간대 기준 YYYY-MM-DD로 반환
  function todayIso(dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  function makeQuoteNumber(iso, rand) {
    var base = String(iso || '').replace(/[^0-9]/g, '');
    if (base.length !== 8) base = '00000000';
    var r = typeof rand === 'number' ? rand : Math.random();
    r = r - Math.floor(r);
    var suffix = String(Math.floor(r * 9000) + 1000);
    return 'Q-' + base + '-' + suffix;
  }

  /* ---------------- 부가세 (VAT 10%) ---------------- */

  // 공급가액 → 부가세·합계 (VAT 별도)
  function vatFromSupply(supplyInput) {
    var supply = parseAmount(supplyInput);
    var vat = Math.round(supply / 10);
    return { supply: supply, vat: vat, total: supply + vat };
  }

  // 합계(VAT 포함) → 공급가액·부가세 역산
  function vatFromTotal(totalInput) {
    var total = parseAmount(totalInput);
    var supply = Math.round((total * 10) / 11);
    return { total: total, supply: supply, vat: total - supply };
  }

  /* ---------------- 3.3% 원천징수 ---------------- */

  // 세전(지급액) → 원천징수·실수령
  function withholdingFromGross(grossInput) {
    var gross = parseAmount(grossInput);
    var incomeTax = Math.round((gross * 3) / 100);
    var localTax = Math.round(incomeTax / 10);
    var withholding = incomeTax + localTax;
    return {
      gross: gross,
      incomeTax: incomeTax,
      localTax: localTax,
      withholding: withholding,
      net: gross - withholding
    };
  }

  // 실수령액 → 세전 역산 (정확히 일치하는 가장 작은 세전 금액)
  function grossFromNet(netInput) {
    var target = parseAmount(netInput);
    if (target === 0) {
      return { gross: 0, incomeTax: 0, localTax: 0, withholding: 0, net: 0, target: 0, exact: true };
    }
    var gross = Math.round((target * 1000) / 967);
    for (var i = 0; i < 6; i++) {
      var cur = withholdingFromGross(gross);
      if (cur.net === target) break;
      gross = gross + (target - cur.net);
      if (gross < 0) gross = 0;
    }
    while (gross > 0 && withholdingFromGross(gross - 1).net === target) {
      gross -= 1;
    }
    var r = withholdingFromGross(gross);
    r.target = target;
    r.exact = r.net === target;
    return r;
  }

  /* ---------------- 견적서 품목 계산 ---------------- */

  // 품목 한 줄 금액 = round(수량 × 단가)
  function lineAmount(qty, unitPrice) {
    return Math.round(parseQty(qty) * parseAmount(unitPrice));
  }

  // vatMode: 'exclusive' (부가세 별도 10% 추가) | 'inclusive' (단가에 부가세 포함) | 'none' (면세·없음)
  function normalizeVatMode(vatMode) {
    if (vatMode === 'inclusive' || vatMode === 'none') return vatMode;
    return 'exclusive';
  }

  function calcQuote(items, vatMode) {
    var mode = normalizeVatMode(vatMode);
    var list = Array.isArray(items) ? items : [];
    var lines = [];
    var sum = 0;
    for (var i = 0; i < list.length; i++) {
      var it = list[i] || {};
      var qty = parseQty(it.qty);
      var price = parseAmount(it.unitPrice);
      var amount = Math.round(qty * price);
      lines.push({
        name: it.name === null || it.name === undefined ? '' : String(it.name),
        qty: qty,
        unitPrice: price,
        amount: amount
      });
      sum += amount;
    }
    var supply;
    var vat;
    var total;
    if (mode === 'inclusive') {
      total = sum;
      supply = Math.round((total * 10) / 11);
      vat = total - supply;
    } else if (mode === 'none') {
      supply = sum;
      vat = 0;
      total = sum;
    } else {
      supply = sum;
      vat = Math.round(supply / 10);
      total = supply + vat;
    }
    return { lines: lines, supply: supply, vat: vat, total: total, vatMode: mode };
  }

  /* ---------------- 클립보드용 텍스트 ---------------- */

  function buildCopyText(kind, r) {
    r = r || {};
    if (kind === 'supply') {
      return '[부가세 계산] 공급가액 ' + formatWon(r.supply) + ' / 부가세 ' + formatWon(r.vat) + ' / 합계 ' + formatWon(r.total);
    }
    if (kind === 'inverse') {
      return '[부가세 역산] 합계 ' + formatWon(r.total) + ' / 공급가액 ' + formatWon(r.supply) + ' / 부가세 ' + formatWon(r.vat);
    }
    if (kind === 'gross') {
      return '[3.3% 원천징수] 세전 ' + formatWon(r.gross) + ' / 소득세 ' + formatWon(r.incomeTax) + ' / 지방소득세 ' + formatWon(r.localTax) + ' / 원천징수 ' + formatWon(r.withholding) + ' / 실수령 ' + formatWon(r.net);
    }
    if (kind === 'net') {
      var target = r.target === undefined ? r.net : r.target;
      return '[3.3% 역산] 실수령 ' + formatWon(target) + ' → 세전 ' + formatWon(r.gross) + ' / 원천징수 ' + formatWon(r.withholding) + ' / 계산 실수령 ' + formatWon(r.net) + (r.exact === false ? ' (반올림 ±1원 차이)' : '');
    }
    return '';
  }

  return {
    RATES: RATES,
    MAX_AMOUNT: MAX_AMOUNT,
    parseAmount: parseAmount,
    parseQty: parseQty,
    formatNumber: formatNumber,
    formatWon: formatWon,
    formatQty: formatQty,
    parseIsoDate: parseIsoDate,
    isValidIsoDate: isValidIsoDate,
    addDays: addDays,
    formatDateKo: formatDateKo,
    todayIso: todayIso,
    makeQuoteNumber: makeQuoteNumber,
    vatFromSupply: vatFromSupply,
    vatFromTotal: vatFromTotal,
    withholdingFromGross: withholdingFromGross,
    grossFromNet: grossFromNet,
    lineAmount: lineAmount,
    normalizeVatMode: normalizeVatMode,
    calcQuote: calcQuote,
    buildCopyText: buildCopyText
  };
});

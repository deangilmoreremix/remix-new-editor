// The ROI estimate, one formula for the report card (browser), the Excel export and the tests. It is an illustration of what a better conversion
// rate could be worth, from numbers the person types in; nothing in it is measured from the audited site.
(function (root) {
  'use strict';
  var num = function (v, min, max, d) { var n = Number(v); return isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
  var DEFAULTS = { visitors: 1000, conversionPct: 2, liftPct: 20, closePct: 25, saleValue: 500 };

  /** inputs: visitors a month, conversionPct (visitors who enquire), liftPct (relative improvement), closePct (enquiries that become customers), saleValue. */
  function roi(input) {
    var i = input || {};
    var visitors = num(i.visitors, 0, 100000000, DEFAULTS.visitors);
    var conversionPct = num(i.conversionPct, 0, 100, DEFAULTS.conversionPct);
    var liftPct = num(i.liftPct, 0, 500, DEFAULTS.liftPct);
    var closePct = num(i.closePct, 0, 100, DEFAULTS.closePct);
    var saleValue = num(i.saleValue, 0, 100000000, DEFAULTS.saleValue);
    var leadsNow = visitors * conversionPct / 100;
    var leadsAfter = Math.min(visitors, leadsNow * (1 + liftPct / 100));
    var extraLeads = leadsAfter - leadsNow;
    var extraCustomers = extraLeads * closePct / 100;
    var monthly = extraCustomers * saleValue;
    return { visitors: visitors, conversionPct: conversionPct, liftPct: liftPct, closePct: closePct, saleValue: saleValue, leadsNow: leadsNow, leadsAfter: leadsAfter, extraLeads: extraLeads, extraCustomers: extraCustomers, monthly: monthly, yearly: monthly * 12 };
  }
  root.PhantomRoi = { roi: roi, DEFAULTS: DEFAULTS };
})(typeof globalThis !== 'undefined' ? globalThis : this);

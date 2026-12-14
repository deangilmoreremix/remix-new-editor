// SmartSalesPracticeLibrary.js — SmartSales AI industry practice library.
//
// Contract (kept stable so SmartSalesPage.js and the content modules can be built independently):
//   export function SmartSalesPracticeLibrary({ onPractice } = {}) -> HTMLElement
//     `onPractice({ industryId, objectionId, difficulty })` is called when the learner starts a scenario.
// Data lives in src/data/smartsales/industries.js (INDUSTRIES, OBJECTIONS).
export function SmartSalesPracticeLibrary({ onPractice = null } = {}) {
  const root = document.createElement('div');
  root.className = 'smartsales-practice-library';
  root.dataset.smartsalesPracticeLibrary = '';
  root.innerHTML = '<p>Loading the practice library…</p>';
  return root;
}

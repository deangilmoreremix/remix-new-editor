// SmartSalesAcademy.js — SmartSales AI sales training academy.
//
// Contract (kept stable so SmartSalesPage.js and the content modules can be built independently):
//   export function SmartSalesAcademy({ onPractice } = {}) -> HTMLElement
//     `onPractice({ lessonId, track })` is called when the learner asks to practise the lesson's scenario.
//   export const SMARTSALES_TRACKS = ['beginner', 'intermediate', 'advanced']
// The lesson content lives in src/data/smartsales/lessons.js (LESSONS).
export const SMARTSALES_TRACKS = ['beginner', 'intermediate', 'advanced'];

export function SmartSalesAcademy({ onPractice = null } = {}) {
  const root = document.createElement('div');
  root.className = 'smartsales-academy';
  root.dataset.smartsalesAcademy = '';
  root.innerHTML = '<p>Loading the academy…</p>';
  return root;
}

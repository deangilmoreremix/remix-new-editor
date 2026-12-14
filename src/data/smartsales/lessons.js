// src/data/smartsales/lessons.js — the SmartSales AI sales training academy, 22 modules.
//
// One entry per module. Every field is required; the academy UI and its test both reject an incomplete module
// (no empty lessons, no placeholder text, no "coming soon"):
//
//   id            stable slug, `l01`..`l22`
//   number        1..22
//   title         module title
//   track         'beginner' | 'intermediate' | 'advanced'
//   objective     what the learner can do after the module (one sentence)
//   lesson        the complete written lesson (several paragraphs)
//   example       a concrete, realistic example
//   script        a recommended script the learner can say out loud
//   mistakes      list of common mistakes
//   exercise      an interactive exercise the learner does in the UI
//   practice      { industry, objection, difficulty } — the AI practice scenario to run after the lesson
//   evaluation    criteria the AI coach grades the practice call on
//   knowledgeCheck { question, options: [3..5], answer: <one of options>, explanation }
//   next          id of the suggested next lesson (or null for the last of a track)
export const LESSONS = [];

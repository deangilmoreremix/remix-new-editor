// src/lib/outreach/vision/models.js
//
// The MediaPipe models the Video Outreach studio can use on the user's own device (MediaPipe Tasks Vision, Apache-2.0
// code). None of them is stored in this repository: each is downloaded once from Google's public MediaPipe model
// bucket, checked against its exact published size, and kept in the browser's Cache Storage (the same cache the face
// model of the image editor uses). Nothing is uploaded and nothing here costs credits.
//
// `licence` says what was actually checked, not what is assumed:
//   - face, pose: the published model card states Apache-2.0.
//   - gesture: the model card could not be opened from where this was built, so it is NOT verified. The file comes from
//     Google's own bucket, is not copied into this repository, and is fetched only after the person agrees.
//
// Hand tracking has no model of its own here: the Gesture Recognizer returns the same 21 hand points next to its gesture
// label, so one 8 MB download serves both and a second, separate hand file is not needed.

const BUCKET = 'https://storage.googleapis.com/mediapipe-models';

/** @typedef {{ key:string, label:string, url:string, bytes:number, mb:number, licence:'verified'|'unverified', licenceNote:string, task:string }} VisionModel */

/** @type {Record<'face'|'gesture'|'pose', VisionModel>} */
export const VISION_MODELS = {
  face: {
    key: 'face',
    label: 'face model',
    task: 'Face Landmarker',
    url: `${BUCKET}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
    bytes: 3_758_596,
    mb: 4,
    licence: 'verified',
    licenceNote: 'Apache-2.0 (the published Face Mesh V2 and BlazeFace model cards).',
  },
  gesture: {
    key: 'gesture',
    label: 'gesture model',
    task: 'Gesture Recognizer (also gives the 21 hand points, so it serves hand tracking too)',
    url: `${BUCKET}/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task`,
    bytes: 8_373_440,
    mb: 8,
    licence: 'unverified',
    licenceNote: 'From Google\'s MediaPipe model bucket. Its model card could not be opened when this was built, so its licence is not verified here.',
  },
  pose: {
    key: 'pose',
    label: 'body model',
    task: 'Pose Landmarker (lite)',
    url: `${BUCKET}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`,
    bytes: 5_777_746,
    mb: 6,
    licence: 'verified',
    licenceNote: 'Apache-2.0 (the published BlazePose GHUM 3D model card).',
  },
};

export const modelList = (keys) => (keys || []).map((k) => VISION_MODELS[k]).filter(Boolean);

/** Total download for a set of models, in MB, for the "download once" message. */
export const totalMb = (keys) => modelList(keys).reduce((n, m) => n + m.mb, 0);

/** A plain-words line about what will be downloaded, for the confirm dialog. */
export function downloadDetails(keys) {
  const list = modelList(keys);
  return [
    ...list.map((m) => `${m.task}: about ${m.mb} MB`),
    'From: storage.googleapis.com (Google MediaPipe)',
    ...(list.some((m) => m.licence !== 'verified') ? ['Licence: the gesture model card could not be verified here.'] : []),
    'Kept in this browser. Nothing is uploaded.',
  ];
}

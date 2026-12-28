/** What the gateway lets a browser set on a shot; a copy or a new shot carries only these. */
export const newShot = (from) => ({
  id: '', scene_id: from.scene_id, visual: from.visual || '', motion: from.motion || '', audio: from.audio || '',
  speaker: from.speaker || '', dialogue: from.dialogue || '', asset_ids: from.asset_ids || [],
});

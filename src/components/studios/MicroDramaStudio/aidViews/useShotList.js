// What the storyboard, video and voice lists share: copy, insert, remove and drag shots.
import { useRef, useState } from 'react';
import { newShot } from './newShot.js';

export default function useShotList(studio) {
  const { project, save, saveItem } = studio;
  const { shots, scenes } = project;
  const [dragging, setDragging] = useState(false);
  const [slot, setSlot] = useState(null);
  const listRef = useRef(null);
  const bottomAddBarRef = useRef(null);
  const insert = (index, shot) => save((p) => ({ shots: [...p.shots.slice(0, index), newShot(shot), ...p.shots.slice(index)] }));
  // A shot dragged into another scene joins it: the server keeps shots grouped by scene.
  const move = (from, to) => save((p) => {
    const list = [...p.shots];
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, { ...moved, scene_id: p.shots[to].scene_id });
    return { shots: list };
  });
  const add = () => insert(shots.length, { scene_id: shots.at(-1)?.scene_id || scenes.at(-1).id });
  const copy = (index) => insert(index + 1, shots[index]);
  const remove = (index) => saveItem('shots', shots[index].id, null);
  return {
    add, copy, remove,
    listProps: {
      // No dragging while the server is working: it refuses edits then.
      listInteractive: true,
      onDragStart: () => setDragging(true),
      onDragEnd: () => setDragging(false),
      onListDragChange: move,
      activeInsertSlot: slot,
      onInsertSlotEnter: setSlot,
      onInsertSlotLeave: () => setSlot(null),
      onClearInsertSlotImmediate: () => setSlot(null),
      onInsertBlankPanelAt: (i) => insert(i, { scene_id: (shots[i] || shots.at(-1)).scene_id }),
      onAddPanel: add,
      listRef,
      bottomAddBarRef,
    },
    dragging,
  };
}

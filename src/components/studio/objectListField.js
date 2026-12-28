// Repeatable rows for a schema setting that is a list of objects
// (speakers, dialogue lines), so the request gets a real list.
export function createObjectListField(key, schema, value, onChange) {
  const rows = (Array.isArray(value) ? value : []).map((row) => ({ ...row }));
  const fields = Object.entries(schema.items?.properties || {});
  const title = schema.title || key.replace(/_/g, ' ');

  const container = document.createElement('div');
  container.className = 'space-y-2';
  container.dataset.list = key;
  const label = document.createElement('label');
  label.className = 'block text-xs font-bold text-zinc-200 uppercase tracking-wider';
  label.textContent = title;
  const list = document.createElement('div');
  list.className = 'space-y-2';
  const add = document.createElement('button');
  add.type = 'button';
  add.dataset.addRow = '';
  add.className = 'text-xs font-bold text-primary';
  add.textContent = `+ Add to ${title}`;
  container.append(label, list, add);

  const emit = () => onChange(rows.map((row) => ({ ...row })));
  const inputClass = 'w-full bg-zinc-900 border border-zinc-700 rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-primary/80';

  function draw() {
    list.innerHTML = '';
    rows.forEach((row, index) => {
      const box = document.createElement('div');
      box.className = 'space-y-2 border border-zinc-700/80 rounded p-3';
      for (const [name, prop] of fields) {
        // `typing` means the listed values are suggestions, not the only choices.
        const closed = prop.enum && !prop.typing;
        const input = document.createElement(closed ? 'select' : 'input');
        let choices = closed ? input : null;
        if (prop.enum && !closed) {
          choices = document.createElement('datalist');
          choices.id = `${key}-${name}-${index}-choices`;
          input.setAttribute('list', choices.id);
          box.appendChild(choices);
        }
        for (const option of prop.enum || []) {
          const el = document.createElement('option');
          el.value = typeof option === 'object' ? option.value : option;
          el.textContent = typeof option === 'object' ? (option.label || option.value) : option;
          choices.appendChild(el);
        }
        input.dataset.field = name;
        input.className = inputClass;
        input.setAttribute('aria-label', prop.title || name);
        if (!closed) input.placeholder = prop.title || name;
        input.value = row[name] ?? '';
        const save = () => { row[name] = input.value; emit(); };
        input.addEventListener('input', save);
        input.addEventListener('change', save);
        box.appendChild(input);
      }
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'text-[11px] font-bold text-red-400';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => { rows.splice(index, 1); draw(); emit(); });
      box.appendChild(remove);
      list.appendChild(box);
    });
    add.hidden = Boolean(schema.maxItems && rows.length >= schema.maxItems);
  }

  add.addEventListener('click', () => {
    // A new row starts on each list's first choice (or its default), as shown in the form.
    rows.push(Object.fromEntries(fields.map(([name, prop]) => {
      // The voice models expect "Speaker N": number new speakers, start lines on the first.
      if (name === 'speaker_id') {
        let n = 1;
        while (key === 'speakers' && rows.some((row) => row.speaker_id === `Speaker ${n}`)) n += 1;
        return [name, `Speaker ${n}`];
      }
      const first = prop.default ?? prop.enum?.[0];
      return [name, (typeof first === 'object' ? first?.value : first) ?? ''];
    })));
    draw();
    emit();
  });
  draw();
  return container;
}

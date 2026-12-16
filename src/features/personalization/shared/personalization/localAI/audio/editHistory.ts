/** Minimal undo/redo over immutable states (edit lists), so the original audio is never mutated. */
export class EditHistory<T> {
  private past: T[] = []
  private future: T[] = []
  constructor(private present: T, private limit = 100) {}

  get value(): T { return this.present }
  get canUndo(): boolean { return this.past.length > 0 }
  get canRedo(): boolean { return this.future.length > 0 }

  push(next: T): T {
    this.past.push(this.present)
    if (this.past.length > this.limit) this.past.shift()
    this.present = next
    this.future = []
    return next
  }
  undo(): T { const p = this.past.pop(); if (p !== undefined) { this.future.push(this.present); this.present = p } return this.present }
  redo(): T { const n = this.future.pop(); if (n !== undefined) { this.past.push(this.present); this.present = n } return this.present }
}

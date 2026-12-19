// One scan belongs to one game tab. Only committed pages contribute to progress.
export class AfScan {
  active = true;
  layout = null;
  newest = 0;
  first = 0;
  pages = new Map();
  last = null;

  async save({ page, rows, sequence }, request) {
    if (!this.active || !page.unfiltered) return;
    const layout = JSON.stringify([page.sort, page.last]);
    if (layout !== this.layout) {
      if (sequence < this.newest) return;
      this.first = this.layout === null ? 0 : this.newest + 1;
      this.layout = layout;
      this.pages.clear();
      this.last = page.last;
    }
    if (sequence < this.first) return;
    this.newest = Math.max(this.newest, sequence);
    const result = await request({ action: "observe", rows });
    if (sequence >= this.first && sequence >= (this.pages.get(page.current)?.sequence ?? 0)) {
      this.pages.set(page.current, { sequence, ids: rows.map(row => row.artifact.id) });
    }
    return result;
  }

  progress() {
    const ids = new Set();
    for (const page of this.pages.values()) for (const id of page.ids) ids.add(id);
    let missing = 1;
    while (this.pages.has(missing)) missing++;
    return { active: this.active, pages: this.pages.size, total: this.last, items: ids.size,
      next: this.last && missing <= this.last ? missing : null };
  }
}

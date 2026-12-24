/**
 * The part of "repeat my last edit" that lives in the editor: a label next to
 * the corrected line, the changes shown in place, and a bar to accept them.
 *
 * Nothing is changed until the user presses Apply or Enter, and then in a
 * single step, so one undo takes all of it back.
 */
import { type EditorState, type Extension, Prec, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration, type DecorationSet, EditorView, type Panel, ViewPlugin, type ViewUpdate, WidgetType, showPanel,
} from '@codemirror/view';

import { t } from '../i18n.ts';
import { diff, smallestChange } from './diff.ts';
import type { LineChange, Suggestion } from './learn.ts';
import { typed } from './watch.ts';
import { type Offer, applied, editFor, findOffer, keptChanges, offerField, setOffer, watchField } from './offer.ts';

export interface ExampleOptions {
  /** Whether the label may appear by itself. */
  hints: () => boolean;
  /** Whether the line is drawn as part of a table, where nothing can be put next to it. */
  drawnAsTable: (state: EditorState) => boolean;
  /** Told after a set of changes is made. */
  onApplied: (count: number) => void;
}

const OFF: ExampleOptions = { hints: () => false, drawnAsTable: () => false, onApplied: () => undefined };

/** How long the user has to stop typing before anything is worked out. */
const PAUSE = 700;
/** How long the changed text stays marked. */
const GLOW = 1600;

const lineCount = (n: number): string => (n === 1 ? t('example.oneLine') : t('example.lines', { count: n }));

const settings = StateField.define<ExampleOptions | null>({ create: () => null, update: (value) => value });

// --- Actions ---------------------------------------------------------------

/** Gives the keyboard back to the note when the button that had it is about to go. */
function returnFocus(view: EditorView): void {
  const active = view.dom.doc.activeElement;
  if (view.dom.contains(active) && !view.contentDOM.contains(active)) view.focus();
}

function close(view: EditorView): void {
  returnFocus(view);
  view.dispatch({ effects: setOffer.of(null) });
}

function preview(view: EditorView): void {
  const offer = view.state.field(offerField);
  if (!offer) return;
  // The label may be a button inside the text, and it had the keyboard.
  if (view.dom.doc.activeElement?.closest('.text-format-example-label')) view.focus();
  view.dispatch({ effects: setOffer.of({ ...offer, stage: 'preview' }) });
}

function turn(view: EditorView, by: number): void {
  const offer = view.state.field(offerField);
  if (!offer) return;
  const { length } = offer.readings;
  view.dispatch({ effects: setOffer.of({ ...offer, index: (offer.index + by + length) % length, skipped: new Set() }) });
}

function toggle(view: EditorView, line: number): void {
  const offer = view.state.field(offerField);
  if (!offer) return;
  const skipped = new Set(offer.skipped);
  if (!skipped.delete(line)) skipped.add(line);
  view.dispatch({ effects: setOffer.of({ ...offer, skipped }) });
}

function apply(view: EditorView, options: ExampleOptions): void {
  const offer = view.state.field(offerField);
  if (!offer) return;
  const kept = keptChanges(offer);
  const changes = kept.length === 0 || view.state.readOnly ? null : editFor(view.state, kept);
  if (!changes) {
    close(view);
    return;
  }
  const set = view.state.changes(changes);
  const fresh: { from: number; to: number }[] = [];
  set.iterChangedRanges((_fromA, _toA, from, to) => {
    if (to > from) fresh.push({ from, to });
  });
  view.dispatch({
    changes: set, userEvent: 'input.example',
    effects: [applied.of(null), setOffer.of(null), setGlow.of(fresh)],
  });
  view.focus();
  window.setTimeout(() => {
    // The view may be gone by now.
    if (view.dom.isConnected) view.dispatch({ effects: setGlow.of([]) });
  }, GLOW);
  options.onApplied(kept.length);
}

// --- What is drawn ---------------------------------------------------------

function button(parent: HTMLElement, cls: string, text: string, label: string, run: () => void): HTMLButtonElement {
  const el = parent.createEl('button', { cls, text, attr: { type: 'button', 'aria-label': label } });
  // The caret stays where it is, and the phone keyboard open.
  el.addEventListener('mousedown', (evt) => evt.preventDefault());
  el.addEventListener('click', (evt) => {
    evt.preventDefault();
    evt.stopPropagation();
    run();
  });
  return el;
}

/** The label itself, next to the line or, for a table drawn as one, in the bar. */
function drawLabel(parent: HTMLElement, view: EditorView, count: number): void {
  const box = parent.createSpan({ cls: 'text-format-example-label' });
  const text = count === 1 ? t('example.hintOne') : t('example.hint', { count });
  button(box, 'text-format-example-open', text, t('example.open'), () => preview(view));
  button(box, 'text-format-example-dismiss', '×', t('example.dismiss'), () => {
    view.plugin(watcher)?.hush();
    close(view);
  });
}

class LabelWidget extends WidgetType {
  constructor(private readonly count: number, private readonly key: string) {
    super();
  }

  eq(other: LabelWidget): boolean {
    return other.count === this.count && other.key === this.key;
  }

  toDOM(view: EditorView): HTMLElement {
    const box = createSpan();
    drawLabel(box, view, this.count);
    return box;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

function drawDiff(parent: HTMLElement, change: LineChange): void {
  for (const part of diff(change.before, change.after)) {
    if (part.type === 'same') parent.appendText(part.text);
    else parent.createEl(part.type === 'gone' ? 'del' : 'ins', { text: part.text });
  }
}

/** One change, in the place of the text it changes. */
class ChangeWidget extends WidgetType {
  constructor(
    private readonly line: number, private readonly before: string, private readonly after: string, private readonly skipped: boolean,
  ) {
    super();
  }

  eq(other: ChangeWidget): boolean {
    return other.line === this.line && other.before === this.before && other.after === this.after && other.skipped === this.skipped;
  }

  toDOM(view: EditorView): HTMLElement {
    const el = createSpan({ cls: 'text-format-example-change' });
    el.toggleClass('is-skipped', this.skipped);
    el.setAttr('aria-label', this.skipped ? t('example.include') : t('example.skip'));
    if (this.skipped) el.appendText(this.before);
    else drawDiff(el, { line: this.line, before: this.before, after: this.after });
    el.addEventListener('mousedown', (evt) => evt.preventDefault());
    el.addEventListener('click', (evt) => {
      evt.preventDefault();
      toggle(view, this.line);
    });
    return el;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

function decorate(state: EditorState): DecorationSet {
  const offer = state.field(offerField);
  if (!offer) return Decoration.none;
  if (offer.stage === 'label') {
    if (inTable(state, offer)) return Decoration.none;
    const line = state.doc.line(offer.line + 1);
    return Decoration.set(Decoration.widget({
      widget: new LabelWidget(offer.readings[0].changes.length, offer.key), side: 2,
    }).range(line.to));
  }
  const builder = new RangeSetBuilder<Decoration>();
  for (const change of offer.readings[offer.index].changes) {
    const line = state.doc.line(change.line + 1);
    if (line.text !== change.before) continue;
    // From the first word that changes to the last: the rest of the line stays as it is drawn.
    const parts = diff(change.before, change.after);
    const head = parts[0]?.type === 'same' ? parts[0].text.length : 0;
    const tail = parts.length > 1 && parts[parts.length - 1].type === 'same' ? parts[parts.length - 1].text.length : 0;
    const widget = new ChangeWidget(
      change.line, change.before.slice(head, change.before.length - tail), change.after.slice(head, change.after.length - tail),
      offer.skipped.has(change.line),
    );
    const from = line.from + head;
    const to = line.to - tail;
    builder.add(from, to, to > from ? Decoration.replace({ widget }) : Decoration.widget({ widget, side: 1 }));
  }
  return builder.finish();
}

const inTable = (state: EditorState, offer: Offer | null): boolean =>
  offer?.readings[0].rule.kind === 'table' && (state.field(settings)?.drawnAsTable(state) ?? false);

const drawn = StateField.define<DecorationSet>({
  create: decorate,
  update: (value, tr) => (tr.docChanged || tr.effects.some((e) => e.is(setOffer)) ? decorate(tr.state) : value),
  provide: (field) => Prec.highest(EditorView.decorations.from(field)),
});

const setGlow = StateEffect.define<{ from: number; to: number }[]>();
const glow = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let now = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setGlow)) {
        now = Decoration.set(effect.value.map((r) => Decoration.mark({ class: 'text-format-example-done' }).range(r.from, r.to)));
      }
    }
    return now;
  },
  provide: (field) => EditorView.decorations.from(field),
});

// --- The bar ---------------------------------------------------------------

/** What Obsidian draws on top of the bottom of a note: on a computer, and on a phone with and without the keyboard. */
const FLOATING = '.status-bar, .mobile-toolbar, .mobile-navbar';

/**
 * Keeps the buttons clear of whatever floats over the bottom of the window. It
 * is measured, and measured again, because on a phone it moves with the keyboard.
 */
function keepClear(dom: HTMLElement): { mount: () => void; destroy: () => void } {
  let timer = 0;
  const measure = (): void => {
    const bar = dom.getBoundingClientRect();
    let covered = 0;
    dom.doc.querySelectorAll(FLOATING).forEach((el) => {
      const box = el.getBoundingClientRect();
      if (box.height === 0 || box.right <= bar.left || box.left >= bar.right || box.bottom <= bar.top) return;
      covered = Math.max(covered, bar.bottom - box.top);
    });
    // Not setCssProps: Obsidian 1.0 has no such thing.
    dom.style.setProperty('--text-format-covered', `${Math.max(0, Math.ceil(covered))}px`);
  };
  return {
    mount: () => {
      measure();
      timer = window.setInterval(measure, 250);
    },
    destroy: () => window.clearInterval(timer),
  };
}

/** Rows drawn in the list at most; the count above it is always the real one. */
const MAX_ROWS = 500;

function bar(view: EditorView, options: ExampleOptions): Panel {
  const dom = createDiv({ cls: 'text-format-example-bar', attr: { role: 'region', 'aria-label': t('example.title') } });
  const row = dom.createDiv({ cls: 'text-format-example-row' });
  const text = row.createSpan({ cls: 'text-format-example-count', attr: { 'aria-live': 'polite' } });
  const turns = row.createSpan({ cls: 'text-format-example-turns' });
  button(turns, 'clickable-icon', '‹', t('example.previous'), () => turn(view, -1));
  const which = turns.createSpan();
  button(turns, 'clickable-icon', '›', t('example.next'), () => turn(view, 1));
  const actions = row.createSpan({ cls: 'text-format-example-actions' });
  let open = false;
  let shown: Suggestion | null = null;
  let moved = false;
  const listButton = button(actions, '', '', t('example.list'), () => {
    open = !open;
    shown = null;
    draw(view.state);
  });
  button(actions, '', t('modal.tidy.cancel'), t('modal.tidy.cancel'), () => close(view));
  const accept = button(actions, 'mod-cta', '', t('example.apply'), () => apply(view, options));
  const list = dom.createDiv({ cls: 'text-format-example-list' });

  const draw = (state: EditorState): void => {
    const offer = state.field(offerField);
    if (!offer) return;
    const kept = keptChanges(offer).length;
    text.setText(t('example.count', { lines: lineCount(kept) }));
    turns.toggleClass('is-hidden', offer.readings.length < 2);
    which.setText(`${offer.index + 1}/${offer.readings.length}`);
    accept.setText(t('example.apply'));
    accept.disabled = kept === 0;
    listButton.setText(open ? t('example.hideList') : t('example.list'));
    list.toggleClass('is-hidden', !open);
    // Drawn once for each reading: a list drawn again would drop the keyboard focus and the scroll.
    const reading = offer.readings[offer.index];
    if (shown !== reading) {
      shown = reading;
      list.empty();
      if (open) drawList(list, view, offer);
    }
    list.querySelectorAll<HTMLInputElement>('input').forEach((box, i) => {
      box.checked = !offer.skipped.has(reading.changes[i].line);
    });
  };
  // Some changes cannot be seen in their place: a table drawn as a table, a folded section, the rest of a long note.
  const openIfUnseen = (): void => {
    view.requestMeasure({
      key: dom,
      read: () => !open && hasUnseen(view, dom),
      write: (unseen) => {
        if (!unseen) return;
        open = true;
        shown = null;
        draw(view.state);
      },
    });
  };
  // Not a keymap: the Vim mode takes Enter before any keymap sees it.
  const keys = (evt: KeyboardEvent): void => {
    if (evt.isComposing || evt.ctrlKey || evt.metaKey || evt.altKey || evt.shiftKey) return;
    if (evt.key !== 'Enter' && evt.key !== 'Escape') return;
    // The title of the note and its properties scroll with the text, and have their own Enter.
    const target = evt.target as HTMLElement;
    const inBar = dom.contains(target);
    if (!inBar && (!view.contentDOM.contains(target) || target.closest('input, textarea, select'))) return;
    if (inBar && evt.key === 'Enter') return;
    // With the caret put somewhere else, Enter is a new line there.
    if (evt.key === 'Enter' && moved) return;
    evt.preventDefault();
    evt.stopPropagation();
    // A key held down since before the changes were shown is not an answer to them.
    if (evt.repeat) return;
    if (evt.key === 'Enter') apply(view, options);
    else close(view);
  };
  const clear = keepClear(dom);

  open = inTable(view.state, view.state.field(offerField));
  draw(view.state);
  return {
    dom, top: false,
    mount: () => {
      clear.mount();
      view.scrollDOM.addEventListener('keydown', keys, true);
      dom.addEventListener('keydown', keys);
      openIfUnseen();
    },
    destroy: () => {
      clear.destroy();
      view.scrollDOM.removeEventListener('keydown', keys, true);
    },
    update: (update) => {
      if (update.selectionSet && !update.docChanged) moved = true;
      if (!update.transactions.some((tr) => tr.effects.some((e) => e.is(setOffer)))) return;
      const before = shown;
      draw(update.state);
      if (shown !== before) openIfUnseen();
    },
  };
}

/** Whether any of the changes is out of sight. Only to be called while measuring. */
function hasUnseen(view: EditorView, dom: HTMLElement): boolean {
  const offer = view.state.field(offerField);
  if (!offer) return false;
  const { top } = view.scrollDOM.getBoundingClientRect();
  const bottom = Math.min(view.scrollDOM.getBoundingClientRect().bottom, dom.getBoundingClientRect().top);
  return offer.readings[offer.index].changes.some((change) => {
    const { from } = view.state.doc.line(change.line + 1);
    if (!view.visibleRanges.some((r) => from >= r.from && from <= r.to)) return true;
    const at = view.coordsAtPos(from + smallestChange(change.before, change.after).from);
    return !at || at.top < top || at.bottom > bottom;
  });
}

function drawList(list: HTMLElement, view: EditorView, offer: Offer): void {
  const { changes } = offer.readings[offer.index];
  for (const change of changes.slice(0, MAX_ROWS)) {
    const label = list.createEl('label', { cls: 'text-format-example-item' });
    const box = label.createEl('input', { type: 'checkbox' });
    box.checked = !offer.skipped.has(change.line);
    label.addEventListener('mousedown', (evt) => evt.preventDefault());
    box.addEventListener('change', () => toggle(view, change.line));
    label.createSpan({ cls: 'text-format-example-number', text: String(change.line + 1) });
    drawDiff(label.createSpan({ cls: 'text-format-example-text' }), change);
  }
  if (changes.length > MAX_ROWS) list.createDiv({ text: t('batch.more', { count: changes.length - MAX_ROWS }) });
}

// --- Watching --------------------------------------------------------------

class Watcher {
  private timer: number | null = null;
  private quiet = false;
  /** Corrections already offered and not taken: an answer, even if it was no answer. */
  private readonly dismissed = new Set<string>();

  constructor(private readonly view: EditorView, private readonly options: ExampleOptions) {}

  /** The × is a clear answer: no more labels until the note is opened again. */
  hush(): void {
    this.quiet = true;
  }

  update(update: ViewUpdate): void {
    const gone = update.startState.field(offerField);
    if (gone && !update.state.field(offerField)
      && update.transactions.some((tr) => typed(tr) || tr.effects.some((e) => e.is(setOffer)))) this.dismissed.add(gone.key);
    if (update.startState.field(watchField) === update.state.field(watchField)) return;
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    const watch = update.state.field(watchField);
    if (!watch.open && watch.done.length === 0) return;
    // Leaving the line without a change is not a reason to work anything out again.
    if (!update.docChanged && update.state.field(offerField)) return;
    this.timer = window.setTimeout(() => this.look(), PAUSE);
  }

  private look(): void {
    this.timer = null;
    const { view } = this;
    if (this.quiet || !this.options.hints() || view.state.readOnly) return;
    if (view.composing) {
      this.timer = window.setTimeout(() => this.look(), PAUSE);
      return;
    }
    if (view.state.field(offerField)) return;
    const offer = findOffer(view.state, false);
    if (offer && !this.dismissed.has(offer.key)) view.dispatch({ effects: setOffer.of(offer) });
  }

  destroy(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
  }
}

const watcher = ViewPlugin.define((view) => new Watcher(view, view.state.field(settings) ?? OFF));

/** For the command: shows the changes at once. False when there is nothing to repeat. */
export function repeatLastEdit(view: EditorView): boolean {
  const current = view.state.field(offerField, false);
  if (current === undefined || view.state.readOnly) return false;
  const offer = current?.stage === 'label' ? { ...current, stage: 'preview' as const } : findOffer(view.state, true);
  if (!offer) return false;
  view.dispatch({ effects: setOffer.of(offer) });
  return true;
}

export function exampleExtension(options: ExampleOptions): Extension {
  return [
    settings.init(() => options),
    watchField,
    offerField,
    drawn,
    glow,
    watcher,
    showPanel.compute([offerField], (state) => {
      const offer = state.field(offerField);
      if (!offer) return null;
      return offer.stage === 'preview' ? openBar : inTable(state, offer) ? openLabel : null;
    }),
  ];
}

/** One function for good, so that the bar is kept while its content changes. */
const openBar = (view: EditorView): Panel => bar(view, view.state.field(settings) ?? OFF);

function openLabel(view: EditorView): Panel {
  const dom = createDiv({ cls: 'text-format-example-bar is-label' });
  const offer = view.state.field(offerField);
  if (offer) drawLabel(dom, view, offer.readings[0].changes.length);
  return { dom, ...keepClear(dom) };
}

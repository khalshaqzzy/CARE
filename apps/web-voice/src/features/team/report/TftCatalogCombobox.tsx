import { Check, Plus, Search, X } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { findExact, nameKey, normalizeName, sameRef, searchCatalog } from './tft-catalog';
import type { TftCatalogRef } from './tft-report-types';
import { catalogNameProblem } from './tft-report-validation';

const MAX_ROWS = 8;

type Row =
  { kind: 'option'; ref: TftCatalogRef; similar: boolean } | { kind: 'create'; name: string };

export type TftCatalogComboboxProps = {
  /** Id of the text input, for the caller's `<label htmlFor>`. */
  id: string;
  /** What one entry is called, e.g. "lokasi" or "kategori". */
  noun: string;
  /** Catalog entries plus values still pending in this report. */
  options: TftCatalogRef[];
  selected: TftCatalogRef[];
  /** Multi-select keeps the list open and toggles; single-select replaces. */
  multiple?: boolean;
  /** Shows the selected values as removable chips inside the field. */
  showChips?: boolean;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string | undefined;
  disabled?: boolean;
  onSelect: (ref: TftCatalogRef) => void;
  onRemove: (ref: TftCatalogRef) => void;
};

/**
 * A searchable, creatable catalog picker in the spirit of a mail recipient
 * field. Typing filters the catalog and lists similar names; a name that is not
 * there yet can be added with "Tambahkan …" or Enter. Enter never submits the
 * surrounding form. New names come back as `{ id: null }` refs (pending until
 * the report is accepted); an exact normalized match always reuses the entry.
 */
export function TftCatalogCombobox({
  id,
  noun,
  options,
  selected,
  multiple = false,
  showChips = true,
  placeholder,
  invalid,
  describedBy,
  disabled,
  onSelect,
  onRemove,
}: TftCatalogComboboxProps) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const search = searchCatalog(options, query);
  const typed = normalizeName(query);
  const problem = typed ? catalogNameProblem(typed) : undefined;
  const rows: Row[] = [
    ...search.matches
      .slice(0, MAX_ROWS)
      .map((ref) => ({ kind: 'option' as const, ref, similar: false })),
    ...search.similar.slice(0, 3).map((ref) => ({ kind: 'option' as const, ref, similar: true })),
  ];
  if (typed && !search.exact && !problem) rows.push({ kind: 'create', name: typed });
  const firstSimilar = rows.findIndex((row) => row.kind === 'option' && row.similar);

  const isSelected = (ref: TftCatalogRef) => selected.some((item) => sameRef(item, ref));
  const rowId = (index: number) => `${listId}-row-${index}`;
  const activeRow = rows[active];

  const reset = (keepOpen: boolean) => {
    setQuery('');
    setActive(-1);
    setOpen(keepOpen);
  };

  /** `toggle` (click or a highlighted row) lets multi-select deselect; typed names only add. */
  const pick = (row: Row, toggle = true) => {
    const ref = row.kind === 'create' ? { id: null, name: row.name } : row.ref;
    if (multiple && toggle && row.kind === 'option' && isSelected(ref)) onRemove(ref);
    else if (!isSelected(ref)) onSelect(ref);
    reset(multiple);
    inputRef.current?.focus();
  };

  /** The row Enter acts on: the highlighted one, else an exact match, else create. */
  const enterRow = (): Row | undefined => {
    if (activeRow) return activeRow;
    if (!typed) return undefined;
    const exact = search.exact ?? findExact(options, typed);
    if (exact) return { kind: 'option', ref: exact, similar: false };
    const first = rows[0];
    if (first?.kind === 'option' && !first.similar) return first;
    return rows.find((row) => row.kind === 'create');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setOpen(true);
        setActive((index) => Math.min(rows.length - 1, index + 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActive((index) => Math.max(-1, index - 1));
        break;
      case 'Enter': {
        // Never let Enter here submit the report.
        event.preventDefault();
        const row = open || typed ? enterRow() : undefined;
        if (row) pick(row, row === activeRow);
        break;
      }
      case 'Escape':
        if (open) {
          event.preventDefault();
          setOpen(false);
          setActive(-1);
        }
        break;
      case 'Backspace': {
        const last = selected[selected.length - 1];
        if (!query && showChips && last) onRemove(last);
        break;
      }
      default:
    }
  };

  const status = !open
    ? ''
    : typed && rows.length === 0
      ? (problem ?? `Tidak ada ${noun}.`)
      : `${search.matches.length} ${noun} ditemukan.`;

  return (
    <div
      className="tft-v2-combo"
      data-open={open || undefined}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
          setActive(-1);
        }
      }}
    >
      <div
        className="care-input-shell tft-v2-combo__shell"
        data-invalid={invalid || undefined}
        onClick={() => inputRef.current?.focus()}
      >
        {showChips ? null : (
          <Search className="tft-v2-combo__search" size={18} aria-hidden="true" />
        )}
        {showChips
          ? selected.map((ref) => (
              <span key={ref.id ?? `new:${nameKey(ref.name)}`} className="tft-v2-token">
                <span>{ref.name}</span>
                {ref.id === null ? <small className="tft-v2-token__new">Baru</small> : null}
                <button
                  type="button"
                  className="tft-v2-token__remove"
                  aria-label={`Hapus ${noun} ${ref.name}`}
                  disabled={disabled}
                  onClick={(event) => {
                    event.stopPropagation();
                    onRemove(ref);
                    inputRef.current?.focus();
                  }}
                >
                  <X size={14} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </span>
            ))
          : null}
        <input
          ref={inputRef}
          id={id}
          className="care-input tft-v2-combo__input"
          type="text"
          role="combobox"
          autoComplete="off"
          enterKeyHint="done"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeRow ? rowId(active) : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          placeholder={showChips && selected.length ? '' : placeholder}
          disabled={disabled}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label={`Pilihan ${noun}`}
        aria-multiselectable={multiple || undefined}
        className="tft-v2-combo__list"
        hidden={!open || rows.length === 0}
      >
        {(open ? rows : []).map((row, index) => {
          const current = row.kind === 'option' && isSelected(row.ref);
          return (
            <li
              key={
                row.kind === 'create' ? 'create' : (row.ref.id ?? `new:${nameKey(row.ref.name)}`)
              }
              id={rowId(index)}
              role="option"
              aria-selected={current}
              data-active={index === active || undefined}
              data-kind={row.kind}
              data-first-similar={index === firstSimilar || undefined}
              className="tft-v2-combo__option"
              // Keep focus in the input so the list stays open on touch and click.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(row)}
            >
              {row.kind === 'create' ? (
                <>
                  <Plus size={16} aria-hidden="true" />
                  <span>
                    Tambahkan <strong>{row.name}</strong>
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {row.ref.name}
                    {row.ref.id === null ? <small className="tft-v2-token__new">Baru</small> : null}
                  </span>
                  {current ? <Check size={16} aria-hidden="true" /> : null}
                </>
              )}
            </li>
          );
        })}
      </ul>
      {open && firstSimilar >= 0 ? (
        <p className="tft-v2-combo__hint">
          Ada {noun} yang mirip. Pilih bila sama, atau tambahkan yang baru.
        </p>
      ) : null}
      {open && problem ? <p className="tft-v2-combo__hint">{problem}</p> : null}
      <span className="tft-v2-sr-only" role="status" aria-live="polite">
        {status}
      </span>
    </div>
  );
}

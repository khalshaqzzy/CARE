import { Check, Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { TftCatalogCombobox } from './TftCatalogCombobox';
import { nameKey, rankQuickTopics, sameRef, withPending } from './tft-catalog';
import { QUICK_TOPIC_COUNT } from './tft-report-options';
import type { TftCatalogRef, TftTopicCatalog } from './tft-report-types';

/**
 * Kategori Topik for Casual 5 Minute Talk and Jum’at Bersih: five quick bubbles
 * (the user's most used topics, then the approved defaults) and "Kategori
 * Lainnya" for searching or adding any other topic. Any number of topics can be
 * selected; every selection stays visible and removable.
 */
export function TftTopicField({
  catalog,
  selected,
  onChange,
  error,
}: {
  catalog: TftTopicCatalog | null;
  selected: TftCatalogRef[];
  onChange: (topics: TftCatalogRef[]) => void;
  error?: string | undefined;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  // Ranked once per load, so bubbles do not move while the person is choosing.
  const quick = useMemo(
    () => (catalog ? rankQuickTopics(catalog.entries, catalog.usage, QUICK_TOPIC_COUNT) : []),
    [catalog],
  );
  const isSelected = (ref: TftCatalogRef) => selected.some((item) => sameRef(item, ref));
  const add = ({ id, name }: TftCatalogRef) => {
    if (!isSelected({ id, name })) onChange([...selected, { id, name }]);
  };
  const remove = (ref: TftCatalogRef) => onChange(selected.filter((item) => !sameRef(item, ref)));
  const extras = selected.filter((ref) => !quick.some((entry) => sameRef(entry, ref)));
  const errorId = error ? 'tft-field-topics-error' : undefined;

  return (
    <fieldset className="tft-v2-fieldset" aria-describedby={errorId}>
      <legend className="care-field__label">
        Kategori topik<span aria-hidden="true"> *</span>
      </legend>
      <div className="tft-v2-chips">
        {catalog
          ? quick.map((entry, index) => {
              const on = isSelected(entry);
              return (
                <button
                  key={entry.id}
                  type="button"
                  id={index === 0 ? 'tft-field-topics' : undefined}
                  className="tft-v2-bubble"
                  aria-pressed={on}
                  onClick={() => (on ? remove(entry) : add(entry))}
                >
                  {on ? <Check size={14} strokeWidth={2.75} aria-hidden="true" /> : null}
                  {entry.name}
                </button>
              );
            })
          : null}
        <button
          type="button"
          id={catalog && quick.length ? undefined : 'tft-field-topics'}
          className="tft-v2-bubble tft-v2-bubble--more"
          aria-expanded={moreOpen}
          aria-controls="tft-topic-more"
          disabled={!catalog}
          onClick={() => {
            setMoreOpen(!moreOpen);
            if (!moreOpen)
              requestAnimationFrame(() =>
                document.getElementById('tft-field-topic-search')?.focus(),
              );
          }}
        >
          <Plus size={14} strokeWidth={2.75} aria-hidden="true" />
          Kategori Lainnya
        </button>
      </div>

      {extras.length ? (
        <ul className="tft-v2-selected" aria-label="Kategori lain yang dipilih">
          {extras.map((ref) => (
            <li key={ref.id ?? `new:${nameKey(ref.name)}`} className="tft-v2-token">
              <span>{ref.name}</span>
              {ref.id === null ? <small className="tft-v2-token__new">Baru</small> : null}
              <button
                type="button"
                className="tft-v2-token__remove"
                aria-label={`Hapus kategori ${ref.name}`}
                onClick={() => remove(ref)}
              >
                <X size={14} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {moreOpen && catalog ? (
        <div className="tft-v2-topic-more" id="tft-topic-more">
          <label className="care-field__label" htmlFor="tft-field-topic-search">
            Cari atau tambahkan kategori
          </label>
          <TftCatalogCombobox
            id="tft-field-topic-search"
            noun="kategori"
            multiple
            showChips={false}
            placeholder="Ketik nama kategori"
            options={withPending(catalog.entries, selected)}
            selected={selected}
            onSelect={add}
            onRemove={remove}
          />
        </div>
      ) : null}

      {error ? (
        <p className="care-field__error" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

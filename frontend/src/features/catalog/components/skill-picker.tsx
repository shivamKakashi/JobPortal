'use client';

import { useEffect, useRef, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { useSkillSearch } from '../queries';
import type { Skill } from '../types';
import { cn } from '@/lib/utils/cn';

/** Typeahead over the skills catalog (GET /skills). Students cannot add new skills; HiLabs curates them. */
export function SkillPicker({
  value,
  onChange,
  max = 50,
  placeholder = 'Search skills…',
  renderChip,
}: {
  value: Skill[];
  onChange: (skills: Skill[]) => void;
  max?: number;
  placeholder?: string;
  renderChip?: (skill: Skill, remove: () => void) => React.ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const { data, isFetching } = useSkillSearch(debounced, { limit: 20, enabled: open });
  const chosen = new Set(value.map((s) => s.skillId));
  const options = (data?.data ?? []).filter((s) => !chosen.has(s.skillId));
  const full = value.length >= max;

  return (
    <div ref={ref} className="relative">
      <div className="flex flex-wrap gap-1.5">
        {value.map((s) => {
          const remove = () => onChange(value.filter((x) => x.skillId !== s.skillId));
          return renderChip ? (
            <span key={s.skillId}>{renderChip(s, remove)}</span>
          ) : (
            <span key={s.skillId} className="inline-flex items-center gap-1 rounded-sm bg-brand-50 px-2.5 py-1 text-[13px] font-medium text-brand-700">
              {s.name}
              <button type="button" onClick={remove} aria-label={`Remove ${s.name}`} className="text-brand-700/70 hover:text-brand-700">
                <X className="size-3.5" />
              </button>
            </span>
          );
        })}
      </div>
      <div className={cn('relative', value.length > 0 && 'mt-3')}>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <input
          value={query}
          disabled={full}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={full ? `Maximum ${max} skills` : placeholder}
          className="h-10 w-full rounded-lg border border-line bg-white pr-3 pl-9 text-sm focus:border-brand focus:ring-2 focus:ring-brand/15 focus:outline-none disabled:bg-paper"
        />
        {open && !full && (
          <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-line bg-white py-1 shadow-lg">
            {options.length === 0 ? (
              <div className="px-3 py-2.5 text-sm text-muted">{isFetching ? 'Searching…' : 'No matching skills in the HiLabs catalog.'}</div>
            ) : (
              options.map((s) => (
                <button
                  key={s.skillId}
                  type="button"
                  onClick={() => {
                    onChange([...value, s]);
                    setQuery('');
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-brand-50"
                >
                  {s.name}
                  <Plus className="size-3.5 text-muted" />
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

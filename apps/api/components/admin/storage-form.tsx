'use client';

import { setStorageLimit } from '@/app/admin/actions';

import { useSubmit } from './use-submit';

const GB = 1024 ** 3;

export function StorageForm({ id, limit }: { id: string; limit: number }) {
  const { state, onSubmit, pending } = useSubmit(setStorageLimit, {});
  const inMB = limit < GB;
  return (
    <form className="inline" onSubmit={onSubmit}>
      <input type="hidden" name="id" value={id} />
      <label className="field">
        <span>Storage limit</span>
        <span className="pair">
          <input name="amount" inputMode="decimal" autoComplete="off" defaultValue={+(limit / (inMB ? 1024 ** 2 : GB)).toFixed(2)} />
          <select name="unit" defaultValue={inMB ? 'MB' : 'GB'} aria-label="Unit">
            <option>GB</option>
            <option>MB</option>
          </select>
        </span>
      </label>
      <button className="btn" disabled={pending}>
        {pending ? 'Saving…' : 'Save limit'}
      </button>
      <p className={state.error ? 'wrong' : 'said'} role={state.error ? 'alert' : 'status'}>
        {state.error ?? state.ok}
      </p>
    </form>
  );
}

'use client';

import { useEffect, useRef } from 'react';

import type { FormState } from '@/app/admin/actions';

import { useSubmit } from './use-submit';

interface Props {
  id: string;
  action: (state: FormState, form: FormData) => Promise<FormState>;
  /** On the page and again in the question, so it's clear they are the same thing. */
  label: string;
  title: string;
  text: string;
  danger?: boolean;
  /** Has to be typed before the button works. For what can't be undone. */
  typed?: string;
}

/** A button that asks first and then runs a server action on one user. */
export function ActionButton({ id, action, label, title, text, danger, typed }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { state, onSubmit, pending } = useSubmit(action, {});
  const look = danger ? 'btn danger' : 'btn';

  useEffect(() => {
    if (state.ok) dialog.current?.close();
  }, [state]);

  return (
    <>
      <button type="button" className={look} onClick={() => dialog.current?.showModal()}>
        {label}
      </button>
      {state.ok && (
        <p className="said" role="status">
          {state.ok}
        </p>
      )}
      <dialog ref={dialog} aria-labelledby={`${id}-${label}`}>
        <form onSubmit={onSubmit}>
          <h2 id={`${id}-${label}`}>{title}</h2>
          <p>{text}</p>
          <input type="hidden" name="id" value={id} />
          {typed && (
            <label className="field">
              <span>
                Type <b>{typed}</b> to confirm
              </span>
              <input name="confirm" autoComplete="off" autoCapitalize="off" spellCheck={false} required />
            </label>
          )}
          {state.error && (
            <p className="wrong" role="alert">
              {state.error}
            </p>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className={danger ? 'btn danger solid' : 'btn primary'} disabled={pending}>
              {pending ? 'Working…' : label}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

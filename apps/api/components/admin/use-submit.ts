'use client';

import { startTransition, useActionState, type FormEvent } from 'react';

/**
 * Sends a form to a server action and keeps what was typed. (A plain
 * <form action> is emptied by React after every answer, even an error.)
 */
export function useSubmit<S>(action: (state: Awaited<S>, form: FormData) => S | Promise<S>, initial: Awaited<S>) {
  const [state, send, pending] = useActionState<S, FormData>(action, initial);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => send(form));
  }
  return { state, onSubmit, pending };
}

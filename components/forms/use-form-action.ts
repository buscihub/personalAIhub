"use client";

import {
  useLayoutEffect,
  useState,
  useTransition,
  type ComponentProps,
} from "react";
import { runAction } from "./run-action";

// A form whose fields survive a refusal. With <form action> alone React empties the uncontrolled
// fields after every run, even one that answered "wrong date": here the submit is taken over, so
// they stay as they are. `action` is there for a submit that comes before the page is hydrated
// (React keeps it and runs it later, instead of the browser's own GET with the fields in the URL).
// useTransition's startTransition, not the free one: redirect() thrown by the action (a session
// that ended) reaches Next's boundary through the component.
export function useFormAction<State extends { error?: string | null }>(
  action: (formData: FormData) => Promise<State>,
  onResult?: (
    state: State | { error: string },
    form: HTMLFormElement | null,
    sent: FormData,
  ) => void,
) {
  const [state, setState] = useState<State | { error: string } | null>(null);
  const [pending, startTransition] = useTransition();

  // Next keeps the visited pages mounted but hidden: the message of an old save must not be there
  // on return. The cleanup runs when the page is hidden.
  useLayoutEffect(() => () => setState(null), []);

  function run(formData: FormData, form: HTMLFormElement | null) {
    setState(null);
    startTransition(async () => {
      const result = await runAction(action(formData));
      setState(result);
      onResult?.(result, form, formData);
    });
  }

  const formProps: ComponentProps<"form"> = {
    action: (formData) => run(formData, null),
    onSubmit: (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!pending) run(new FormData(form), form);
    },
  };
  // setState: for whoever does, outside of the form, something that makes its answer old.
  return { state, pending, formProps, setState };
}

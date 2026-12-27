import { useState } from "react";

/** Values and errors of a form: a field is checked when you leave it, and its error goes away as soon as you type. */
export function useForm<K extends string>(initial: Record<K, string>, rules: Partial<Record<K, (value: string) => string | null>> = {}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<K, string | null>>>({});
  const check = (name: K) => rules[name]?.(values[name]) ?? null;
  const set = (name: K, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((x) => ({ ...x, [name]: null }));
  };
  return {
    values,
    set,
    bind: (name: K) => ({
      value: values[name],
      error: errors[name],
      onChangeText: (value: string) => set(name, value),
      onBlur: () => {
        if (values[name]) setErrors((x) => ({ ...x, [name]: check(name) }));
      },
    }),
    valid(): boolean {
      const found = Object.fromEntries((Object.keys(values) as K[]).map((n) => [n, check(n)])) as Record<K, string | null>;
      setErrors(found);
      return Object.values(found).every((e) => !e);
    },
  };
}

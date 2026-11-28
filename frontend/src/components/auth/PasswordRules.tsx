'use client';

const RULES = [
  { id: 'length', label: 'At least 8 characters', test: (value: string) => value.length >= 8 },
  { id: 'letter', label: 'At least one letter', test: (value: string) => /[A-Za-z]/.test(value) },
  { id: 'number', label: 'At least one number', test: (value: string) => /\d/.test(value) },
];

export function PasswordRules({ password }: { password: string }) {
  return (
    <ul className="mt-2 space-y-1" aria-label="Password requirements">
      {RULES.map((rule) => {
        const met = password.length > 0 && rule.test(password);
        return (
          <li
            key={rule.id}
            className={`text-[11px] font-mono ${met ? 'text-emerald-400' : 'text-slate-500'}`}
          >
            {met ? '✓' : '○'} {rule.label}
          </li>
        );
      })}
    </ul>
  );
}

'use client';

import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';

type CommonProps = { id?: string; label: string; hint?: string; error?: string; required?: boolean; className?: string };
export type FieldProps = CommonProps & (
  | { multiline?: false; controlProps?: InputHTMLAttributes<HTMLInputElement> }
  | { multiline: true; controlProps?: TextareaHTMLAttributes<HTMLTextAreaElement> }
);

export function Field(props: FieldProps) {
  const generatedId = useId();
  const id = props.id ?? generatedId;
  const hintId = props.hint ? `${id}-hint` : undefined;
  const errorId = props.error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const shared = {
    id,
    className: 'pd-field-control',
    required: props.required,
    'aria-required': props.required ? true : undefined,
    'aria-invalid': props.error ? true : undefined,
    'aria-describedby': describedBy,
  } as const;

  return (
    <div className={`pd-field ${props.className ?? ''}`.trim()}>
      <label className="pd-field-label" htmlFor={id}>
        {props.label}{props.required && <span className="pd-field-required" aria-hidden="true"> *</span>}
      </label>
      {props.multiline ? <textarea {...props.controlProps} {...shared} /> : <input {...props.controlProps} {...shared} />}
      {props.hint && <p className="pd-field-hint" id={hintId}>{props.hint}</p>}
      {props.error && <p className="pd-field-error" id={errorId} role="alert">{props.error}</p>}
    </div>
  );
}

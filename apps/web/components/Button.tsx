import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}

export function Button({ children, variant = 'primary', className = '', type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={`pd-button pd-button-${variant} ${className}`.trim()} {...props}>{children}</button>;
}

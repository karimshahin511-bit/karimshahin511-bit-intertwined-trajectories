import type { ButtonHTMLAttributes } from 'react'

export type ButtonKind = 'primary' | 'secondary' | 'ghost'

export function Button({ kind = 'secondary', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: ButtonKind }) {
  return <button type="button" className={`btn btn--${kind} ${className}`} {...rest} />
}

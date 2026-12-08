import type { ButtonHTMLAttributes, Ref } from 'react'

export type ButtonKind = 'primary' | 'secondary' | 'ghost'

export function Button({ kind = 'secondary', className = '', ref, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: ButtonKind; ref?: Ref<HTMLButtonElement> }) {
  return <button ref={ref} type="button" className={`btn btn--${kind} ${className}`} {...rest} />
}

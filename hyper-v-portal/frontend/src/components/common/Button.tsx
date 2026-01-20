import React, { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  children: React.ReactNode;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary: `
    bg-gradient-to-r from-indigo-500 to-purple-600 text-white 
    hover:from-indigo-600 hover:to-purple-700 
    shadow-lg shadow-indigo-500/30 hover:shadow-xl hover:shadow-indigo-500/40
  `,
  secondary: `
    bg-slate-100 text-slate-700 
    hover:bg-slate-200 border border-slate-200
  `,
  success: `
    bg-gradient-to-r from-emerald-500 to-teal-600 text-white 
    hover:from-emerald-600 hover:to-teal-700 
    shadow-lg shadow-emerald-500/30
  `,
  danger: `
    bg-gradient-to-r from-red-500 to-rose-600 text-white 
    hover:from-red-600 hover:to-rose-700 
    shadow-lg shadow-red-500/30
  `,
  ghost: `
    bg-transparent text-slate-600 
    hover:bg-slate-100
  `,
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
  lg: 'px-6 py-3 text-base',
};

const Button = forwardRef<HTMLButtonElement, ButtonProps>(({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  children,
  className = '',
  ...props
}, ref) => {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={`
        inline-flex items-center justify-center gap-2 
        font-semibold rounded-xl whitespace-nowrap
        transition-all duration-200 transform 
        active:scale-95 
        disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none
        ${variantStyles[variant]}
        ${sizeStyles[size]}
        ${className}
      `}
      {...props}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
});

Button.displayName = 'Button';

export default Button;

import React, { useState } from 'react';
import { Eye, EyeOff, Check, X } from 'lucide-react';

interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label?: string;
  error?: string;
  showPasswordToggle?: boolean;
  showValidation?: boolean;
  isValid?: boolean | null;  // null = 기본 상태, true = 유효, false = 무효
  onChange?: (value: string) => void;
  dark?: boolean;
}

const Input: React.FC<InputProps> = ({
  label,
  error,
  showPasswordToggle = false,
  showValidation = false,
  isValid,
  onChange,
  dark = false,
  type = 'text',
  className = '',
  ...props
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const inputType = showPasswordToggle ? (showPassword ? 'text' : 'password') : type;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange?.(e.target.value);
  };

  // 기본 스타일
  const baseInputStyles = dark
    ? `
      bg-white/5 text-white placeholder-white/30
    `
    : `
      bg-white text-slate-900 placeholder-slate-400
    `;

  // 테두리 스타일 결정
  // isValid: null = 기본(보라색), true = 유효(초록색), false = 무효(빨간색)
  const getBorderStyles = () => {
    if (error || isValid === false) {
      // 에러 또는 불일치: 빨간색 테두리
      return dark
        ? 'border-red-400 focus:border-red-400 focus:ring-red-400/20'
        : 'border-red-400 focus:border-red-400 focus:ring-red-400/20';
    }
    if (isValid === true) {
      // 일치: 초록색 테두리
      return dark
        ? 'border-emerald-400 focus:border-emerald-400 focus:ring-emerald-400/20'
        : 'border-emerald-400 focus:border-emerald-400 focus:ring-emerald-400/20';
    }
    // 기본 상태 (isValid가 null 또는 undefined)
    return dark
      ? 'border-white/10 focus:border-indigo-400 focus:ring-indigo-400/20'
      : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20';
  };

  return (
    <div className="space-y-2">
      {label && (
        <label className={`block text-sm font-semibold ${dark ? 'text-indigo-200' : 'text-slate-700'}`}>
          {label}
        </label>
      )}
      <div className="relative">
        <input
          type={inputType}
          onChange={handleChange}
          className={`
            w-full px-4 py-3 rounded-xl border-2 
            transition-all duration-200 outline-none
            focus:ring-4
            ${baseInputStyles}
            ${getBorderStyles()}
            ${showPasswordToggle || showValidation ? 'pr-12' : ''}
            ${className}
          `}
          {...props}
        />
        
        {/* 비밀번호 토글 버튼 - tabIndex=-1로 Tab 순서에서 제외 */}
        {showPasswordToggle && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowPassword(!showPassword)}
            className={`
              absolute right-3 top-1/2 -translate-y-1/2 p-1 
              transition-colors rounded
              ${dark ? 'text-white/50 hover:text-white/80' : 'text-slate-400 hover:text-slate-600'}
            `}
          >
            {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
          </button>
        )}

        {/* 유효성 표시 아이콘 - showPasswordToggle이 없을 때만 표시 */}
        {showValidation && !showPasswordToggle && props.value && (
          <div className={`absolute right-3 top-1/2 -translate-y-1/2 ${isValid ? 'text-emerald-400' : 'text-red-400'}`}>
            {isValid ? <Check className="w-5 h-5" /> : <X className="w-5 h-5" />}
          </div>
        )}
      </div>

      {/* 에러 메시지 */}
      {error && (
        <p className="text-sm text-red-500 font-medium flex items-center gap-1">
          <X className="w-4 h-4" />
          {error}
        </p>
      )}
    </div>
  );
};

export default Input;

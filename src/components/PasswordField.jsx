import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { cn } from '../lib/utils.js';
import { Input } from './ui/Input.jsx';

/** A password box that can show what was typed. */
export const PasswordField = React.forwardRef(function PasswordField({ label, value, onChange, error, errorId, className, ...props }, ref) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const toggle = t(visible ? 'lockedFile.hidePassword' : 'lockedFile.showPassword');
  return (
    <div className={className}>
      <label className="block">
        <span className="mb-1 block text-sm">{label}</span>
        <span className="relative block">
          <Input
            ref={ref}
            type={visible ? 'text' : 'password'}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            {...props}
            className={cn('h-11 pe-12', error && 'border-destructive')}
          />
          <button
            type="button"
            onClick={() => setVisible((shown) => !shown)}
            aria-label={toggle}
            title={toggle}
            className="absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          >
            {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </span>
      </label>
      {error ? <p id={errorId} role="alert" className="mt-1 text-sm text-destructive-text">{error}</p> : null}
    </div>
  );
});

export default PasswordField;

export type AureaButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type AureaButtonSize = 'sm' | 'md' | 'lg';
export type AureaButtonType = 'button' | 'submit' | 'reset';

export interface AureaButtonProps {
  variant?: AureaButtonVariant;
  size?: AureaButtonSize;
  loading?: boolean;
  disabled?: boolean;
  type?: AureaButtonType;
  fullWidth?: boolean;
}

export interface AureaChipProps {
  active?: boolean;
  count?: number | string;
  disabled?: boolean;
}

export interface AureaInputProps {
  modelValue?: string | number;
  label?: string;
  id?: string;
  type?: string;
  placeholder?: string;
  error?: string;
  success?: string;
  hint?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  autocomplete?: string;
}

export type AureaCardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface AureaCardProps {
  elevated?: boolean;
  interactive?: boolean;
  accentBorder?: boolean;
  padding?: AureaCardPadding;
  as?: 'div' | 'article' | 'section';
}

export type AureaBadgeTone = 'amber' | 'sage' | 'rose' | 'danger' | 'muted';

export interface AureaBadgeProps {
  tone?: AureaBadgeTone;
}

export type AureaStateKind = 'loading' | 'empty' | 'error' | 'paused';

export interface AureaStateCardProps {
  state: AureaStateKind;
  title: string;
  description: string;
  actionLabel?: string;
}

export interface AureaModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  closeLabel?: string;
  teleport?: boolean;
}

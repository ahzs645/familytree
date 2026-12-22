import { Children, type ReactNode } from 'react';
import { Text as NativeText, type TextProps as NativeTextProps, type TextStyle } from 'react-native';
import { useApp } from '@/state/preferences';
import { fontFamily, hasArabic, type, type TypeVariant, type Weight } from '@/theme/type';

export interface TextProps extends NativeTextProps {
  variant?: TypeVariant;
  weight?: Weight;
  tone?: 'text' | 'secondary' | 'accent' | 'danger' | 'onAccent';
  align?: TextStyle['textAlign'];
}

const containsArabic = (children: ReactNode): boolean => (
  Children.toArray(children).some((child) => typeof child === 'string' && hasArabic(child))
);

/**
 * Text in the interface face. Names keep their own script, so an Arabic name in
 * an English screen is still set in the Arabic face.
 */
export function Text({ variant = 'body', weight, tone = 'text', align, style, children, ...rest }: TextProps) {
  const { colors, localization } = useApp();
  const { weight: defaultWeight, ...metrics } = type[variant];
  const arabic = localization.locale === 'ar' || containsArabic(children);
  return (
    <NativeText
      {...rest}
      style={[{ ...metrics, fontFamily: fontFamily(weight ?? defaultWeight, arabic), color: colors[tone], textAlign: align ?? ('start' as TextStyle['textAlign']) }, style]}
    >
      {children}
    </NativeText>
  );
}

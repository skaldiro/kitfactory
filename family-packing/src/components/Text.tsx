import { Text as RNText, type TextProps } from 'react-native';

import { color, type ColorName, MAX_FONT_SCALE, type, type TypographyName } from '@/theme';

type Props = TextProps & {
  variant?: TypographyName;
  tone?: ColorName;
};

/**
 * All app text. Variant and tone come from the tokens; there is no free font
 * or color prop. Follows the phone's text size up to the largest standard size (R19).
 */
export function Text({ variant = 'body', tone = 'ink', style, ...rest }: Props) {
  return <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...rest} style={[type[variant], { color: color[tone] }, style]} />;
}

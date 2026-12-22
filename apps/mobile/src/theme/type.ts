import { IBMPlexSans_400Regular } from '@expo-google-fonts/ibm-plex-sans/400Regular';
import { IBMPlexSans_500Medium } from '@expo-google-fonts/ibm-plex-sans/500Medium';
import { IBMPlexSans_600SemiBold } from '@expo-google-fonts/ibm-plex-sans/600SemiBold';
import { IBMPlexSansArabic_400Regular } from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular';
import { IBMPlexSansArabic_500Medium } from '@expo-google-fonts/ibm-plex-sans-arabic/500Medium';
import { IBMPlexSansArabic_600SemiBold } from '@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold';

export const fontFiles = {
  IBMPlexSans_400Regular,
  IBMPlexSans_500Medium,
  IBMPlexSans_600SemiBold,
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
};

export type Weight = 'regular' | 'medium' | 'semibold';

const FACE: Record<Weight, string> = { regular: '400Regular', medium: '500Medium', semibold: '600SemiBold' };

/** The Arabic face also carries Latin; the Latin one covers Vietnamese. */
export const fontFamily = (weight: Weight, arabic: boolean) => `IBMPlexSans${arabic ? 'Arabic' : ''}_${FACE[weight]}`;

export const hasArabic = (text: string) => /[\u0600-\u06ff\ufb50-\ufdff\ufe70-\ufefc]/.test(text);

/** Line heights leave room for Arabic ascenders and Vietnamese stacked marks. */
export const type = {
  title: { fontSize: 26, lineHeight: 36, weight: 'semibold' },
  heading: { fontSize: 18, lineHeight: 27, weight: 'semibold' },
  body: { fontSize: 16, lineHeight: 25, weight: 'regular' },
  label: { fontSize: 14, lineHeight: 21, weight: 'medium' },
  small: { fontSize: 13, lineHeight: 20, weight: 'regular' },
} as const satisfies Record<string, { fontSize: number; lineHeight: number; weight: Weight }>;

export type TypeVariant = keyof typeof type;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 18, full: 999 } as const;
export const HIT = 48;

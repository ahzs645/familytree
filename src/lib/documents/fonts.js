/** The typefaces a document is drawn with, fetched the first time a file needs them. */
import latinRegular from '@expo-google-fonts/ibm-plex-sans/400Regular/IBMPlexSans_400Regular.ttf?url';
import latinBold from '@expo-google-fonts/ibm-plex-sans/700Bold/IBMPlexSans_700Bold.ttf?url';
import arabicRegular from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular/IBMPlexSansArabic_400Regular.ttf?url';
import arabicBold from '@expo-google-fonts/ibm-plex-sans-arabic/700Bold/IBMPlexSansArabic_700Bold.ttf?url';
import { ARABIC_FAMILY, LATIN_FAMILY } from './fontFamilies.js';

const FACES = [
  { family: LATIN_FAMILY, weight: 400, url: latinRegular },
  { family: LATIN_FAMILY, weight: 700, url: latinBold },
  { family: ARABIC_FAMILY, weight: 400, url: arabicRegular },
  { family: ARABIC_FAMILY, weight: 700, url: arabicBold },
];

let loading = null;

/** Every face, as document-kit's `NamedFont` list. A failed download is tried again next time. */
export function loadDocumentFonts() {
  loading ||= Promise.all(FACES.map(async ({ family, weight, url }) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Font ${family} ${weight} answered ${response.status}`);
    return { family, weight, bytes: new Uint8Array(await response.arrayBuffer()) };
  })).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

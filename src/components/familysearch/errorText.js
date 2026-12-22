const KNOWN = ['connect', 'signIn', 'notAllowed', 'notFound', 'busy', 'network', 'exchange', 'restart', 'clientId'];

/** What went wrong, in words the reader can act on. The detail goes to the console. */
export function familySearchErrorText(error, t) {
  console.error('FamilySearch', error);
  return t(`familySearch.errors.${KNOWN.includes(error?.code) ? error.code : 'other'}`);
}

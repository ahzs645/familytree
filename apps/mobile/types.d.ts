declare module '*.wasm' {
  const asset: string | number | { uri: string };
  export default asset;
}

declare module '*.css';
declare module '@formatjs/intl-pluralrules/locale-data/*';

export default {
  getItemSync: (key: string) => globalThis.localStorage?.getItem(key),
  setItemSync: (key: string, value: string) => globalThis.localStorage?.setItem(key, value),
};

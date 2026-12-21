const store = new Map();

const AsyncStorage = {
    getItem: async (key) => (store.has(key) ? store.get(key) : null),
    setItem: async (key, value) => {
        store.set(key, String(value));
    },
    removeItem: async (key) => {
        store.delete(key);
    },
    multiGet: async (keys) => keys.map((k) => [k, store.has(k) ? store.get(k) : null]),
    clear: async () => {
        store.clear();
    },
};

export default AsyncStorage;

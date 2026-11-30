export const randomItem = (list, excludeId) => {
  const eligible = excludeId ? list.filter((item) => item.id !== excludeId) : list;
  const pool = eligible.length > 0 ? eligible : list;
  return pool[Math.floor(Math.random() * pool.length)];
};

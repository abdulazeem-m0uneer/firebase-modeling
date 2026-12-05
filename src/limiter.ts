export const createLimiter = (_size: number) => <T>(task: () => Promise<T>): Promise<T> => task();

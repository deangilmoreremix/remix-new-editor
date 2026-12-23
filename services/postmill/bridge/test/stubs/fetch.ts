import { vi } from 'vitest';
export const fetchMock = vi.fn();
export const useFetch = () => fetchMock;

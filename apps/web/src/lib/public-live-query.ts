import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";

export const publicLiveOptions = {
  staleTime: 0,
  refetchOnMount: "always" as const,
  refetchOnWindowFocus: "always" as const,
  refetchOnReconnect: "always" as const,
  refetchInterval: 5000,
  refetchIntervalInBackground: false,
};

export function usePublicLiveQuery<T>(
  path: string,
  enabled = true,
) {
  return useQuery({
    queryKey: ["public-live", path],
    queryFn: async ({ signal }): Promise<T | null> => {
      try {
        return await api<T>(path, {
          signal,
          cache: "no-store",
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      }
    },
    enabled,
    ...publicLiveOptions,
  });
}

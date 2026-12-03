import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { contractsApi } from "@/api/endpoints";
import { queryKeys } from "@/api/queryKeys";
import type { ContractCreate, ContractFilters, ContractUpdate, DecisionIn } from "@/api/types";

export function useContracts(filters: ContractFilters) {
  return useQuery({
    queryKey: queryKeys.contracts.list(filters),
    queryFn: ({ signal }) => contractsApi.list(filters, signal),
    placeholderData: keepPreviousData,
  });
}

export function useContract(id: number) {
  return useQuery({
    queryKey: queryKeys.contracts.detail(id),
    queryFn: () => contractsApi.get(id),
    enabled: Number.isFinite(id) && id > 0,
  });
}

export function useContractAudit(id: number, page: number) {
  return useQuery({
    queryKey: queryKeys.contracts.audit(id, page),
    queryFn: () => contractsApi.audit(id, page, 25),
    placeholderData: keepPreviousData,
  });
}

/** Any change to a contract can move counts, tasks, alerts and emails: refresh them all. */
function useInvalidateContractData() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.contracts.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
      queryClient.invalidateQueries({ queryKey: ["tasks"] }),
      queryClient.invalidateQueries({ queryKey: ["outbox"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
}

export function useCreateContract() {
  const invalidate = useInvalidateContractData();
  return useMutation({
    mutationFn: (body: ContractCreate) => contractsApi.create(body),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateContract(id: number) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateContractData();
  return useMutation({
    mutationFn: (body: ContractUpdate) => contractsApi.update(id, body),
    onSuccess: (contract) => {
      queryClient.setQueryData(queryKeys.contracts.detail(id), contract);
      return invalidate();
    },
  });
}

export function useRecordDecision(id: number) {
  const invalidate = useInvalidateContractData();
  return useMutation({
    mutationFn: (body: DecisionIn) => contractsApi.decide(id, body),
    onSuccess: () => invalidate(),
  });
}

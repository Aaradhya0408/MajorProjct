import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@/lib/api-client/custom-fetch";

export interface CreatorOverview {
  openCampaigns: number;
  totalApplications: number;
  activeProjects: number;
  pendingInvoicesCount: number;
  pendingAmount: number;
  paidInvoicesCount: number;
  paidAmount: number;
}

export interface AdminOverview {
  pendingCreators: number;
  approvedCreators: number;
  publishedCampaigns: number;
  pendingApplications: number;
  pendingSubmissions: number;
  pendingInvoicesCount: number;
  pendingPayoutAmount: number;
  paidInvoicesCount: number;
  paidPayoutAmount: number;
}

export function useCreatorOverview(enabled = true) {
  return useQuery({
    queryKey: ["/api/overview/creator"],
    queryFn: () => customFetch<CreatorOverview>("/api/overview/creator"),
    enabled,
    retry: false,
  });
}

export function useAdminOverview(enabled = true) {
  return useQuery({
    queryKey: ["/api/overview/admin"],
    queryFn: () => customFetch<AdminOverview>("/api/overview/admin"),
    enabled,
    retry: false,
  });
}

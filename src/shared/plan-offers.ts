import {
  AUTUMN_MAX_PLAN_ID,
  AUTUMN_PAID_PLAN_ID,
  AUTUMN_PRO_PLAN_ID,
  type CheckoutPlanId,
} from "@/shared/billing";

export type PlanOffer = {
  planId: CheckoutPlanId;
  name: string;
  priceUsd: number;
  monthlyCreditsUsd: number;
};

export const BASE_PLAN_OFFER: PlanOffer = {
  planId: AUTUMN_PAID_PLAN_ID,
  name: "Base Plan",
  priceUsd: 10,
  monthlyCreditsUsd: 10,
};

export const PRO_PLAN_OFFER: PlanOffer = {
  planId: AUTUMN_PRO_PLAN_ID,
  name: "Pro Plan",
  priceUsd: 30,
  monthlyCreditsUsd: 36,
};

export const MAX_PLAN_OFFER: PlanOffer = {
  planId: AUTUMN_MAX_PLAN_ID,
  name: "Max Plan",
  priceUsd: 100,
  monthlyCreditsUsd: 120,
};

export function monthlyCreditsFeature(offer: PlanOffer) {
  return `Includes $${offer.monthlyCreditsUsd.toFixed(2)} of Usage Credits each month`;
}

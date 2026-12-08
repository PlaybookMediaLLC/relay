import { AppError } from "@/server/lib/errors";

// The SDK throws 4xx responses with the raw response body attached. Autumn
// answers an unknown customer with 404 `customer_not_found`, a reused lockId
// with 409 `lock_already_exists`, and a finalize for a lock it no longer
// holds with a 400 whose message starts "Lock not found" (the code is the
// generic invalid_request).
export function errorBodyIncludes(error: unknown, text: string) {
  return (
    error instanceof Error &&
    "body" in error &&
    typeof error.body === "string" &&
    error.body.includes(text)
  );
}

/**
 * The Autumn SDK fails open on 5xx and network errors by returning an empty
 * customer object with no `id`. Every caller that reads customer flags,
 * balances, subscriptions, or auto-reload controls MUST pass through this
 * guard so outages fail closed as UPSTREAM_UNAVAILABLE instead of treating
 * paying customers as free/empty.
 */
export function assertAutumnCustomerPresent<T extends { id?: string | null }>(
  customer: T,
  organizationId: string,
  caller: string,
): T & { id: string } {
  if (!customer.id) {
    console.warn(`billing.${caller}: Autumn returned no customer`, {
      organizationId,
    });
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      "Autumn returned no billing customer",
    );
  }
  return { ...customer, id: customer.id };
}

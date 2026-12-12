import type { KeyboardEvent } from "react";
import type { GooglePickerAccount } from "./GooglePropertyPicker";
import { everyAppAccountQueryOptions } from "@/client/features/every-app/everyAppAccountQueries";
import { useQuery } from "@tanstack/react-query";
export function accountLabel(account: GooglePickerAccount) {
  return account.email ?? `Google account · ${account.accountId.slice(-6)}`;
}

export function useManageAccountsUrl(accountCount: number) {
  const gatewayUrl = useQuery(everyAppAccountQueryOptions()).data?.gatewayUrl;
  return gatewayUrl && accountCount > 0
    ? `${gatewayUrl}/connections/accounts`
    : null;
}
export function filterAccounts(accounts: GooglePickerAccount[], query: string) {
  return accounts
    .map((account) => ({
      ...account,
      properties: account.properties.filter((property) =>
        `${account.email ?? ""} ${property.name} ${property.detail ?? ""} ${property.id}`
          .toLowerCase()
          .includes(query),
      ),
    }))
    .filter(
      (account) =>
        !query ||
        account.properties.length > 0 ||
        accountLabel(account).toLowerCase().includes(query),
    );
}
export function handlePropertyKeyDown(
  event: KeyboardEvent<HTMLDivElement>,
  close: () => void,
) {
  if (event.key === "Escape") {
    event.preventDefault();
    close();
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      "button[data-property]:not(:disabled)",
    ),
  );
  if (!buttons.length) return;
  event.preventDefault();
  const index = buttons.findIndex(
    (button) => button === document.activeElement,
  );
  const nextIndex =
    index < 0
      ? event.key === "ArrowDown"
        ? 0
        : buttons.length - 1
      : (index + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) %
        buttons.length;
  buttons[nextIndex]?.focus();
}

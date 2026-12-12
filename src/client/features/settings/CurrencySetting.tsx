import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { SegmentedToggle } from "@/client/components/SegmentedToggle";
import { setCurrency } from "@/serverFunctions/currency";
import { Currency, CURRENCY_NAMES } from "@/shared/currency";
import { currencyQueryOptions } from "./currencyQueries";
import { Button } from "@/client/components/ui/button";

const CURRENCY_OPTIONS = [
  { value: Currency.Usd, label: "USD" },
  { value: Currency.Eur, label: "EUR" },
  { value: Currency.Gbp, label: "GBP" },
];

export function CurrencySetting() {
  const queryClient = useQueryClient();
  const query = useQuery(currencyQueryOptions());
  const save = useMutation({
    mutationFn: (currency: Currency) => setCurrency({ data: { currency } }),
    onSuccess: async (_, currency) => {
      // Switching currency needs the matching exchange rate.
      await queryClient.invalidateQueries({
        queryKey: currencyQueryOptions().queryKey,
      });
      toast.success(`CPC now shows in ${CURRENCY_NAMES[currency]}`);
    },
    onError: () => toast.error("We couldn't save your currency."),
  });

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm">Cost per click</span>
      {query.data ? (
        <SegmentedToggle
          showLabels
          disabled={save.isPending}
          items={CURRENCY_OPTIONS.map((option) => ({
            ...option,
            icon: null,
          }))}
          value={save.isPending ? save.variables : query.data.currency}
          onChange={(currency) => {
            if (currency !== query.data.currency) save.mutate(currency);
          }}
        />
      ) : query.isError ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => void query.refetch()}
        >
          Retry loading currency
        </Button>
      ) : (
        // Keeps the row's height while the saved currency loads.
        <span
          className="animate-pulse rounded-md bg-muted"
          style={{ width: 160, height: 32 }}
        />
      )}
    </div>
  );
}

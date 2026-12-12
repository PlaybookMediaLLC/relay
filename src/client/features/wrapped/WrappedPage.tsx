import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { GiftIcon, InfoIcon, WarningIcon } from "@phosphor-icons/react";
import { Button, buttonVariants } from "@/client/components/ui/button";
import { PageHeader } from "@/client/components/PageHeader";
import { EmptyState } from "@/client/components/EmptyState";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/client/components/ui/popover";
import { GoogleConnectionCard } from "@/client/features/integrations/GoogleConnectionCard";
import { WrappedDeck } from "@/client/features/wrapped/WrappedDeck";
import {
  baselineLabel,
  buildSlides,
  periodLabel,
  type WrappedDeckData,
} from "@/client/features/wrapped/wrappedSlides";
import {
  getErrorCode,
  getStandardErrorMessage,
} from "@/client/lib/error-messages";
import { NotFound } from "@/client/components/NotFound";
import { getSeoWrapped } from "@/serverFunctions/wrapped";

function seoWrappedQueryOptions(projectId: string) {
  return {
    queryKey: ["seoWrapped", projectId],
    queryFn: () => getSeoWrapped({ data: { projectId } }),
    // Search Console numbers move daily at most.
    staleTime: 10 * 60 * 1000,
    // Not found while SEO Wrapped is switched off: no point asking again.
    retry: (failures: number, error: Error) =>
      getErrorCode(error) !== "NOT_FOUND" && failures < 3,
  };
}

export function WrappedPage({ projectId }: { projectId: string }) {
  const deckQuery = useQuery(seoWrappedQueryOptions(projectId));
  const deck = deckQuery.data;
  if (getErrorCode(deckQuery.error) === "NOT_FOUND") return <NotFound />;

  return (
    <div className="page-pad">
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          title="SEO Wrapped"
          actions={
            deck && buildSlides(deck).length ? (
              <HowItsCounted deck={deck} />
            ) : null
          }
        />
        {deckQuery.isPending ? (
          <div className="wr-page">
            <div className="wr-deck" aria-busy>
              <div className="wr-slide wr-slide-loading" />
            </div>
          </div>
        ) : deckQuery.isError ? (
          <EmptyState
            kind="error"
            icon={WarningIcon}
            title="SEO Wrapped didn’t load"
            description={getStandardErrorMessage(
              deckQuery.error,
              "Something went wrong.",
            )}
            action={
              <Button
                variant="outline"
                pending={deckQuery.isFetching}
                onClick={() => void deckQuery.refetch()}
              >
                Try again
              </Button>
            }
          />
        ) : (
          <WrappedContent
            key={deckQuery.dataUpdatedAt}
            projectId={projectId}
            deck={deckQuery.data}
          />
        )}
      </div>
    </div>
  );
}

function WrappedContent({
  projectId,
  deck,
}: {
  projectId: string;
  deck: WrappedDeckData | null;
}) {
  // No deck until the project has a Search Console property. Connecting here
  // keeps a visitor from a shared slide on this page: the months of history
  // Search Console holds make a whole deck at once.
  if (!deck) {
    return (
      <GoogleConnectionCard provider="gsc" projectId={projectId} prominent />
    );
  }
  const slides = buildSlides(deck);
  if (slides.length === 0) {
    return (
      <EmptyState
        icon={GiftIcon}
        title="Nothing to wrap yet"
        description="Search Console has no clicks for this site yet."
        action={
          <Link
            className={buttonVariants({ variant: "secondary", size: "sm" })}
            to="/p/$projectId/rank-tracking"
            params={{ projectId }}
          >
            Track rankings
          </Link>
        }
      />
    );
  }
  return (
    <div className="wr-page">
      <WrappedDeck deck={deck} slides={slides} />
    </div>
  );
}

// The dates the deck compares, out of the way of the slides.
function HowItsCounted({ deck }: { deck: WrappedDeckData }) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
        <InfoIcon aria-hidden />
        How it’s counted
      </PopoverTrigger>
      <PopoverContent align="end" className="wr-rule w-80">
        <p>
          {periodLabel(deck.period)}, compared with {baselineLabel(deck.period)}
          .
        </p>
      </PopoverContent>
    </Popover>
  );
}

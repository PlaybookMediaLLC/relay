import { useMemo } from "react";
import type { KeywordMode } from "@/client/features/keywords/keywordResearchTypes";
import type { KeywordResearchRow } from "@/types/keywords";
import { hasKeywordWildcard } from "@/shared/keyword-wildcard";
import { normalizeKeyword } from "@/shared/keyword-text";

export function useKeywordOverviewState({
  rows,
  searchedKeyword,
  selectedKeyword,
  hasSearched,
  isLoading,
  lastSearchError,
  keywordMode,
}: {
  rows: KeywordResearchRow[];
  searchedKeyword: string;
  selectedKeyword: KeywordResearchRow | null;
  hasSearched: boolean;
  isLoading: boolean;
  lastSearchError: boolean;
  keywordMode: KeywordMode;
}) {
  const exactMatch = useMemo(() => {
    const normalizedSeed = normalizeKeyword(searchedKeyword);
    if (!normalizedSeed || rows.length === 0) return undefined;
    return rows.find((row) => normalizeKeyword(row.keyword) === normalizedSeed);
  }, [rows, searchedKeyword]);

  const showApproximateMatchNotice =
    hasSearched &&
    !isLoading &&
    !lastSearchError &&
    rows.length > 0 &&
    searchedKeyword.trim() !== "" &&
    !exactMatch &&
    !hasKeywordWildcard(searchedKeyword) &&
    keywordMode !== "auto";

  const overviewKeyword = selectedKeyword ?? exactMatch ?? rows[0] ?? null;
  return { showApproximateMatchNotice, overviewKeyword };
}
